import { and, count, desc, eq, inArray, isNotNull, isNull, lte, gte, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"
import { db } from "@/db/index"
import {
  administrativeRegions,
  headquartersProjectMembers,
  headquartersProjectTags,
  headquartersProjects as projects,
  organizations,
  users,
  resources,
} from "@/db/schema/index"
import { resourceScope } from "@/modules/resource/resource.repository"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import type { Database } from "@/modules/identity/identity.repository"
import { workspaceConditions } from "./headquarters-workspace"
import type { HeadquartersDraft, HeadquartersQuery } from "./headquarters.validation"

const director = alias(users, "project_director")
const manager = alias(users, "project_manager")
const city = alias(administrativeRegions, "project_city")
const assigned = (actorId: number) =>
  or(eq(projects.directorId, actorId), eq(projects.managerId, actorId))
const ownDraft = (actorId: number, id: number) =>
  and(eq(projects.id, id), inArray(projects.status, ["DRAFT", "RETURNED"]), assigned(actorId))

export class HeadquartersRepository {
  constructor(private readonly database: Database = db) {}

  async list(
    actorId: number,
    managedOrgIds: number[],
    query: HeadquartersQuery,
    canEdit: boolean,
    actor: Actor,
  ) {
    const { page = 1, pageSize = 20, category, regionCode, status, dateFrom, dateTo } = query
    const keyword = query.keyword?.trim()
    const owner = query.owner?.trim()
    const hasTag = (kind: "OBJECT" | "BRAND", code: string) => sql`exists (
      select 1 from ${headquartersProjectTags} where ${headquartersProjectTags.projectId} = ${projects.id}
        and ${headquartersProjectTags.kind} = ${kind} and ${headquartersProjectTags.code} = ${code}
    )`
    const isMember = sql`exists (select 1 from ${headquartersProjectMembers}
      where ${headquartersProjectMembers.projectId} = ${projects.id}
        and ${headquartersProjectMembers.userId} = ${actorId})`
    const where = and(
      or(
        assigned(actorId),
        isMember,
        managedOrgIds.length ? inArray(projects.ownerOrgId, managedOrgIds) : undefined,
      ),
      workspaceConditions(actor, query),
      query.projectId === undefined ? undefined : eq(projects.id, query.projectId),
      keyword
        ? or(
            sql`locate(${keyword}, ${projects.code}) > 0`,
            sql`locate(${keyword}, ${projects.name}) > 0`,
          )
        : undefined,
      category ? eq(projects.category, category) : undefined,
      query.serviceFieldCode ? eq(projects.serviceFieldCode, query.serviceFieldCode) : undefined,
      query.objectCode ? hasTag("OBJECT", query.objectCode) : undefined,
      query.brandCode ? hasTag("BRAND", query.brandCode) : undefined,
      owner
        ? or(
            sql`locate(${owner}, ${director.name}) > 0`,
            sql`locate(${owner}, ${manager.name}) > 0`,
          )
        : undefined,
      regionCode
        ? or(
            eq(projects.districtCode, regionCode),
            eq(administrativeRegions.parentCode, regionCode),
            eq(city.parentCode, regionCode),
          )
        : undefined,
      status === "UNFILLED"
        ? isNull(projects.status)
        : status
          ? eq(projects.status, status)
          : undefined,
      dateFrom || dateTo
        ? and(isNotNull(projects.startDate), isNotNull(projects.endDate))
        : undefined,
      dateFrom ? gte(projects.endDate, dateFrom) : undefined,
      dateTo ? lte(projects.startDate, dateTo) : undefined,
    )
    return this.database.transaction(
      async (tx) => {
        const matching = tx.$with("visible_headquarters_projects").as(
          tx
            .select({
              id: projects.id,
              code: projects.code,
              name: projects.name,
              category: projects.category,
              ownerOrgId: projects.ownerOrgId,
              orgName: sql<string | null>`${organizations.name}`.as("org_name"),
              directorName: sql<string | null>`${director.name}`.as("director_name"),
              managerName: sql<string | null>`${manager.name}`.as("manager_name"),
              districtName: sql<string | null>`${administrativeRegions.name}`.as("district_name"),
              startDate: projects.startDate,
              endDate: projects.endDate,
              status: projects.status,
              serviceFieldCode: projects.serviceFieldCode,
              editable: (canEdit
                ? sql<number>`if(${projects.status} in ('DRAFT', 'RETURNED') and ${assigned(actorId)}, 1, 0)`
                : sql<number>`0`
              ).as("editable"),
              memberProject: sql<number>`if(${isMember}, 1, 0)`.as("member_project"),
              ownProject: sql<number>`if(${assigned(actorId)}, 1, 0)`.as("own_project"),
              managerProject: sql<number>`if(${projects.managerId} = ${actorId}, 1, 0)`.as(
                "manager_project",
              ),
              updatedAt: projects.updatedAt,
            })
            .from(projects)
            .leftJoin(director, eq(director.id, projects.directorId))
            .leftJoin(manager, eq(manager.id, projects.managerId))
            .leftJoin(organizations, eq(organizations.id, projects.ownerOrgId))
            .leftJoin(administrativeRegions, eq(administrativeRegions.code, projects.districtCode))
            .leftJoin(city, eq(city.code, administrativeRegions.parentCode))
            .where(where),
        )
        const [result] = await tx.with(matching).select({ total: count() }).from(matching)
        const list = await tx
          .with(matching)
          .select()
          .from(matching)
          .orderBy(desc(matching.updatedAt), desc(matching.id))
          .limit(pageSize)
          .offset((page - 1) * pageSize)
        const tagRows = list.length
          ? await tx
              .select()
              .from(headquartersProjectTags)
              .where(
                inArray(
                  headquartersProjectTags.projectId,
                  list.map((row) => row.id),
                ),
              )
              .orderBy(headquartersProjectTags.code)
          : []
        return {
          list: list.map((row) => ({
            ...row,
            editable: Boolean(row.editable),
            ownProject: Boolean(row.ownProject),
            memberProject: Boolean(row.memberProject),
            managerProject: Boolean(row.managerProject),
            objectCodes: tagRows
              .filter((tag) => tag.projectId === row.id && tag.kind === "OBJECT")
              .map((tag) => tag.code),
            brandCodes: tagRows
              .filter((tag) => tag.projectId === row.id && tag.kind === "BRAND")
              .map((tag) => tag.code),
          })),
          total: result?.total ?? 0,
          page,
          pageSize,
        }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    )
  }

  async activeOrganization(id: number) {
    const [row] = await this.database
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.id, id), eq(organizations.status, "ACTIVE")))
      .limit(1)
    return !!row
  }

  async activeDistrict(code: string) {
    const [row] = await this.database
      .select({ code: administrativeRegions.code })
      .from(administrativeRegions)
      .where(
        and(
          eq(administrativeRegions.code, code),
          eq(administrativeRegions.enabled, true),
          eq(administrativeRegions.kind, "ADMIN"),
          eq(administrativeRegions.level, 3),
        ),
      )
      .limit(1)
    return !!row
  }

  partnerOptions(actor: Actor, keyword?: string) {
    const match = keyword?.trim()
    return this.database
      .select({ id: resources.id, name: resources.name, region: resources.region })
      .from(resources)
      .where(
        and(
          resourceScope(actor),
          eq(resources.status, "ACTIVE"),
          match ? sql`locate(${match}, ${resources.name}) > 0` : undefined,
        ),
      )
      .orderBy(resources.name, resources.id)
      .limit(50)
  }

  async visiblePartner(actor: Actor, id: number) {
    const [row] = await this.database
      .select({ id: resources.id })
      .from(resources)
      .where(and(eq(resources.id, id), eq(resources.status, "ACTIVE"), resourceScope(actor)))
      .limit(1)
    return row?.id
  }

  private async linkedPartner(
    tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
    actor: Actor,
    id: number,
  ) {
    requirePermission(actor, "resource:view")
    const [row] = await tx
      .select({ name: resources.name })
      .from(resources)
      .where(and(eq(resources.id, id), eq(resources.status, "ACTIVE"), resourceScope(actor)))
      .for("update")
    if (!row) throw AppError.notFound("合作资源不可用或不在可读范围")
    return { partnerId: id, partnerNameSnapshot: row.name }
  }

  async createDraft(actor: Actor, orgId: number, code: string, draft: HeadquartersDraft) {
    return this.database.transaction(async (tx) => {
      const { partnerId, ...values } = draft
      const partner =
        partnerId === undefined || partnerId === null
          ? { partnerId: null }
          : await this.linkedPartner(tx, actor, partnerId)
      const [project] = await tx
        .insert(projects)
        .values({
          ...values,
          ...partner,
          code,
          ownerOrgId: orgId,
          directorId: actor.user.id,
          status: "DRAFT",
        })
        .$returningId()
      return { id: project.id, code, version: 1 }
    })
  }

  async getDraft(actorId: number, id: number, amount: boolean) {
    const [row] = await this.database
      .select({
        id: projects.id,
        code: projects.code,
        version: projects.version,
        name: projects.name,
        category: projects.category,
        signingEntity: projects.signingEntity,
        partnerNameSnapshot: projects.partnerNameSnapshot,
        partnerId: projects.partnerId,
        startDate: projects.startDate,
        endDate: projects.endDate,
        districtCode: projects.districtCode,
        purpose: projects.purpose,
        ...(amount ? { contractAmount: projects.contractAmount } : {}),
      })
      .from(projects)
      .where(ownDraft(actorId, id))
      .limit(1)
    return row
  }

  async updateDraft(actor: Actor, id: number, version: number, draft: HeadquartersDraft) {
    return this.database.transaction(async (tx) => {
      const [current] = await tx
        .select({
          partnerId: projects.partnerId,
          partnerNameSnapshot: projects.partnerNameSnapshot,
        })
        .from(projects)
        .where(and(ownDraft(actor.user.id, id), eq(projects.version, version)))
        .for("update")
      if (!current) return false
      const { partnerId, partnerNameSnapshot, ...values } = draft
      let partner =
        typeof partnerId === "number"
          ? await this.linkedPartner(tx, actor, partnerId)
          : { partnerId: null as number | null, partnerNameSnapshot: partnerNameSnapshot ?? null }
      if (partnerId === undefined && current.partnerId !== null) partner = current
      if (partnerId === null && current.partnerId !== null)
        requirePermission(actor, "resource:view")
      const [result] = await tx
        .update(projects)
        .set({ ...values, ...partner, version: version + 1 })
        .where(and(ownDraft(actor.user.id, id), eq(projects.version, version)))
      return result.affectedRows === 1
    })
  }
}
