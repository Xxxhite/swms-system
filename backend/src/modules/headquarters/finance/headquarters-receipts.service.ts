import { and, desc, eq, inArray, ne } from "drizzle-orm"
import { t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersInstallments as installments,
  headquartersProjects as projects,
  headquartersReceipts as receipts,
  users,
} from "@/db/schema/index"
import { requirePermission, type Actor } from "@/utils/authorization"
import { decimalText, decimalUnits } from "@/utils/decimal"
import { AppError } from "@/utils/errors"
import {
  eligibleLifecycleReviewer,
  hasStoredPermission,
} from "../shared/headquarters-lifecycle.authorization"
import {
  headquartersAmountPermission,
  headquartersReceiptPermission,
  headquartersReceiptReviewPermission,
  headquartersReceivableViewPermission,
} from "../shared/headquarters-permissions"
import type { HeadquartersFinanceQuery } from "./headquarters-receivable.service"

type Tx = HeadquartersFinanceQuery
const positiveId = t.Integer({ minimum: 1, maximum: 4294967295 })
const originalFields = {
  installmentId: positiveId,
  amount: t.String({ minLength: 1, maxLength: 15 }),
  receivedDate: t.String({ format: "date" }),
  requestKey: t.String({ pattern: "^[a-z0-9-]{16,64}$" }),
}
export const receiptInput = t.Object(originalFields, { additionalProperties: false })
export const correctionInput = t.Object(
  {
    ...originalFields,
    originalId: positiveId,
    reviewerId: positiveId,
    reason: t.String({ minLength: 1, maxLength: 500 }),
  },
  { additionalProperties: false },
)
export const reviewReceiptInput = t.Object(
  {
    receiptId: positiveId,
    decision: t.Union([t.Literal("APPROVE"), t.Literal("RETURN")]),
    comment: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
type ReceiptInput = typeof receiptInput.static
type CorrectionInput = typeof correctionInput.static
type ReviewInput = typeof reviewReceiptInput.static
type Project = Pick<
  typeof projects.$inferSelect,
  "id" | "ownerOrgId" | "directorId" | "managerId" | "status"
>
const recordable = [
  "PREPARING",
  "EXECUTING",
  "CLOSURE_PENDING",
  "ARCHIVED",
  "TERMINATION_PENDING",
  "TERMINATED",
]
const reviewer = (p: Project, applicant: number) =>
  and(
    eligibleLifecycleReviewer(headquartersReceiptReviewPermission, p, applicant),
    hasStoredPermission(headquartersAmountPermission),
    hasStoredPermission(headquartersReceivableViewPermission),
  )
export async function receiptReviewers(p: Project, actor: Actor, originalId?: number) {
  requirePermission(actor, headquartersReceiptPermission)
  let originalRecorder: number | undefined
  if (originalId !== undefined) {
    const [original] = await db
      .select({ recordedBy: receipts.recordedBy })
      .from(receipts)
      .innerJoin(installments, eq(installments.id, receipts.installmentId))
      .where(
        and(
          eq(receipts.id, originalId),
          eq(installments.projectId, p.id),
          eq(receipts.status, "EFFECTIVE"),
        ),
      )
    if (!original) throw AppError.notFound("原到账记录不再有效或不可见")
    originalRecorder = original.recordedBy
  }
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      and(
        reviewer(p, actor.user.id),
        originalRecorder === undefined ? undefined : ne(users.id, originalRecorder),
      ),
    )
    .orderBy(users.name, users.id)
}
export async function hasReceipts(q: Tx, projectId: number) {
  const [row] = await q
    .select({ id: receipts.id })
    .from(receipts)
    .innerJoin(installments, eq(installments.id, receipts.installmentId))
    .where(eq(installments.projectId, projectId))
    .limit(1)
  return Boolean(row)
}
export async function listReceipts(q: Tx, projectId: number) {
  return (
    await q
      .select({ row: receipts, operator: users.name })
      .from(receipts)
      .innerJoin(installments, eq(installments.id, receipts.installmentId))
      .innerJoin(users, eq(users.id, receipts.recordedBy))
      .where(eq(installments.projectId, projectId))
      .orderBy(desc(receipts.id))
  ).map(({ row: { requestKey: _, ...row }, operator }) => ({ ...row, operator }))
}
export async function listAssignedReceiptReviews(actor: Actor) {
  requirePermission(actor, headquartersReceiptReviewPermission)
  const selected = await db
    .select({
      row: receipts,
      installmentName: installments.name,
      project: projects,
      operator: users.name,
    })
    .from(receipts)
    .innerJoin(installments, eq(installments.id, receipts.installmentId))
    .innerJoin(projects, eq(projects.id, installments.projectId))
    .innerJoin(users, eq(users.id, receipts.recordedBy))
    .where(and(eq(receipts.reviewerId, actor.user.id), eq(receipts.status, "PENDING")))
    .orderBy(desc(receipts.id))
  const visible = []
  for (const { row, installmentName, operator, project } of selected) {
    const [eligible] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, actor.user.id), reviewer(project, row.recordedBy)))
    if (!eligible) continue
    const [previous] = await db
      .select({
        amount: receipts.amount,
        receivedDate: receipts.receivedDate,
        recordedBy: receipts.recordedBy,
      })
      .from(receipts)
      .where(eq(receipts.id, row.replacesId!))
    if (!previous || previous.recordedBy === actor.user.id) continue
    visible.push({
      id: row.id,
      amount: row.amount,
      receivedDate: row.receivedDate,
      reason: row.reason,
      projectId: project.id,
      projectName: project.name,
      installmentName,
      operator,
      previous: { amount: previous.amount, receivedDate: previous.receivedDate },
    })
  }
  return visible
}
export async function recordReceipt(
  q: Tx,
  p: Project,
  actor: Actor,
  input: ReceiptInput | CorrectionInput,
) {
  requirePermission(actor, headquartersReceiptPermission)
  if (!recordable.includes(p.status ?? "")) throw AppError.conflict("当前项目阶段不可登记到账")
  const [installment] = await q
    .select({ id: installments.id })
    .from(installments)
    .where(
      and(
        eq(installments.id, input.installmentId),
        eq(installments.projectId, p.id),
        eq(installments.active, true),
      ),
    )
  if (!installment) throw AppError.notFound("分期不存在或不可见")
  const amount = decimalText(decimalUnits(input.amount.trim(), true, 12))
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
  if (input.receivedDate > today) throw AppError.badRequest("实际到账日期不能晚于今天")
  const draft = "originalId" in input ? input : null
  const originalId = draft?.originalId ?? null
  const reason = draft?.reason.trim() ?? null
  const reviewerId = draft?.reviewerId ?? null
  const [prior] = await q
    .select()
    .from(receipts)
    .where(and(eq(receipts.recordedBy, actor.user.id), eq(receipts.requestKey, input.requestKey)))
  if (prior) {
    if (
      prior.installmentId !== installment.id ||
      prior.amount !== amount ||
      prior.receivedDate !== input.receivedDate ||
      prior.replacesId !== originalId ||
      prior.reason !== reason ||
      prior.reviewerId !== reviewerId
    )
      throw AppError.conflict("重复请求的到账内容不同")
    return { id: prior.id, status: prior.status }
  }
  if (draft) {
    if (!reason) throw AppError.badRequest("须填写更正原因")
    const [original] = await q
      .select()
      .from(receipts)
      .where(
        and(
          eq(receipts.id, draft.originalId),
          eq(receipts.installmentId, installment.id),
          eq(receipts.status, "EFFECTIVE"),
        ),
      )
    if (!original) throw AppError.conflict("原到账记录不再有效或不属于此期")
    if (original.amount === amount && original.receivedDate === input.receivedDate)
      throw AppError.badRequest("更正须变更实际日期或金额")
    const [pending] = await q
      .select({ id: receipts.id })
      .from(receipts)
      .where(
        and(
          eq(receipts.replacesId, original.id),
          inArray(receipts.status, ["PENDING", "EFFECTIVE"]),
        ),
      )
    if (pending) throw AppError.conflict("该到账记录已提交更正")
    const [eligible] = await q
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, draft.reviewerId), reviewer(p, actor.user.id)))
    if (!eligible || draft.reviewerId === original.recordedBy)
      throw AppError.forbidden("更正审批人无权或不是独立人员")
  }
  const status = draft ? "PENDING" : "EFFECTIVE"
  const [created] = await q
    .insert(receipts)
    .values({
      installmentId: installment.id,
      amount,
      receivedDate: input.receivedDate,
      recordedBy: actor.user.id,
      requestKey: input.requestKey,
      status,
      replacesId: originalId,
      reason,
      reviewerId,
    })
    .$returningId()
  return { id: created.id, status }
}
export async function decideReceipt(actor: Actor, input: ReviewInput) {
  requirePermission(actor, headquartersReceiptReviewPermission)
  const comment = input.comment?.trim() || null
  if (input.decision === "RETURN" && !comment) throw AppError.badRequest("退回须填写意见")
  return db.transaction(async (q) => {
    const [link] = await q
      .select({ projectId: installments.projectId })
      .from(receipts)
      .innerJoin(installments, eq(installments.id, receipts.installmentId))
      .where(and(eq(receipts.id, input.receiptId), eq(receipts.reviewerId, actor.user.id)))
    if (!link) throw AppError.notFound("更正审批不存在或不可见")
    const [p] = await q.select().from(projects).where(eq(projects.id, link.projectId)).for("update")
    const [row] = await q
      .select()
      .from(receipts)
      .where(eq(receipts.id, input.receiptId))
      .for("update")
    const [eligible] = await q
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, actor.user.id), reviewer(p, row.recordedBy)))
    if (!eligible) throw AppError.forbidden("当前审批权限已变化")
    if (row.status !== "PENDING" || row.replacesId === null) throw AppError.conflict("更正已经处理")
    const [previous] = await q
      .select()
      .from(receipts)
      .where(and(eq(receipts.id, row.replacesId), eq(receipts.installmentId, row.installmentId)))
      .for("update")
    if (!previous || previous.status !== "EFFECTIVE")
      throw AppError.conflict("更正所依据的到账记录已变化")
    if (previous.recordedBy === actor.user.id) throw AppError.forbidden("不得审核本人登记的原到账")
    const status = input.decision === "APPROVE" ? "EFFECTIVE" : "RETURNED"
    if (status === "EFFECTIVE")
      await q.update(receipts).set({ status: "SUPERSEDED" }).where(eq(receipts.id, previous.id))
    await q
      .update(receipts)
      .set({ status, reviewedAt: new Date(), reviewComment: comment })
      .where(eq(receipts.id, row.id))
    return { id: row.id, status }
  })
}
