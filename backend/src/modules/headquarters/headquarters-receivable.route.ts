import { and, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db"
import {
  headquartersInstallments as installments,
  headquartersProjects as projects,
  headquartersProjectChanges as changes,
  userManagedOrgs,
} from "@/db/schema"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission, type Actor } from "@/utils/authorization"
import { decimalText, decimalUnits } from "@/utils/decimal"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import { headquartersId } from "./headquarters.validation"
import {
  headquartersViewPermission,
  headquartersAmountPermission,
  headquartersReceivableViewPermission,
  headquartersInstallmentPermission,
} from "./headquarters-permissions"

import {
  correctionInput,
  decideReceipt,
  hasReceipts,
  listAssignedReceiptReviews,
  listReceipts,
  receiptInput,
  receiptReviewers,
  recordReceipt,
  reviewReceiptInput,
} from "./headquarters-receipts.service"
import { headquartersReceiptPermission } from "./headquarters-permissions"

export type HeadquartersFinanceQuery =
  typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]
export async function financeProject(
  q: HeadquartersFinanceQuery,
  id: number,
  actor: Actor,
  lock = false,
) {
  requirePermission(actor, headquartersViewPermission)
  requirePermission(actor, headquartersAmountPermission)
  requirePermission(actor, headquartersReceivableViewPermission)
  const query = q
    .select({
      id: projects.id,
      status: projects.status,
      version: projects.version,
      contractAmount: projects.contractAmount,
      effectiveReceivable: projects.effectiveReceivable,
      managerId: projects.managerId,
      directorId: projects.directorId,
      ownerOrgId: projects.ownerOrgId,
    })
    .from(projects)
    .where(eq(projects.id, id))
  const [p] = lock ? await query.for("update") : await query
  if (!p) throw AppError.notFound("项目分期不可见")
  if (actor.user.id !== p.managerId && actor.user.id !== p.directorId) {
    const [bound] = await q
      .select({ id: userManagedOrgs.orgId })
      .from(userManagedOrgs)
      .where(
        and(eq(userManagedOrgs.userId, actor.user.id), eq(userManagedOrgs.orgId, p.ownerOrgId)),
      )
    if (!bound) throw AppError.notFound("项目分期不可见")
  }
  return p
}
export const installmentInput = t.Object(
  {
    id: t.Nullable(t.Integer({ minimum: 1, maximum: 4294967295 })),
    name: t.String({ minLength: 1, maxLength: 150 }),
    amount: t.String({ minLength: 1, maxLength: 15 }),
    dueDate: t.Nullable(t.String({ format: "date" })),
    condition: t.Optional(t.String({ maxLength: 500 })),
    isTail: t.Boolean(),
  },
  { additionalProperties: false },
)
const input = t.Object(
  { version: t.Integer({ minimum: 1 }), rows: t.Array(installmentInput, { maxItems: 60 }) },
  { additionalProperties: false },
)
export async function activeInstallments(q: HeadquartersFinanceQuery, id: number) {
  return q
    .select({
      id: installments.id,
      name: installments.name,
      amount: installments.amount,
      dueDate: installments.dueDate,
      condition: installments.condition,
      isTail: installments.isTail,
    })
    .from(installments)
    .where(and(eq(installments.projectId, id), eq(installments.active, true)))
    .orderBy(installments.position, installments.id)
}
export function createHeadquartersReceivableRoutes() {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication())
    .get("/receipt-reviews", async ({ actor }) => ok(await listAssignedReceiptReviews(actor)), {
      auth: "active",
    })
    .post(
      "/receipt-reviews/decision",
      async ({ actor, body }) => ok(await decideReceipt(actor, body)),
      { auth: "active", body: reviewReceiptInput },
    )
    .get(
      "/:id/receipts",
      async ({ actor, params: { id } }) => {
        await financeProject(db, id, actor)
        return ok(await listReceipts(db, id))
      },
      { auth: "active", params: headquartersId },
    )
    .get(
      "/:id/receipt-reviewers",
      async ({ actor, params: { id } }) =>
        ok(await receiptReviewers(await financeProject(db, id, actor), actor)),
      { auth: "active", params: headquartersId },
    )
    .post(
      "/:id/receipts",
      async ({ actor, params: { id }, body }) =>
        ok(
          await db.transaction(async (tx) =>
            recordReceipt(tx, await financeProject(tx, id, actor, true), actor, body),
          ),
        ),
      { auth: "active", params: headquartersId, body: receiptInput },
    )
    .post(
      "/:id/receipts/correction",
      async ({ actor, params: { id }, body }) =>
        ok(
          await db.transaction(async (tx) =>
            recordReceipt(tx, await financeProject(tx, id, actor, true), actor, body),
          ),
        ),
      { auth: "active", params: headquartersId, body: correctionInput },
    )
    .get(
      "/:id/installments",
      async ({ actor, params: { id } }) => {
        const p = await financeProject(db, id, actor)
        const rows = await activeInstallments(db, id)
        const total = rows.reduce((a, r) => a + decimalUnits(r.amount, false, 12), 0n)
        const recorded = await listReceipts(db, id)
        const paid = recorded
          .filter((r) => r.status === "EFFECTIVE")
          .reduce((a, r) => a + decimalUnits(r.amount, false, 12), 0n)
        const balance = total - paid
        return ok({
          paid: decimalText(paid),
          balance: balance < 0n ? "-" + decimalText(-balance) : decimalText(balance),
          overpaid: balance < 0n,
          canReceive:
            actor.profile.permissions.includes(headquartersReceiptPermission) &&
            [
              "PREPARING",
              "EXECUTING",
              "CLOSURE_PENDING",
              "ARCHIVED",
              "TERMINATION_PENDING",
              "TERMINATED",
            ].includes(p.status ?? ""),
          version: p.version,
          status: p.status,
          receivable: p.effectiveReceivable ?? p.contractAmount,
          initialReceivable: p.contractAmount,
          total: decimalText(total),
          canEdit:
            actor.profile.permissions.includes(headquartersInstallmentPermission) &&
            p.effectiveReceivable === null &&
            recorded.length === 0 &&
            p.contractAmount !== null &&
            ["PREPARING", "EXECUTING"].includes(p.status ?? ""),
          rows: rows.map((r) => ({ ...r, schedule: r.dueDate ? "DATED" : "CONDITIONAL" })),
        })
      },
      { auth: "active", params: headquartersId },
    )
    .put(
      "/:id/installments",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, headquartersInstallmentPermission)
        const rows = body.rows.map((row, position) => ({
          id: row.id,
          name: row.name.trim(),
          amount: decimalText(decimalUnits(row.amount.trim(), true, 12)),
          dueDate: row.dueDate,
          condition: row.condition?.trim() || null,
          isTail: row.isTail,
          position: position + 1,
        }))
        if (rows.some((r) => !r.name || (!r.dueDate && !r.condition)))
          throw AppError.badRequest("分期须有名称，并填写约定日期或无日期条件")
        if (
          new Set(rows.map((r) => r.name.toLowerCase())).size !== rows.length ||
          rows.filter((r) => r.isTail).length > 1
        )
          throw AppError.badRequest("期次名称不得重复，尾款最多一项")
        const ids = rows.flatMap((r) => (r.id === null ? [] : [r.id]))
        if (new Set(ids).size !== ids.length) throw AppError.badRequest("不能重复提交同一期次")
        return ok(
          await db.transaction(async (tx) => {
            const p = await financeProject(tx, id, actor, true)
            if (p.version !== body.version || !["PREPARING", "EXECUTING"].includes(p.status ?? ""))
              throw AppError.conflict("项目版本或阶段已变化，当前不可维护分期")
            if (p.effectiveReceivable !== null)
              throw AppError.conflict("应收已通过审批调整，不能直接覆写分期")
            if (await hasReceipts(tx, id)) throw AppError.conflict("已有实际到账，不能直接改写分期")
            if (p.contractAmount === null)
              throw AppError.badRequest("合同应收未配置，不能建立初始分期")
            const [pending] = await tx
              .select({ id: changes.id })
              .from(changes)
              .where(and(eq(changes.projectId, id), eq(changes.status, "PENDING")))
              .limit(1)
            if (pending) throw AppError.conflict("项目变更待审批，请处理后维护分期")
            const total = rows.reduce((a, r) => a + decimalUnits(r.amount, false, 12), 0n)
            if (total !== decimalUnits(p.contractAmount, false, 12))
              throw AppError.badRequest("分期金额合计须等于合同应收 " + p.contractAmount)
            const current = await activeInstallments(tx, id)
            if (ids.some((i) => !current.some((r) => r.id === i)))
              throw AppError.notFound("分期不属于当前项目或已停用")
            for (const row of current)
              if (!ids.includes(row.id))
                await tx
                  .update(installments)
                  .set({ active: false })
                  .where(eq(installments.id, row.id))
            for (const row of rows) {
              const { id: rowId, ...values } = row
              if (rowId === null) await tx.insert(installments).values({ projectId: id, ...values })
              else await tx.update(installments).set(values).where(eq(installments.id, rowId))
            }
            const version = p.version + 1
            await tx.update(projects).set({ version }).where(eq(projects.id, id))
            return { version, total: decimalText(total) }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: input },
    )
}
