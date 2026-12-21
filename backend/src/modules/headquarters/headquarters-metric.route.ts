import { and, eq, or, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db"
import {
  headquartersMetricStandards as standards,
  headquartersProjectMetrics as metrics,
  headquartersProjectMembers as members,
  headquartersProjects as projects,
} from "@/db/schema"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import { headquartersPlanPermission, headquartersViewPermission } from "./headquarters-permissions"
import { headquartersId } from "./headquarters.validation"

const metricInput = t.Object(
  {
    id: t.Nullable(t.Integer({ minimum: 1 })),
    version: t.Integer({ minimum: 1 }),
    name: t.String({ minLength: 1, maxLength: 150 }),
    definition: t.String({ minLength: 1, maxLength: 4000 }),
    unit: t.String({ minLength: 1, maxLength: 20 }),
    standardId: t.Nullable(t.Integer({ minimum: 1 })),
  },
  { additionalProperties: false },
)

export function createHeadquartersMetricRoutes() {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication())
    .get(
      "/:id/metrics",
      async ({ actor, params: { id } }) => {
        requirePermission(actor, headquartersViewPermission)
        const actorId = actor.user.id
        const [project] = await db
          .select({
            version: projects.version,
            status: projects.status,
            managerId: projects.managerId,
          })
          .from(projects)
          .where(
            and(
              eq(projects.id, id),
              or(
                eq(projects.directorId, actorId),
                eq(projects.managerId, actorId),
                sql`exists (select 1 from ${members} where ${members.projectId} = ${projects.id} and ${members.userId} = ${actorId})`,
              ),
            ),
          )
        if (!project) throw AppError.notFound("总部项目指标不可见")
        const canEdit =
          project.status === "PREPARING" &&
          project.managerId === actorId &&
          actor.profile.permissions.includes(headquartersPlanPermission)
        const rows = await db
          .select({
            id: metrics.id,
            name: metrics.name,
            definition: metrics.definition,
            unit: metrics.unit,
            standardId: metrics.standardId,
            standardCode: standards.code,
            standardName: standards.name,
            standardDefinition: standards.definition,
          })
          .from(metrics)
          .leftJoin(standards, eq(metrics.standardId, standards.id))
          .where(eq(metrics.projectId, id))
          .orderBy(metrics.id)
        return ok({
          version: project.version,
          canEdit,
          rows,
          standards: canEdit ? await db.select().from(standards).orderBy(standards.code) : [],
        })
      },
      { auth: "active", params: headquartersId },
    )
    .put(
      "/:id/metrics",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersPlanPermission)
        const { id: metricId, version, standardId } = body
        const name = body.name.trim(),
          definition = body.definition.trim(),
          unit = body.unit.trim()
        if (!name || !definition || !unit) throw AppError.badRequest("请填写指标原名、口径和单位")
        return ok(
          await db.transaction(async (tx) => {
            const [project] = await tx
              .select({ version: projects.version })
              .from(projects)
              .where(
                and(
                  eq(projects.id, id),
                  eq(projects.managerId, actor.user.id),
                  eq(projects.status, "PREPARING"),
                ),
              )
              .for("update")
            if (!project) throw AppError.notFound("可维护指标的项目不存在")
            if (project.version !== version) throw AppError.conflict("项目已变化，请刷新")
            if (standardId !== null) {
              const [standard] = await tx
                .select({ unit: standards.unit })
                .from(standards)
                .where(eq(standards.id, standardId))
              if (!standard || standard.unit !== unit)
                throw AppError.badRequest("标准口径不存在或单位不一致")
            }
            const values = { name, definition, unit, standardId }
            if (metricId !== null) {
              const where = and(eq(metrics.projectId, id), eq(metrics.id, metricId))
              const [current] = await tx.select({ id: metrics.id }).from(metrics).where(where)
              if (!current) throw AppError.notFound("项目指标不存在")
              await tx.update(metrics).set(values).where(where)
            } else await tx.insert(metrics).values({ projectId: id, ...values })
            await tx
              .update(projects)
              .set({ version: version + 1 })
              .where(eq(projects.id, id))
            return { version: version + 1 }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: metricInput },
    )
}
