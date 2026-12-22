import { and, eq, or, sql } from "drizzle-orm"
import { db } from "@/db/index"
import {
  headquartersProjectMembers as members,
  headquartersProjectPlans as plans,
  headquartersProjects as projects,
  users,
} from "@/db/schema/index"
import type { Database } from "@/modules/identity/identity.repository"
import { AppError } from "@/utils/errors"
import type { HeadquartersPlanDraft } from "./headquarters-plan.validation"

const projectScope = (actorId: number, id: number) =>
  and(
    eq(projects.id, id),
    or(
      eq(projects.directorId, actorId),
      eq(projects.managerId, actorId),
      sql`exists (select 1 from ${members} where ${members.projectId} = ${projects.id} and ${members.userId} = ${actorId})`,
    ),
  )
const editable = (actorId: number, id: number) =>
  and(eq(projects.id, id), eq(projects.managerId, actorId), eq(projects.status, "PREPARING"))
const projectFields = {
  id: projects.id,
  name: projects.name,
  managerId: projects.managerId,
  status: projects.status,
  version: projects.version,
  startDate: projects.startDate,
  endDate: projects.endDate,
}
function validateDates(
  start: string | null,
  end: string | null,
  milestones: HeadquartersPlanDraft["milestones"],
) {
  if (!start || !end || start > end) throw AppError.badRequest("项目服务周期未确定，不能维护计划")
  if (milestones.some(({ dueDate }) => dueDate < start || dueDate > end))
    throw AppError.badRequest("里程碑日期须在项目服务周期内")
}
export class HeadquartersPlanRepository {
  constructor(private readonly database: Database = db) {}
  async get(actorId: number, canManage: boolean, id: number) {
    const [row] = await this.database
      .select({
        ...projectFields,
        planId: plans.projectId,
        summary: plans.summary,
        milestones: plans.milestones,
        confirmedAt: plans.confirmedAt,
        confirmedByName: users.name,
      })
      .from(projects)
      .leftJoin(plans, eq(plans.projectId, projects.id))
      .leftJoin(users, eq(users.id, plans.confirmedBy))
      .where(projectScope(actorId, id))
    if (!row) throw AppError.notFound("项目计划不可见")
    const { planId, summary, milestones, confirmedAt, confirmedByName, managerId, ...project } = row
    const canEdit =
      canManage && managerId === actorId && row.status === "PREPARING" && confirmedAt === null
    const plan =
      planId && (canEdit || confirmedAt)
        ? { summary, milestones, confirmedAt, confirmedByName }
        : null
    return {
      ...project,
      canEdit,
      canStart: Boolean(
        canManage && managerId === actorId && row.status === "PREPARING" && confirmedAt,
      ),
      plan,
    }
  }
  async save(actorId: number, id: number, { version, summary, milestones }: HeadquartersPlanDraft) {
    return this.database.transaction(async (tx) => {
      const [project] = await tx
        .select(projectFields)
        .from(projects)
        .where(editable(actorId, id))
        .for("update")
      if (!project) throw AppError.notFound("可维护计划不存在")
      if (project.version !== version) throw AppError.conflict("项目计划已变化，请刷新")
      const [current] = await tx.select().from(plans).where(eq(plans.projectId, id)).for("update")
      if (current?.confirmedAt) throw AppError.conflict("计划基线已确认，不可直接修改")
      validateDates(project.startDate, project.endDate, milestones)
      const values = { summary, milestones }
      if (current) await tx.update(plans).set(values).where(eq(plans.projectId, id))
      else await tx.insert(plans).values({ projectId: id, ...values })
      await tx
        .update(projects)
        .set({ version: version + 1 })
        .where(eq(projects.id, id))
      return { id, version: version + 1 }
    })
  }
  async confirm(actorId: number, id: number, version: number) {
    return this.database.transaction(async (tx) => {
      const [project] = await tx
        .select(projectFields)
        .from(projects)
        .where(editable(actorId, id))
        .for("update")
      if (!project) throw AppError.notFound("可确认计划不存在")
      if (project.version !== version) throw AppError.conflict("项目计划已变化，请刷新")
      const [current] = await tx.select().from(plans).where(eq(plans.projectId, id)).for("update")
      if (current?.confirmedAt) throw AppError.conflict("计划基线已确认")
      if (!current?.summary.trim() || !current.milestones.length)
        throw AppError.badRequest("确认前请保存完整实施方案和至少一个里程碑")
      validateDates(project.startDate, project.endDate, current.milestones)
      const confirmedAt = new Date()
      await tx
        .update(plans)
        .set({ confirmedAt, confirmedBy: actorId })
        .where(eq(plans.projectId, id))
      await tx
        .update(projects)
        .set({ version: version + 1 })
        .where(eq(projects.id, id))
      return { id, version: version + 1, confirmedAt }
    })
  }
}
