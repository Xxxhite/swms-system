import { and, count, eq, or, sql, sum } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersMetricStandards as standards,
  headquartersMetricTargets as targets,
  headquartersOutcomes as outcomes,
  headquartersProjectMetrics as metrics,
  headquartersProjectMembers as members,
  headquartersProjects as projects,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission } from "@/utils/authorization"
import { decimalText, decimalUnits } from "@/utils/decimal"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  headquartersPlanPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import { headquartersId } from "../project/headquarters.validation"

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

const targetParams = t.Object({
  id: t.Numeric({ minimum: 1, maximum: 4294967295 }),
  metricId: t.Numeric({ minimum: 1, maximum: 4294967295 }),
})
const versionField = t.Integer({ minimum: 1 })
const targetInput = t.Object(
  {
    version: versionField,
    kind: t.Union([t.Literal("QUANTITATIVE"), t.Literal("QUALITATIVE")]),
    quantity: t.Optional(t.String({ maxLength: 13 })),
    criterion: t.Optional(t.String({ maxLength: 4000 })),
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

        // 每个原指标只连接当前有效成果；不会跨项目、标准口径或定性/定量合并。
        const confirmed = db
          .select({
            metricId: outcomes.metricId,
            count: count().as("confirmed_count"),
            quantity: sum(outcomes.quantity).as("confirmed_quantity"),
          })
          .from(outcomes)
          .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
          .where(and(eq(metrics.projectId, id), eq(outcomes.status, "CONFIRMED")))
          .groupBy(outcomes.metricId)
          .as("confirmed")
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
            effectiveCount: confirmed.count,
            effectiveQuantity: confirmed.quantity,
            target: {
              kind: targets.kind,
              quantity: targets.quantity,
              criterion: targets.criterion,
            },
          })
          .from(metrics)
          .leftJoin(standards, eq(metrics.standardId, standards.id))
          .leftJoin(targets, eq(metrics.id, targets.metricId))
          .leftJoin(confirmed, eq(metrics.id, confirmed.metricId))
          .where(eq(metrics.projectId, id))
          .orderBy(metrics.id)
        return ok({
          version: project.version,
          canEdit,

          rows: rows.map(({ effectiveQuantity, effectiveCount, ...row }) => {
            const kind = [
              "EXECUTING",
              "CLOSURE_PENDING",
              "ARCHIVED",
              "TERMINATION_PENDING",
              "TERMINATED",
            ].includes(project.status ?? "")
              ? row.target?.kind
              : undefined
            if (kind === "QUALITATIVE") {
              return {
                ...row,
                progress: { kind, confirmedFacts: effectiveCount ?? 0, evaluation: "UNASSESSED" },
              }
            }
            if (kind === "QUANTITATIVE" && row.target?.quantity) {
              const target = decimalUnits(row.target.quantity, true)
              const completed = decimalUnits(effectiveQuantity ?? "0", false, 65)
              const completionRate = decimalText((completed * 10000n + target / 2n) / target)
              return {
                ...row,
                progress: { kind, effectiveQuantity: decimalText(completed), completionRate },
              }
            }
            return { ...row, progress: null }
          }),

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
              const [current] = await tx
                .select({ id: metrics.id, unit: metrics.unit, kind: targets.kind })
                .from(metrics)
                .leftJoin(targets, eq(metrics.id, targets.metricId))
                .where(where)
              if (current?.kind === "QUANTITATIVE" && current.unit !== unit)
                throw AppError.conflict("已有定量目标，不能直接更换单位")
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
    .put(
      "/:id/metrics/:metricId/target",
      async ({ actor, params: { id, metricId }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersPlanPermission)
        if (!Number.isInteger(id) || !Number.isInteger(metricId))
          throw AppError.badRequest("项目和指标编号须为整数")
        const { kind, quantity, criterion } = body
        if (kind === "QUANTITATIVE") {
          if (
            criterion !== undefined ||
            !quantity ||
            !/^(?:0|[1-9][0-9]{0,9})(?:[.][0-9]{1,2})?$/.test(quantity) ||
            !/[1-9]/.test(quantity)
          )
            throw AppError.badRequest("定量目标须大于零、最多两位小数，且不能同时填写定性标准")
        } else if (quantity !== undefined || !criterion?.trim()) {
          throw AppError.badRequest("定性目标须填写达成标准，且不能同时填写定量数值")
        }
        const values = {
          kind,
          quantity: kind === "QUANTITATIVE" ? quantity! : null,
          criterion: kind === "QUALITATIVE" ? criterion!.trim() : null,
        }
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
            if (!project) throw AppError.notFound("可维护目标的项目不存在")
            if (project.version !== body.version) throw AppError.conflict("项目已变化，请刷新")
            const [metric] = await tx
              .select({ id: metrics.id })
              .from(metrics)
              .where(and(eq(metrics.id, metricId), eq(metrics.projectId, id)))
            if (!metric) throw AppError.notFound("项目指标不存在")
            await tx
              .insert(targets)
              .values({ metricId, ...values })
              .onDuplicateKeyUpdate({ set: values })
            await tx
              .update(projects)
              .set({ version: body.version + 1 })
              .where(eq(projects.id, id))
            return { version: body.version + 1 }
          }),
        )
      },
      { auth: "active", params: targetParams, body: targetInput },
    )
}
