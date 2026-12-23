import { and, desc, eq, or } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersClosures as closures,
  headquartersTerminations as terminations,
  headquartersProjects as projects,
  headquartersProjectChanges as changes,
  headquartersOutcomes as outcomes,
  headquartersProjectMetrics as metrics,
  users,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  eligibleLifecycleReviewer,
  hasStoredPermission,
} from "../shared/headquarters-lifecycle.authorization"
import { requiredMaterialBlockers } from "./headquarters-material.service"
import { applyAllocation, currentReceivable } from "../finance/headquarters-receivable-adjustment"
import { headquartersReceivableViewPermission } from "../shared/headquarters-permissions"
import { headquartersId } from "../project/headquarters.validation"
import {
  headquartersViewPermission,
  headquartersAmountPermission,
  headquartersClosureReviewPermission,
  headquartersTerminationPermission,
  headquartersTerminationReviewPermission,
} from "../shared/headquarters-permissions"

const Project = projects
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type RoleProject = { id: number; ownerOrgId: number; directorId: number; managerId: number | null }
const owned = (actorId: number) =>
  or(eq(projects.managerId, actorId), eq(projects.directorId, actorId))
const input = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    reviewerId: t.Integer({ minimum: 1, maximum: 4294967295 }),
    reason: t.String({ minLength: 1, maxLength: 1000 }),
  },
  { additionalProperties: false },
)
const kind = t.Union([t.Literal("CLOSURE"), t.Literal("TERMINATION")])
const decisionInput = t.Object(
  {
    kind,
    decision: t.Union([t.Literal("APPROVED"), t.Literal("RETURNED")]),
    reason: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
const queueInput = t.Object({ kind })

function reviewerGate(isClosure: boolean, p: RoleProject, applicantId: number) {
  return and(
    eligibleLifecycleReviewer(
      isClosure ? headquartersClosureReviewPermission : headquartersTerminationReviewPermission,
      p,
      applicantId,
    ),
    isClosure ? hasStoredPermission(headquartersAmountPermission) : undefined,
  )
}
async function pendingWork(tx: Tx, id: number) {
  const [change] = await tx
    .select({ id: changes.id })
    .from(changes)
    .where(and(eq(changes.projectId, id), eq(changes.status, "PENDING")))
    .limit(1)
  const [outcome] = await tx
    .select({ id: outcomes.id })
    .from(outcomes)
    .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
    .where(and(eq(metrics.projectId, id), eq(outcomes.status, "PENDING")))
    .limit(1)
  if (change || outcome) throw AppError.conflict("仍有待审批变更或待确认成果，请处理后再申请")
}
export function createHeadquartersDispositionRoutes() {
  return new Elysia({ prefix: "/headquarters", tags: ["总部项目"] })
    .use(createAuthentication())
    .get(
      "/projects/:id/termination",
      async ({ actor, params: { id } }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersTerminationPermission)
        const [p] = await db
          .select()
          .from(Project)
          .where(and(eq(Project.id, id), owned(actor.user.id)))
        if (!p) throw AppError.notFound("项目终止记录不可见")
        const rows = await db
          .select()
          .from(terminations)
          .where(eq(terminations.projectId, id))
          .orderBy(desc(terminations.id))
          .limit(100)
        const canSubmit = p.status === "EXECUTING"
        const candidates = canSubmit
          ? await db
              .select({ id: users.id, name: users.name })
              .from(users)
              .where(reviewerGate(false, p, actor.user.id))
              .orderBy(users.name, users.id)
          : []
        return ok({ rows, canSubmit, version: p.version, status: p.status, candidates })
      },
      { auth: "active", params: headquartersId },
    )
    .post(
      "/projects/:id/termination",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersTerminationPermission)
        const reason = body.reason.trim()
        if (!reason) throw AppError.badRequest("请填写终止原因")
        return ok(
          await db.transaction(async (tx) => {
            const [p] = await tx
              .select()
              .from(Project)
              .where(and(eq(Project.id, id), owned(actor.user.id)))
              .for("update")
            if (!p) throw AppError.notFound("可终止的项目不存在")
            if (p.status !== "EXECUTING" || p.version !== body.version)
              throw AppError.conflict("项目状态或版本已变化，请刷新")
            await pendingWork(tx, id)
            const [reviewer] = await tx
              .select({ id: users.id })
              .from(users)
              .where(and(eq(users.id, body.reviewerId), reviewerGate(false, p, actor.user.id)))
            if (!reviewer) throw AppError.badRequest("终止申请须指定合格的独立审批人")
            const [row] = await tx
              .insert(terminations)
              .values({
                projectId: id,
                applicantId: actor.user.id,
                reviewerId: reviewer.id,
                baselineVersion: p.version,
                reason,
                submittedAt: new Date(),
              })
              .$returningId()
            await tx
              .update(projects)
              .set({ status: "TERMINATION_PENDING", version: p.version + 1 })
              .where(eq(projects.id, id))
            return { id: row!.id, status: "TERMINATION_PENDING" }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: input },
    )
    .get(
      "/disposition-reviews",
      async ({ actor, query }) => {
        requirePermission(actor, headquartersViewPermission)
        const isClosure = query.kind === "CLOSURE"
        requirePermission(
          actor,
          isClosure ? headquartersClosureReviewPermission : headquartersTerminationReviewPermission,
        )
        if (isClosure) requirePermission(actor, headquartersAmountPermission)
        const table = isClosure ? closures : terminations
        const records = await db
          .select({
            id: table.id,
            projectName: projects.name,
            project: {
              id: projects.id,
              ownerOrgId: projects.ownerOrgId,
              directorId: projects.directorId,
              managerId: projects.managerId,
            },
            applicantId: table.applicantId,
            submittedAt: table.submittedAt,
          })
          .from(table)
          .innerJoin(projects, eq(table.projectId, projects.id))
          .where(
            and(
              eq(table.reviewerId, actor.user.id),
              eq(table.status, "PENDING"),
              eq(projects.status, isClosure ? "CLOSURE_PENDING" : "TERMINATION_PENDING"),
            ),
          )
          .orderBy(desc(table.id))
          .limit(100)
        const visible = []
        for (const row of records) {
          const [allowed] = await db
            .select({ id: users.id })
            .from(users)
            .where(
              and(
                eq(users.id, actor.user.id),
                reviewerGate(isClosure, row.project, row.applicantId),
              ),
            )
          if (!allowed) continue
          if (isClosure) {
            const [item] = await db
              .select({
                report: closures.report,
                actualDate: closures.actualDate,
                actualAmount: closures.actualAmount,
                baselineAmount: closures.baselineAmount,
                differenceReason: closures.differenceReason,
                shortfallReason: closures.shortfallReason,
                snapshot: closures.snapshot,
              })
              .from(closures)
              .where(eq(closures.id, row.id))
            if (item)
              if (
                item?.snapshot.allocation &&
                !actor.profile.permissions.includes(headquartersReceivableViewPermission)
              )
                continue
            visible.push({ id: row.id, projectName: row.projectName, kind: "CLOSURE", ...item })
          } else {
            const [item] = await db
              .select({ reason: terminations.reason })
              .from(terminations)
              .where(eq(terminations.id, row.id))
            if (item)
              visible.push({
                id: row.id,
                projectName: row.projectName,
                kind: "TERMINATION",
                reason: item.reason,
              })
          }
        }
        return ok(visible)
      },
      { auth: "active", query: queueInput },
    )
    .post(
      "/disposition-reviews/:id/decision",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        const isClosure = body.kind === "CLOSURE"
        requirePermission(
          actor,
          isClosure ? headquartersClosureReviewPermission : headquartersTerminationReviewPermission,
        )
        if (isClosure) requirePermission(actor, headquartersAmountPermission)
        const reason = body.reason?.trim() || null
        if (body.decision === "RETURNED" && !reason) throw AppError.badRequest("退回须填写原因")
        return ok(
          await db.transaction(async (tx) => {
            const table = isClosure ? closures : terminations
            const [route] = await tx
              .select({ projectId: table.projectId })
              .from(table)
              .where(and(eq(table.id, id), eq(table.reviewerId, actor.user.id)))
            if (!route) throw AppError.notFound("待办不存在")
            const [p] = await tx
              .select()
              .from(projects)
              .where(eq(projects.id, route.projectId))
              .for("update")
            const [row] = await tx
              .select({
                status: table.status,
                applicantId: table.applicantId,
                version: isClosure ? closures.baseVersion : terminations.baselineVersion,
              })
              .from(table)
              .where(eq(table.id, id))
              .for("update")
            if (!p || !row) throw AppError.notFound("待办不存在")
            const [allowed] = await tx
              .select({ id: users.id })
              .from(users)
              .where(and(eq(users.id, actor.user.id), reviewerGate(isClosure, p, row.applicantId)))
            if (!allowed) throw AppError.notFound("待办不存在")
            if (
              row.status !== "PENDING" ||
              p.status !== (isClosure ? "CLOSURE_PENDING" : "TERMINATION_PENDING") ||
              p.version !== row.version + 1
            )
              throw AppError.conflict("项目状态或申请版本已变化")
            if (body.decision === "APPROVED") {
              await pendingWork(tx, p.id)
              if (isClosure) {
                const [closure] = await tx
                  .select({ snapshot: closures.snapshot, amount: closures.actualAmount })
                  .from(closures)
                  .where(eq(closures.id, id))
                  .for("update")
                if (!closure) throw AppError.notFound("结项不存在")
                if (closure.snapshot.allocation) {
                  requirePermission(actor, headquartersReceivableViewPermission)
                  const [financeReviewer] = await tx
                    .select({ id: users.id })
                    .from(users)
                    .where(
                      and(
                        eq(users.id, actor.user.id),
                        hasStoredPermission(headquartersReceivableViewPermission),
                      ),
                    )
                  if (!financeReviewer) throw AppError.forbidden("已丧失财务审核权限")
                  await applyAllocation(
                    tx,
                    p,
                    closure.amount,
                    closure.snapshot.allocation.before,
                    closure.snapshot.allocation.after,
                  )
                } else if (currentReceivable(p) !== closure.amount) {
                  throw AppError.conflict("缺少已确认的分期调差，请退回并重新提交")
                }
                const materials = await requiredMaterialBlockers(tx, p.id)
                if (materials.length)
                  throw AppError.conflict(
                    "必需材料未齐：" + materials.map((m) => m.name).join("、"),
                  )
              }
            }
            const updates = { status: body.decision, reviewReason: reason, decidedAt: new Date() }
            if (isClosure) await tx.update(closures).set(updates).where(eq(closures.id, id))
            else await tx.update(terminations).set(updates).where(eq(terminations.id, id))
            const status =
              body.decision === "RETURNED" ? "EXECUTING" : isClosure ? "ARCHIVED" : "TERMINATED"
            await tx
              .update(projects)
              .set({ status, version: p.version + 1 })
              .where(eq(projects.id, p.id))
            return { id, status, version: p.version + 1 }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: decisionInput },
    )
}
