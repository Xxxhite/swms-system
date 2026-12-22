import { and, desc, eq, inArray, isNull } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersFollowups as followups,
  headquartersProjects as projects,
  users,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { AppError } from "@/utils/errors"
import { requirePermission, type Actor } from "@/utils/authorization"
import { ok } from "@/utils/response"
import { headquartersReportGate, headquartersReportScope } from "./headquarters-analysis.service"
import { headquartersProgress } from "./headquarters-analysis-progress"
import { headquartersRisk } from "./headquarters-analysis-risk"
import { utc8BusinessDate } from "../finance/headquarters-receivable-aging"
import { decimalUnits } from "@/utils/decimal"
import { hasStoredPermission } from "../shared/headquarters-lifecycle.authorization"
import {
  headquartersFollowupView,
  headquartersFollowupCreate,
  headquartersFollowupComplete,
  headquartersViewPermission,
  headquartersReceivableViewPermission,
  headquartersAmountPermission,
} from "../shared/headquarters-permissions"
import { headquartersId } from "../project/headquarters.validation"

const positive = t.Integer({ minimum: 1, maximum: 4294967295 })
const create = t.Object(
  {
    projectId: positive,
    sourceKind: t.Union([t.Literal("OUTCOME"), t.Literal("RECEIVABLE")]),
    sourceId: positive,
    ownerId: positive,
    title: t.String({ minLength: 1, maxLength: 150 }),
    notes: t.String({ maxLength: 2000 }),
    dueDate: t.String({ format: "date" }),
    requestKey: t.String({ pattern: "^[a-z0-9-]{16,64}$" }),
  },
  { additionalProperties: false },
)
const complete = t.Object(
  { version: positive, result: t.String({ minLength: 1, maxLength: 2000 }) },
  { additionalProperties: false },
)
const owner = alias(users, "hq_followup_owner")
const eligible = (p: { directorId: number; managerId: number | null }, financial: boolean) =>
  and(
    inArray(users.id, [p.directorId, ...(p.managerId ? [p.managerId] : [])]),
    eq(users.status, "ACTIVE"),
    hasStoredPermission(headquartersViewPermission),
    hasStoredPermission("analysis:view"),
    hasStoredPermission("analysis:report:view"),
    hasStoredPermission(headquartersFollowupView),
    hasStoredPermission(headquartersFollowupComplete),
    ...(financial
      ? [
          hasStoredPermission(headquartersAmountPermission),
          hasStoredPermission(headquartersReceivableViewPermission),
        ]
      : []),
  )
const hasFinance = (actor: Actor) =>
  [headquartersAmountPermission, headquartersReceivableViewPermission].every((p) =>
    actor.profile.permissions.includes(p),
  )
