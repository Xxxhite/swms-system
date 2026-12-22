import { and, desc, eq, gt, lt, or } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersProjectChanges as changes,
  headquartersProjects as projects,
  headquartersProjectMetrics as metrics,
  headquartersMetricTargets as targets,
  headquartersProjectPlans as plans,
  headquartersOutcomes as outcomes,
  users,
  type HeadquartersChangeValues,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission } from "@/utils/authorization"
import { decimalText, decimalUnits } from "@/utils/decimal"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  eligibleLifecycleReviewer,
  hasStoredPermission,
} from "../shared/headquarters-lifecycle.authorization"
import {
  headquartersChangePermission,
  headquartersChangeReviewPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import {
  allocationInput,
  applyAllocation,
  currentReceivable,
  validateAllocation,
} from "../finance/headquarters-receivable-adjustment"
import { activeInstallments } from "../finance/headquarters-receivable.route"
import {
  headquartersAmountPermission,
  headquartersInstallmentPermission,
  headquartersReceivableViewPermission,
} from "../shared/headquarters-permissions"
import { headquartersId } from "../project/headquarters.validation"

const positiveId = t.Integer({ minimum: 1, maximum: 4294967295 })
const submit = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    reviewerId: positiveId,
    reason: t.String({ minLength: 1, maxLength: 500 }),
    kind: t.Union([t.Literal("PERIOD"), t.Literal("TARGET"), t.Literal("AMOUNT")]),
    amount: t.Optional(t.String({ minLength: 1, maxLength: 15 })),
    allocation: t.Optional(allocationInput),
    metricId: t.Optional(positiveId),
    startDate: t.Optional(t.String({ format: "date" })),
    endDate: t.Optional(t.String({ format: "date" })),
    quantity: t.Optional(t.String({ maxLength: 13 })),
    criterion: t.Optional(t.String({ maxLength: 4000 })),
  },
  { additionalProperties: false },
)
const decide = t.Object(
  {
    decision: t.Union([t.Literal("APPROVED"), t.Literal("RETURNED")]),
    reason: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
const owner = (id: number) => or(eq(projects.directorId, id), eq(projects.managerId, id))

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
async function checkPeriod(tx: Tx, id: number, startDate: string, endDate: string) {
  if (startDate > endDate) throw AppError.badRequest("服务开始日期不能晚于结束日期")
  const [plan] = await tx
    .select({ milestones: plans.milestones })
    .from(plans)
    .where(eq(plans.projectId, id))
  if (plan?.milestones.some((x) => x.dueDate < startDate || x.dueDate > endDate))
    throw AppError.badRequest("拟定周期不能排除已确认计划的里程碑")
  const [outside] = await tx
    .select({ id: outcomes.id })
    .from(outcomes)
    .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
    .where(
      and(
        eq(metrics.projectId, id),
        or(lt(outcomes.serviceDate, startDate), gt(outcomes.serviceDate, endDate)),
      ),
    )
    .limit(1)
  if (outside) throw AppError.badRequest("拟定周期不能排除已有成果登记的服务日期")
}

export function createHeadquartersChangeRoutes() {
  return new Elysia({ prefix: "/headquarters", tags: ["总部项目"] })
    .use(createAuthentication())
    .get(
      "/projects/:id/changes",
      async ({ actor, params: { id } }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersChangePermission)
        const [project] = await db
          .select()
          .from(projects)
          .where(and(eq(projects.id, id), owner(actor.user.id)))
        if (!project) throw AppError.notFound("项目变更不可见")
        const rows = await db
          .select()
          .from(changes)
          .where(eq(changes.projectId, id))
          .orderBy(desc(changes.id))
          .limit(100)
        const canSubmit =
          project.status === "EXECUTING" && !rows.some((r) => r.status === "PENDING")
        const candidates = canSubmit
          ? await db
              .select({ id: users.id, name: users.name })
              .from(users)
              .where(
                eligibleLifecycleReviewer(
                  headquartersChangeReviewPermission,
                  project,
                  actor.user.id,
                ),
              )
              .orderBy(users.name, users.id)
          : []
        const mayAdjust = [
          headquartersAmountPermission,
          headquartersReceivableViewPermission,
          headquartersInstallmentPermission,
        ].every((code) => actor.profile.permissions.includes(code))
        const financialCandidates =
          canSubmit && mayAdjust
            ? await db
                .select({ id: users.id, name: users.name })
                .from(users)
                .where(
                  and(
                    eligibleLifecycleReviewer(
                      headquartersChangeReviewPermission,
                      project,
                      actor.user.id,
                    ),
                    hasStoredPermission(headquartersAmountPermission),
                    hasStoredPermission(headquartersReceivableViewPermission),
                  ),
                )
                .orderBy(users.name, users.id)
            : []
        return ok({
          installments: mayAdjust ? await activeInstallments(db, id) : [],
          effectiveAmount: mayAdjust ? currentReceivable(project) : null,
          financialCandidates,
          rows: rows.filter((row) => mayAdjust || row.after.kind !== "AMOUNT"),
          version: project.version,
          canSubmit,
          candidates,
          startDate: project.startDate,
          endDate: project.endDate,
        })
      },
      { auth: "active", params: headquartersId },
    )
    .post(
      "/projects/:id/changes",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersChangePermission)
        const applicantId = actor.user.id,
          reason = body.reason.trim()
        if (!reason) throw AppError.badRequest("请填写变更原因")
        if (body.kind === "AMOUNT") {
          requirePermission(actor, headquartersAmountPermission)
          requirePermission(actor, headquartersReceivableViewPermission)
          requirePermission(actor, headquartersInstallmentPermission)
        } else if (body.amount !== undefined || body.allocation !== undefined) {
          throw AppError.badRequest("非金额变更不能更改分期金额")
        }
        return ok(
          await db.transaction(async (tx) => {
            const [project] = await tx
              .select()
              .from(projects)
              .where(and(eq(projects.id, id), owner(applicantId)))
              .for("update")
            if (!project) throw AppError.notFound("可申请变更的项目不存在")
            if (project.status !== "EXECUTING" || project.version !== body.version)
              throw AppError.conflict("项目状态或基线已变化，请刷新")
            const [pending] = await tx
              .select({ id: changes.id })
              .from(changes)
              .where(and(eq(changes.projectId, id), eq(changes.status, "PENDING")))
              .limit(1)
            if (pending) throw AppError.conflict("仍有在审变更，请先处理")
            const [reviewer] = await tx
              .select({ id: users.id })
              .from(users)
              .where(
                and(
                  eq(users.id, body.reviewerId),
                  eligibleLifecycleReviewer(
                    headquartersChangeReviewPermission,
                    project,
                    applicantId,
                  ),
                  body.kind === "AMOUNT"
                    ? hasStoredPermission(headquartersAmountPermission)
                    : undefined,
                  body.kind === "AMOUNT"
                    ? hasStoredPermission(headquartersReceivableViewPermission)
                    : undefined,
                ),
              )
            if (!reviewer) throw AppError.badRequest("指定审批人不可用，不允许自审或跨组织审批")
            let before: HeadquartersChangeValues, after: HeadquartersChangeValues
            if (body.kind === "AMOUNT") {
              if (
                !body.amount ||
                !body.allocation ||
                body.metricId !== undefined ||
                body.startDate !== undefined ||
                body.endDate !== undefined ||
                body.quantity !== undefined ||
                body.criterion !== undefined
              )
                throw AppError.badRequest("金额变更只能填写金额及完整分期")
              const prior = currentReceivable(project)
              if (prior === null) throw AppError.conflict("未配置初始应收，不能变更")
              const amount = decimalText(decimalUnits(body.amount.trim(), false, 12))
              if (amount === prior) throw AppError.badRequest("应收金额没有变化")
              const allocation = await validateAllocation(tx, id, amount, body.allocation)
              before = { kind: "AMOUNT", amount: prior, rows: allocation.before }
              after = { kind: "AMOUNT", amount, rows: allocation.after }
            } else if (body.kind === "PERIOD") {
              if (
                !body.startDate ||
                !body.endDate ||
                !project.startDate ||
                !project.endDate ||
                body.metricId !== undefined ||
                body.quantity !== undefined ||
                body.criterion !== undefined
              )
                throw AppError.badRequest("周期变更须且仅能填写起止日期")
              await checkPeriod(tx, id, body.startDate, body.endDate)
              before = { kind: "PERIOD", startDate: project.startDate, endDate: project.endDate }
              after = { kind: "PERIOD", startDate: body.startDate, endDate: body.endDate }
            } else {
              if (!body.metricId || body.startDate !== undefined || body.endDate !== undefined)
                throw AppError.badRequest("请选择本项目原指标")
              const [metric] = await tx
                .select({
                  metricName: metrics.name,
                  targetKind: targets.kind,
                  quantity: targets.quantity,
                  criterion: targets.criterion,
                })
                .from(metrics)
                .innerJoin(targets, eq(metrics.id, targets.metricId))
                .where(and(eq(metrics.projectId, id), eq(metrics.id, body.metricId)))
              if (!metric) throw AppError.notFound("已配置的原指标目标不存在")
              const { targetKind } = metric
              let quantity: string | null = null,
                criterion: string | null = null
              if (targetKind === "QUANTITATIVE") {
                if (!body.quantity || body.criterion !== undefined)
                  throw AppError.badRequest("只填写拟定定量目标")
                quantity = decimalText(decimalUnits(body.quantity.trim(), true))
              } else {
                if (!body.criterion?.trim() || body.quantity !== undefined)
                  throw AppError.badRequest("只填写拟定定性标准")
                criterion = body.criterion.trim()
              }
              before = { kind: "TARGET", metricId: body.metricId, ...metric }
              after = { ...before, quantity, criterion }
            }
            if (JSON.stringify(before) === JSON.stringify(after))
              throw AppError.badRequest("拟定值未发生变化")
            const [row] = await tx
              .insert(changes)
              .values({
                projectId: id,
                applicantId,
                reviewerId: reviewer.id,
                baseVersion: project.version,
                before,
                after,
                reason,
                submittedAt: new Date(),
              })
              .$returningId()
            return { id: row!.id, status: "PENDING" }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: submit },
    )
    .get(
      "/change-reviews",
      async ({ actor }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersChangeReviewPermission)
        const records = await db
          .select({
            change: changes,
            projectName: projects.name,
            project: {
              id: projects.id,
              ownerOrgId: projects.ownerOrgId,
              directorId: projects.directorId,
              managerId: projects.managerId,
            },
          })
          .from(changes)
          .innerJoin(projects, eq(changes.projectId, projects.id))
          .where(
            and(
              eq(changes.reviewerId, actor.user.id),
              eq(changes.status, "PENDING"),
              eq(projects.status, "EXECUTING"),
            ),
          )
          .orderBy(desc(changes.id))
          .limit(100)
        const visible = []
        for (const row of records) {
          const [reviewer] = await db
            .select({ id: users.id })
            .from(users)
            .where(
              and(
                eq(users.id, actor.user.id),
                eligibleLifecycleReviewer(
                  headquartersChangeReviewPermission,
                  row.project,
                  row.change.applicantId,
                ),
              ),
            )
          if (
            reviewer &&
            (row.change.after.kind !== "AMOUNT" ||
              [headquartersAmountPermission, headquartersReceivableViewPermission].every((code) =>
                actor.profile.permissions.includes(code),
              ))
          )
            visible.push({ ...row.change, projectName: row.projectName })
        }
        return ok(visible)
      },
      { auth: "active" },
    )
    .post(
      "/change-reviews/:id/decision",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersChangeReviewPermission)
        const reason = body.reason?.trim() || null
        if (body.decision === "RETURNED" && !reason) throw AppError.badRequest("退回须填写原因")
        return ok(
          await db.transaction(async (tx) => {
            const [route] = await tx
              .select({ projectId: changes.projectId })
              .from(changes)
              .where(and(eq(changes.id, id), eq(changes.reviewerId, actor.user.id)))
            if (!route) throw AppError.notFound("待审批变更不存在")
            const [project] = await tx
              .select()
              .from(projects)
              .where(eq(projects.id, route.projectId))
              .for("update")
            const [row] = await tx.select().from(changes).where(eq(changes.id, id)).for("update")
            if (!project || !row) throw AppError.notFound("待审批变更不存在")
            const [reviewer] = await tx
              .select({ id: users.id })
              .from(users)
              .where(
                and(
                  eq(users.id, actor.user.id),
                  eligibleLifecycleReviewer(
                    headquartersChangeReviewPermission,
                    project,
                    row.applicantId,
                  ),
                ),
              )
            if (!reviewer) throw AppError.notFound("待审批变更不存在")
            if (row.after.kind === "AMOUNT") {
              requirePermission(actor, headquartersAmountPermission)
              requirePermission(actor, headquartersReceivableViewPermission)
              const [financeReviewer] = await tx
                .select({ id: users.id })
                .from(users)
                .where(
                  and(
                    eq(users.id, actor.user.id),
                    hasStoredPermission(headquartersAmountPermission),
                    hasStoredPermission(headquartersReceivableViewPermission),
                  ),
                )
              if (!financeReviewer) throw AppError.forbidden("已丧失财务审批权限")
            }
            if (row.status !== "PENDING" || project.status !== "EXECUTING")
              throw AppError.conflict("申请已处理或项目状态已变化")
            let resultingVersion: number | null = null
            if (body.decision === "APPROVED") {
              if (project.version !== row.baseVersion)
                throw AppError.conflict("基线已变化，请退回并重新申请")
              resultingVersion = project.version + 1
              const change = row.after
              if (change.kind === "AMOUNT") {
                if (
                  row.before.kind !== "AMOUNT" ||
                  currentReceivable(project) !== row.before.amount
                )
                  throw AppError.conflict("应收基线已变化，请退回并重新申请")
                await applyAllocation(tx, project, change.amount, row.before.rows, change.rows)
                await tx
                  .update(projects)
                  .set({ version: resultingVersion })
                  .where(eq(projects.id, project.id))
              } else if (change.kind === "PERIOD") {
                await checkPeriod(tx, project.id, change.startDate, change.endDate)
                await tx
                  .update(projects)
                  .set({
                    startDate: change.startDate,
                    endDate: change.endDate,
                    version: resultingVersion,
                  })
                  .where(eq(projects.id, project.id))
              } else {
                const [metric] = await tx
                  .select({ id: metrics.id })
                  .from(metrics)
                  .innerJoin(targets, eq(metrics.id, targets.metricId))
                  .where(
                    and(
                      eq(metrics.projectId, project.id),
                      eq(metrics.id, change.metricId),
                      eq(targets.kind, change.targetKind),
                    ),
                  )
                  .for("update")
                if (!metric) throw AppError.conflict("原指标已变化，请退回并重新申请")
                await tx
                  .update(targets)
                  .set({ quantity: change.quantity, criterion: change.criterion })
                  .where(eq(targets.metricId, metric.id))
                await tx
                  .update(projects)
                  .set({ version: resultingVersion })
                  .where(eq(projects.id, project.id))
              }
            }
            await tx
              .update(changes)
              .set({
                status: body.decision,
                decidedAt: new Date(),
                reviewReason: reason,
                resultingVersion,
              })
              .where(eq(changes.id, id))
            return { id, status: body.decision, resultingVersion }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: decide },
    )
}
