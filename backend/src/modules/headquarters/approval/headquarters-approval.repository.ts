import { and, count, desc, eq, inArray, ne, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"
import { db } from "@/db/index"
import {
  administrativeRegions,
  approvalInstances,
  approvalRecords,
  approvalTasks,
  headquartersProjects as projects,
  headquartersProjectTags,
  organizations,
  permissions,
  rolePermissions,
  roles,
  userExtraPermissions,
  userManagedOrgs,
  userRoles,
  users,
} from "@/db/schema/index"
import type { Database } from "@/modules/identity/identity.repository"
import type { Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import {
  headquartersApprovePermission,
  headquartersAmountPermission,
} from "../shared/headquarters-permissions"

export const headquartersInitiation = "HEADQUARTERS_INITIATION"

const applicant = alias(users, "initiation_applicant")
const approver = alias(users, "initiation_approver")
type Project = typeof projects.$inferSelect
type Task = typeof approvalTasks.$inferSelect
type Snapshot = {
  version: number
  code: string
  projectName: string
  managerId?: number | null
  signerId?: number | null
  serviceFieldCode?: string | null
  objectCodes?: string[]
  brandCodes?: string[]
  category: Project["category"]
  signingEntity: string | null
  partnerNameSnapshot: string | null
  districtCode: string | null
  districtName?: string | null
  startDate: string | null
  endDate: string | null
  purpose: string | null
  contractAmount: string | null
}

function ownerScope(id: number, actorId: number) {
  return and(
    eq(projects.id, id),
    or(eq(projects.directorId, actorId), eq(projects.managerId, actorId)),
  )
}

function qualified(project: Project, applicantId: number) {
  return and(
    eq(users.status, "ACTIVE"),
    sql`exists (select 1 from ${organizations}
      where ${organizations.id} = ${users.orgId}
        and ${organizations.status} = 'ACTIVE' and ${organizations.code} <> 'unassigned')`,
    ne(users.id, applicantId),
    ne(users.id, project.directorId),
    project.managerId ? ne(users.id, project.managerId) : undefined,
    or(
      eq(users.orgId, project.ownerOrgId),
      sql`exists (
      select 1 from ${userManagedOrgs}
      where ${userManagedOrgs.userId} = ${users.id}
        and ${userManagedOrgs.orgId} = ${project.ownerOrgId}
    )`,
    ),
    sql`exists (
      select 1 from ${permissions}
      where ${permissions.code} = ${headquartersApprovePermission} and (
        exists (select 1 from ${userExtraPermissions}
          where ${userExtraPermissions.userId} = ${users.id}
            and ${userExtraPermissions.permissionCode} = ${permissions.code})
        or exists (select 1 from ${userRoles}
          join ${roles} on ${roles.id} = ${userRoles.roleId}
          join ${rolePermissions} on ${rolePermissions.roleId} = ${roles.id}
          where ${userRoles.userId} = ${users.id} and ${roles.status} = 'ACTIVE'
            and ${rolePermissions.permissionCode} = ${permissions.code})
      )
    )`,
  )
}

function snapshotOf(project: Project, districtName: string | null): Snapshot {
  return {
    version: project.version,
    code: project.code,
    projectName: project.name,
    managerId: project.managerId,
    signerId: project.signerId,
    serviceFieldCode: project.serviceFieldCode,
    category: project.category,
    signingEntity: project.signingEntity,
    partnerNameSnapshot: project.partnerNameSnapshot,
    districtCode: project.districtCode,
    districtName,
    startDate: project.startDate,
    endDate: project.endDate,
    purpose: project.purpose,
    contractAmount: project.contractAmount,
  }
}

type Query = Database | Parameters<Parameters<Database["transaction"]>[0]>[0]

async function districtNames(q: Query, snapshots: unknown[]) {
  const codes = [
    ...new Set(
      snapshots
        .map((s) => s as Snapshot)
        .filter((s) => s.districtName === undefined && s.districtCode)
        .map((s) => s.districtCode!),
    ),
  ]
  if (!codes.length) return new Map<string, string>()
  const rows = await q
    .select({ code: administrativeRegions.code, name: administrativeRegions.name })
    .from(administrativeRegions)
    .where(inArray(administrativeRegions.code, codes))
  return new Map(rows.map((r) => [r.code, r.name]))
}

function maySeeAmount(snapshot: unknown, actor: Actor, names: Map<string, string>) {
  const { contractAmount, ...safe } = snapshot as Snapshot
  if (safe.districtName === undefined)
    safe.districtName = safe.districtCode ? (names.get(safe.districtCode) ?? null) : null
  return actor.profile.permissions.includes(headquartersAmountPermission)
    ? { ...safe, contractAmount }
    : safe
}

export class HeadquartersApprovalRepository {
  constructor(private readonly database: Database = db) {}

  async candidates(actor: Actor, id: number) {
    const [project] = await this.database
      .select()
      .from(projects)
      .where(ownerScope(id, actor.user.id))
    if (!project || (project.status !== "DRAFT" && project.status !== "RETURNED"))
      throw AppError.notFound()
    const list = await this.database
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(qualified(project, actor.user.id))
      .orderBy(users.name, users.id)
    return { version: project.version, list }
  }

  async submit(actor: Actor, id: number, version: number, approverId: number) {
    return this.database.transaction(async (tx) => {
      const [project] = await tx
        .select()
        .from(projects)
        .where(ownerScope(id, actor.user.id))
        .for("update")
      if (!project) throw AppError.notFound()
      if (
        project.version !== version ||
        (project.status !== "DRAFT" && project.status !== "RETURNED")
      )
        throw AppError.conflict("项目已更新或正在审批，请刷新")
      if (
        !project.signingEntity ||
        !project.partnerNameSnapshot ||
        !project.districtCode ||
        !project.startDate ||
        !project.endDate ||
        !project.purpose ||
        project.contractAmount === null
      )
        throw AppError.badRequest(
          "提交前请补齐签约主体、合作方、区县、服务周期、合同金额和需求目标",
        )
      const [eligible] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, approverId), qualified(project, actor.user.id)))
      if (!eligible) throw AppError.badRequest("请选择本组织或归口组织内的独立授权审批人")
      const selector = and(
        eq(approvalInstances.businessType, headquartersInitiation),
        eq(approvalInstances.businessId, id),
      )
      const [last] = await tx
        .select({ round: approvalInstances.round })
        .from(approvalInstances)
        .where(selector)
        .orderBy(desc(approvalInstances.round))
        .limit(1)
      const round = (last?.round ?? 0) + 1
      const tags = await tx
        .select()
        .from(headquartersProjectTags)
        .where(eq(headquartersProjectTags.projectId, id))
        .orderBy(headquartersProjectTags.code)
      const [district] = await tx
        .select({ name: administrativeRegions.name })
        .from(administrativeRegions)
        .where(eq(administrativeRegions.code, project.districtCode))
      const [instance] = await tx
        .insert(approvalInstances)
        .values({
          businessType: headquartersInitiation,
          businessId: id,
          round,
          applicantId: actor.user.id,
          workflowSnapshot: { nodes: [{ approverIds: [approverId] }] },
          businessSnapshot: {
            ...snapshotOf(project, district?.name ?? null),
            objectCodes: tags.filter((tag) => tag.kind === "OBJECT").map((tag) => tag.code),
            brandCodes: tags.filter((tag) => tag.kind === "BRAND").map((tag) => tag.code),
          },
        })
        .$returningId()
      const [task] = await tx
        .insert(approvalTasks)
        .values({ instanceId: instance.id, approverId })
        .$returningId()
      await tx.insert(approvalRecords).values({
        instanceId: instance.id,
        taskId: task.id,
        actorId: actor.user.id,
        action: "SUBMIT",
      })
      await tx
        .update(projects)
        .set({ status: "PENDING", version: version + 1 })
        .where(eq(projects.id, id))
      return { id, round, version: version + 1 }
    })
  }

  async history(actor: Actor, id: number) {
    const [project] = await this.database
      .select({ id: projects.id })
      .from(projects)
      .where(ownerScope(id, actor.user.id))
    if (!project) throw AppError.notFound()
    const rows = await this.database
      .select({
        round: approvalInstances.round,
        status: approvalInstances.status,
        submittedAt: approvalInstances.createdAt,
        applicantName: applicant.name,
        approverName: approver.name,
        decidedAt: approvalTasks.decidedAt,
        comment: approvalRecords.comment,
        snapshot: approvalInstances.businessSnapshot,
      })
      .from(approvalInstances)
      .innerJoin(approvalTasks, eq(approvalTasks.instanceId, approvalInstances.id))
      .innerJoin(applicant, eq(applicant.id, approvalInstances.applicantId))
      .innerJoin(approver, eq(approver.id, approvalTasks.approverId))
      .leftJoin(
        approvalRecords,
        and(
          eq(approvalRecords.taskId, approvalTasks.id),
          or(eq(approvalRecords.action, "APPROVE"), eq(approvalRecords.action, "REJECT")),
        ),
      )
      .where(
        and(
          eq(approvalInstances.businessType, headquartersInitiation),
          eq(approvalInstances.businessId, id),
        ),
      )
      .orderBy(desc(approvalInstances.round))
    const names = await districtNames(
      this.database,
      rows.map((row) => row.snapshot),
    )
    return rows.map(({ snapshot, ...row }) => ({
      ...row,
      snapshot: maySeeAmount(snapshot, actor, names),
    }))
  }

  async inbox(actor: Actor, page: number, status: Task["status"]) {
    const pageSize = 20
    const orgIds = [
      ...new Set([
        ...actor.profile.managedOrgIds,
        ...(actor.profile.orgId ? [actor.profile.orgId] : []),
      ]),
    ]
    if (!orgIds.length) return { list: [], total: 0, page, pageSize }
    const where = and(
      eq(approvalTasks.approverId, actor.user.id),
      eq(approvalTasks.status, status),
      eq(approvalInstances.businessType, headquartersInitiation),
      inArray(projects.ownerOrgId, orgIds),
    )
    return this.database.transaction(
      async (tx) => {
        const matching = tx.$with("visible_initiation_tasks").as(
          tx
            .select({
              id: approvalTasks.id,
              version: approvalTasks.version,
              status: approvalTasks.status,
              round: approvalInstances.round,
              submittedAt: approvalInstances.createdAt,
              applicantName: sql<string>`${applicant.name}`.as("applicant_name"),
              snapshot: approvalInstances.businessSnapshot,
              decidedAt: approvalTasks.decidedAt,
              comment: approvalRecords.comment,
            })
            .from(approvalTasks)
            .innerJoin(approvalInstances, eq(approvalInstances.id, approvalTasks.instanceId))
            .innerJoin(projects, eq(projects.id, approvalInstances.businessId))
            .innerJoin(applicant, eq(applicant.id, approvalInstances.applicantId))
            .leftJoin(
              approvalRecords,
              and(
                eq(approvalRecords.taskId, approvalTasks.id),
                or(eq(approvalRecords.action, "APPROVE"), eq(approvalRecords.action, "REJECT")),
              ),
            )
            .where(where),
        )
        const [total] = await tx.with(matching).select({ total: count() }).from(matching)
        const rows = await tx
          .with(matching)
          .select()
          .from(matching)
          .orderBy(desc(matching.id))
          .limit(pageSize)
          .offset((page - 1) * pageSize)
        const names = await districtNames(
          tx,
          rows.map((row) => row.snapshot),
        )
        return {
          list: rows.map(({ snapshot, ...row }) => ({
            ...row,
            snapshot: maySeeAmount(snapshot, actor, names),
          })),
          total: total?.total ?? 0,
          page,
          pageSize,
        }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    )
  }

  async decide(actor: Actor, id: number, version: number, approved: boolean, comment: string) {
    return this.database.transaction(async (tx) => {
      const scope = and(
        eq(approvalTasks.id, id),
        eq(approvalTasks.approverId, actor.user.id),
        eq(approvalInstances.businessType, headquartersInitiation),
      )
      const [target] = await tx
        .select({ projectId: approvalInstances.businessId })
        .from(approvalTasks)
        .innerJoin(approvalInstances, eq(approvalInstances.id, approvalTasks.instanceId))
        .where(scope)
      if (!target) throw AppError.notFound()
      const [project] = await tx
        .select()
        .from(projects)
        .where(eq(projects.id, target.projectId))
        .for("update")
      if (!project) throw AppError.notFound()
      const [entry] = await tx
        .select({ task: approvalTasks, instance: approvalInstances })
        .from(approvalTasks)
        .innerJoin(approvalInstances, eq(approvalInstances.id, approvalTasks.instanceId))
        .where(scope)
        .for("update")
      if (!entry) throw AppError.notFound()
      const { task, instance } = entry
      const [eligible] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, actor.user.id), qualified(project, instance.applicantId)))
      if (!eligible) throw AppError.forbidden()
      const snapshot = instance.businessSnapshot as Snapshot
      if (
        task.status !== "PENDING" ||
        instance.status !== "IN_REVIEW" ||
        task.version !== version ||
        project.status !== "PENDING" ||
        project.version !== snapshot.version + 1
      )
        throw AppError.conflict("审批版本已变化或任务已处理")
      const now = new Date()
      const decision = approved ? "APPROVED" : "REJECTED"
      await tx
        .update(approvalTasks)
        .set({ status: decision, decidedAt: now, version: version + 1 })
        .where(eq(approvalTasks.id, id))
      await tx
        .update(approvalInstances)
        .set({ status: decision, completedAt: now, version: instance.version + 1 })
        .where(eq(approvalInstances.id, instance.id))
      await tx.insert(approvalRecords).values({
        instanceId: instance.id,
        taskId: id,
        actorId: actor.user.id,
        action: approved ? "APPROVE" : "REJECT",
        comment: comment || null,
        createdAt: now,
      })
      await tx
        .update(projects)
        .set({ status: approved ? "PREPARING" : "RETURNED", version: project.version + 1 })
        .where(eq(projects.id, project.id))
      return { id, status: decision }
    })
  }
}
