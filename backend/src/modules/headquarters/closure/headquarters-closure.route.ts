import { and, desc, eq, gt, sum } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersClosures as closures,
  headquartersProjects as projects,
  headquartersProjectChanges as changes,
  headquartersProjectMetrics as metrics,
  headquartersMetricTargets as targets,
  headquartersOutcomes as outcomes,
  users,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission, type Actor } from "@/utils/authorization"
import { decimalText, decimalUnits } from "@/utils/decimal"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  eligibleLifecycleReviewer,
  hasStoredPermission,
} from "../shared/headquarters-lifecycle.authorization"
import { requiredMaterialBlockers } from "./headquarters-material.service"
import {
  headquartersAmountPermission,
  headquartersClosurePermission,
  headquartersClosureReviewPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import {
  allocationInput,
  currentReceivable,
  validateAllocation,
} from "../finance/headquarters-receivable-adjustment"
import { activeInstallments } from "../finance/headquarters-receivable.service"
import {
  headquartersInstallmentPermission,
  headquartersReceivableViewPermission,
} from "../shared/headquarters-permissions"
import { headquartersId } from "../project/headquarters.validation"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Query = Tx | typeof db
const input = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    reviewerId: t.Integer({ minimum: 1, maximum: 4294967295 }),
    report: t.String({ minLength: 1, maxLength: 8000 }),
    actualDate: t.String({ format: "date" }),
    actualAmount: t.String({ minLength: 1, maxLength: 15 }),
    allocation: t.Optional(allocationInput),
    differenceReason: t.Optional(t.String({ maxLength: 1000 })),
    shortfallReason: t.Optional(t.String({ maxLength: 1000 })),
  },
  { additionalProperties: false },
)
const allow = (actor: Actor) => {
  requirePermission(actor, headquartersViewPermission)
  requirePermission(actor, headquartersClosurePermission)
  requirePermission(actor, headquartersAmountPermission)
}
async function readiness(q: Query, id: number) {
  const material = await requiredMaterialBlockers(q, id)
  const pendingChanges = await q
    .select({ id: changes.id })
    .from(changes)
    .where(and(eq(changes.projectId, id), eq(changes.status, "PENDING")))
    .orderBy(changes.id)
  const pendingOutcomes = await q
    .select({ id: outcomes.id, name: metrics.name })
    .from(outcomes)
    .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
    .where(and(eq(metrics.projectId, id), eq(outcomes.status, "PENDING")))
    .orderBy(outcomes.id)
  const amounts = q
    .select({
      metricId: outcomes.metricId,
      quantity: sum(outcomes.quantity).as("confirmed_amount"),
    })
    .from(outcomes)
    .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
    .where(and(eq(metrics.projectId, id), eq(outcomes.status, "CONFIRMED")))
    .groupBy(outcomes.metricId)
    .as("amounts")
  const quantified = await q
    .select({
      metricId: metrics.id,
      name: metrics.name,
      unit: metrics.unit,
      target: targets.quantity,
      quantity: amounts.quantity,
    })
    .from(metrics)
    .innerJoin(targets, eq(metrics.id, targets.metricId))
    .leftJoin(amounts, eq(metrics.id, amounts.metricId))
    .where(and(eq(metrics.projectId, id), eq(targets.kind, "QUANTITATIVE")))
    .orderBy(metrics.id)
  const shortfalls = quantified.flatMap((r) => {
    if (!r.target) return []
    const actual = decimalUnits(r.quantity ?? "0", false, 65),
      goal = decimalUnits(r.target, true)
    return actual < goal
      ? [
          {
            metricId: r.metricId,
            name: r.name,
            unit: r.unit,
            quantity: decimalText(actual),
            target: decimalText(goal),
          },
        ]
      : []
  })
  return { material, pendingChanges, pendingOutcomes, shortfalls }
}
function closureEligible(
  project: { ownerOrgId: number; directorId: number; managerId: number | null },
  applicantId: number,
) {
  return and(
    eligibleLifecycleReviewer(headquartersClosureReviewPermission, project, applicantId),
    hasStoredPermission(headquartersAmountPermission),
  )
}
export function createHeadquartersClosureRoutes() {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication())
    .get(
      "/:id/closure",
      async ({ actor, params: { id } }) => {
        allow(actor)
        const [project] = await db
          .select()
          .from(projects)
          .where(and(eq(projects.id, id), eq(projects.managerId, actor.user.id)))
        if (!project) throw AppError.notFound("项目结项不可见")
        const rows = await db
          .select()
          .from(closures)
          .where(eq(closures.projectId, id))
          .orderBy(desc(closures.id))
          .limit(100)
        const canSubmit = project.status === "EXECUTING"
        const candidates = canSubmit
          ? await db
              .select({ id: users.id, name: users.name })
              .from(users)
              .where(closureEligible(project, actor.user.id))
              .orderBy(users.name, users.id)
          : []
        return ok({
          version: project.version,
          status: project.status,
          baselineAmount: currentReceivable(project),
          canSubmit,
          ready: canSubmit ? await readiness(db, id) : null,
          installments:
            actor.profile.permissions.includes(headquartersReceivableViewPermission) &&
            actor.profile.permissions.includes(headquartersInstallmentPermission)
              ? await activeInstallments(db, id)
              : [],
          candidates,
          financialCandidates: canSubmit
            ? await db
                .select({ id: users.id, name: users.name })
                .from(users)
                .where(
                  and(
                    closureEligible(project, actor.user.id),
                    hasStoredPermission(headquartersReceivableViewPermission),
                  ),
                )
                .orderBy(users.name, users.id)
            : [],
          rows,
        })
      },
      { auth: "active", params: headquartersId },
    )
    .post(
      "/:id/closure",
      async ({ actor, params: { id }, body }) => {
        allow(actor)
        const report = body.report.trim(),
          differenceReason = body.differenceReason?.trim() || null,
          shortfallReason = body.shortfallReason?.trim() || null
        if (!report) throw AppError.badRequest("请填写结项报告")
        const amount = decimalText(decimalUnits(body.actualAmount.trim(), false, 12))
        return ok(
          await db.transaction(async (tx) => {
            const [project] = await tx
              .select()
              .from(projects)
              .where(and(eq(projects.id, id), eq(projects.managerId, actor.user.id)))
              .for("update")
            if (!project) throw AppError.notFound("可提交结项的项目不存在")
            if (project.status !== "EXECUTING" || project.version !== body.version)
              throw AppError.conflict("项目状态或版本已变化，请刷新")
            const ready = await readiness(tx, id)
            const blockers = [
              ...ready.material.map(
                (r) =>
                  `必需材料：${r.name}（${r.status === "MISSING" ? "缺件" : r.status === "RETURNED" ? "已退回" : "未核对"}）`,
              ),
              ...ready.pendingChanges.map((r) => `变更 #${r.id} 待审批`),
              ...ready.pendingOutcomes.map((r) => `成果 #${r.id}（${r.name}）待确认`),
            ]
            if (blockers.length) throw AppError.conflict(blockers.join("；"))
            if (!project.startDate || body.actualDate < project.startDate)
              throw AppError.badRequest("实际结项日期不能早于服务开始日期")
            const [later] = await tx
              .select({ id: outcomes.id })
              .from(outcomes)
              .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
              .where(
                and(
                  eq(metrics.projectId, id),
                  eq(outcomes.status, "CONFIRMED"),
                  gt(outcomes.serviceDate, body.actualDate),
                ),
              )
              .limit(1)
            if (later) throw AppError.badRequest("实际结项日期不能早于已确认服务日期")
            const prior = currentReceivable(project)
            const changedAmount =
              prior === null || decimalUnits(prior, false, 12) !== decimalUnits(amount, false, 12)
            let allocation: Awaited<ReturnType<typeof validateAllocation>> | undefined
            if (changedAmount && !differenceReason)
              throw AppError.badRequest("结项金额不同于应收基准或基准未设置，须填写金额差异说明")
            if (changedAmount || body.allocation) {
              requirePermission(actor, headquartersReceivableViewPermission)
              requirePermission(actor, headquartersInstallmentPermission)
              if (!body.allocation)
                throw AppError.badRequest("有效应收有变化，须填写全部现行分期的调整金额")

              allocation = await validateAllocation(tx, id, amount, body.allocation)
            }
            if (ready.shortfalls.length && !shortfallReason)
              throw AppError.badRequest("仍有未达目标的指标，请填写说明交验收人判断")
            const [reviewer] = await tx
              .select({ id: users.id })
              .from(users)
              .where(
                and(
                  eq(users.id, body.reviewerId),
                  closureEligible(project, actor.user.id),
                  allocation
                    ? hasStoredPermission(headquartersReceivableViewPermission)
                    : undefined,
                ),
              )
            if (!reviewer) throw AppError.badRequest("指定验收人不可用，须独立且具备验收和金额权限")
            const [row] = await tx
              .insert(closures)
              .values({
                projectId: id,
                applicantId: actor.user.id,
                reviewerId: reviewer.id,
                baseVersion: project.version,
                actualDate: body.actualDate,
                actualAmount: amount,
                baselineAmount: currentReceivable(project),
                report,
                differenceReason,
                shortfallReason,
                snapshot: {
                  serviceStart: project.startDate,
                  serviceEnd: project.endDate,
                  shortfalls: ready.shortfalls,
                  ...(allocation ? { allocation } : {}),
                },
                submittedAt: new Date(),
              })
              .$returningId()
            await tx
              .update(projects)
              .set({ status: "CLOSURE_PENDING", version: project.version + 1 })
              .where(eq(projects.id, id))
            return { id: row!.id, status: "CLOSURE_PENDING" }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: input },
    )
}