function view(actor: Actor) {
  headquartersReportGate(actor)
  requirePermission(actor, headquartersFollowupView)
}
export function createHeadquartersFollowupRoutes() {
  return new Elysia({ prefix: "/analysis/headquarters/followups", tags: ["总部风险跟进"] })
    .use(createAuthentication())
    .get(
      "/",
      async ({ actor, query }) => {
        view(actor)
        return ok(
          await db
            .select({
              id: followups.id,
              projectId: followups.projectId,
              projectName: projects.name,
              title: followups.title,
              notes: followups.notes,
              sourceKind: followups.sourceKind,
              sourceId: followups.sourceId,
              ownerId: followups.ownerId,
              ownerName: owner.name,
              dueDate: followups.dueDate,
              result: followups.result,
              completedAt: followups.completedAt,
              version: followups.version,
            })
            .from(followups)
            .innerJoin(projects, eq(projects.id, followups.projectId))
            .innerJoin(owner, eq(owner.id, followups.ownerId))
            .where(
              and(
                headquartersReportScope(actor),
                hasFinance(actor) ? undefined : eq(followups.sourceKind, "OUTCOME"),
                query.mine ? eq(followups.ownerId, actor.user.id) : undefined,
                query.open ? isNull(followups.completedAt) : undefined,
              ),
            )
            .orderBy(followups.completedAt, followups.dueDate, desc(followups.id))
            .limit(query.mine ? 25 : 100),
        )
      },
      {
        auth: "active",
        query: t.Object({
          mine: t.Optional(t.BooleanString()),
          open: t.Optional(t.BooleanString()),
        }),
      },
    )
    .get(
      "/candidates/:id",
      async ({ actor, params: { id }, query }) => {
        view(actor)
        requirePermission(actor, headquartersFollowupCreate)
        if (query.financial && !hasFinance(actor)) throw AppError.forbidden()
        const [p] = await db
          .select({ directorId: projects.directorId, managerId: projects.managerId })
          .from(projects)
          .where(and(eq(projects.id, id), headquartersReportScope(actor)))
        if (!p) throw AppError.notFound("总部项目不可见")
        return ok(
          await db
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(eligible(p, query.financial ?? false))
            .orderBy(users.name),
        )
      },
      {
        auth: "active",
        params: headquartersId,
        query: t.Object({ financial: t.Optional(t.BooleanString()) }),
      },
    )
    .post(
      "/",
      async ({ actor, body }) => {
        view(actor)
        requirePermission(actor, headquartersFollowupCreate)
        const title = body.title.trim(),
          notes = body.notes.trim(),
          financial = body.sourceKind === "RECEIVABLE"
        if (!title) throw AppError.badRequest("请填写跟进标题")
        if (body.dueDate < utc8BusinessDate()) throw AppError.badRequest("期限不能早于当前业务日")
        if (financial && !hasFinance(actor)) throw AppError.forbidden()
        return ok(
          await db.transaction(async (tx) => {
            const [p] = await tx
              .select()
              .from(projects)
              .where(and(eq(projects.id, body.projectId), headquartersReportScope(actor)))
              .for("update")
            if (!p) throw AppError.notFound("总部项目不可见")
            const [prior] = await tx
              .select()
              .from(followups)
              .where(
                and(
                  eq(followups.createdBy, actor.user.id),
                  eq(followups.requestKey, body.requestKey),
                ),
              )
            if (prior) {
              if (
                prior.projectId !== p.id ||
                prior.sourceKind !== body.sourceKind ||
                prior.sourceId !== body.sourceId ||
                prior.title !== title ||
                prior.notes !== notes ||
                prior.ownerId !== body.ownerId ||
                prior.dueDate !== body.dueDate
              )
                throw AppError.conflict("同请求的跟进内容不同")
              return { id: prior.id }
            }
            const [candidate] = await tx
              .select({ id: users.id })
              .from(users)
              .where(and(eq(users.id, body.ownerId), eligible(p, financial)))
            if (!candidate) throw AppError.badRequest("责任人须为仍可处理的项目负责人或经理")
            const found = financial
              ? (await headquartersRisk(tx, actor, { projectId: p.id })).rows[0]?.installments.some(
                  (x) => x.id === body.sourceId && decimalUnits(x.overdueBalance, false, 65) > 0n,
                )
              : (await headquartersProgress(tx, actor, { projectId: p.id })).quantitative.some(
                  (x) => x.id === body.sourceId && decimalUnits(x.shortfall, false, 65) > 0n,
                )
            if (!found) throw AppError.conflict("来源不存在或已不属于当前差额，请刷新后核对")
            const [open] = await tx
              .select({ id: followups.id })
              .from(followups)
              .where(
                and(
                  eq(followups.projectId, p.id),
                  eq(followups.sourceKind, body.sourceKind),
                  eq(followups.sourceId, body.sourceId),
                  isNull(followups.completedAt),
                ),
              )
            if (open) throw AppError.conflict("此来源已有未办结的跟进")
            const [created] = await tx
              .insert(followups)
              .values({
                projectId: p.id,
                sourceKind: body.sourceKind,
                sourceId: body.sourceId,
                title,
                notes,
                dueDate: body.dueDate,
                ownerId: body.ownerId,
                createdBy: actor.user.id,
                requestKey: body.requestKey,
              })
              .$returningId()
            return created
          }),
        )
      },
      { auth: "active", body: create },
    )
    .post(
      "/:id/complete",
      async ({ actor, params: { id }, body }) => {
        view(actor)
        requirePermission(actor, headquartersFollowupComplete)
        const result = body.result.trim()
        if (!result) throw AppError.badRequest("请填写跟进结果")
        return ok(
          await db.transaction(async (tx) => {
            const [row] = await tx
              .select({ row: followups })
              .from(followups)
              .innerJoin(projects, eq(projects.id, followups.projectId))
              .where(
                and(
                  eq(followups.id, id),
                  eq(followups.ownerId, actor.user.id),
                  headquartersReportScope(actor),
                  hasFinance(actor) ? undefined : eq(followups.sourceKind, "OUTCOME"),
                ),
              )
              .for("update")
            if (!row) throw AppError.notFound("未找到本人授权的总部跟进")
            if (row.row.completedAt) {
              if (row.row.result === result) return { id, version: row.row.version }
              throw AppError.conflict("跟进已办结")
            }
            if (row.row.version !== body.version) throw AppError.conflict("跟进版本已变化")
            const version = row.row.version + 1
            await tx
              .update(followups)
              .set({ result, completedAt: new Date(), completedBy: actor.user.id, version })
              .where(eq(followups.id, id))
            return { id, version }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: complete },
    )
}
