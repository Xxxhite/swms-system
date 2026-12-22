import { and, desc, eq, gte, inArray, lte, max, sum } from "drizzle-orm"
import { t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersProjects as projects,
  headquartersClosures as closures,
  headquartersInstallments as installments,
  headquartersReceipts as receipts,
} from "@/db/schema/index"
import { requirePermission, type Actor } from "@/utils/authorization"
import { decimalText, decimalUnits } from "@/utils/decimal"
import { AppError } from "@/utils/errors"
import {
  headquartersReceivableViewPermission,
  headquartersAmountPermission,
} from "../shared/headquarters-permissions"
import { headquartersReportQuery, reportPopulation } from "./headquarters-analysis.service"
import { currentReceivable } from "../finance/headquarters-receivable-adjustment"
import {
  installmentAging,
  receivableRatio,
  signedDecimal,
  utc8BusinessDate,
} from "../finance/headquarters-receivable-aging"

export const headquartersRiskQuery = t.Object({
  ...headquartersReportQuery.properties,
  receivedFrom: t.Optional(t.String({ format: "date" })),
  receivedTo: t.Optional(t.String({ format: "date" })),
})
type Filters = typeof headquartersRiskQuery.static
type Query = Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function headquartersRisk(tx: Query, actor: Actor, filters: Filters) {
  requirePermission(actor, headquartersAmountPermission)
  requirePermission(actor, headquartersReceivableViewPermission)
  const { rows: p } = await reportPopulation(tx, actor, filters)
  if (filters.receivedFrom && filters.receivedTo && filters.receivedFrom > filters.receivedTo)
    throw AppError.badRequest("到账起始日期不能晚于结束日期")
  const asOf = utc8BusinessDate()
  if (!p.length) return { asOf, rows: [] }
  const ids = p.map((r) => r.id)
  const detail = await tx
    .select({
      id: projects.id,
      contractAmount: projects.contractAmount,
      effectiveReceivable: projects.effectiveReceivable,
    })
    .from(projects)
    .where(inArray(projects.id, ids))
  const latest = await tx
    .select({
      id: closures.id,
      projectId: closures.projectId,
      amount: closures.actualAmount,
      reason: closures.differenceReason,
    })
    .from(closures)
    .where(and(inArray(closures.projectId, ids), eq(closures.status, "APPROVED")))
    .orderBy(desc(closures.id))
  const approved = new Map<number, (typeof latest)[number]>()
  for (const r of latest) if (!approved.has(r.projectId)) approved.set(r.projectId, r)
  const plan = await tx
    .select()
    .from(installments)
    .where(and(inArray(installments.projectId, ids), eq(installments.active, true)))
    .orderBy(installments.projectId, installments.position)
  const effective = await tx
    .select({
      id: receipts.installmentId,
      amount: sum(receipts.amount),
      latest: max(receipts.receivedDate),
    })
    .from(receipts)
    .innerJoin(installments, eq(installments.id, receipts.installmentId))
    .where(and(inArray(installments.projectId, ids), eq(receipts.status, "EFFECTIVE")))
    .groupBy(receipts.installmentId)
  const window =
    filters.receivedFrom || filters.receivedTo
      ? await tx
          .select({ projectId: installments.projectId, amount: sum(receipts.amount) })
          .from(receipts)
          .innerJoin(installments, eq(installments.id, receipts.installmentId))
          .where(
            and(
              inArray(installments.projectId, ids),
              eq(receipts.status, "EFFECTIVE"),
              filters.receivedFrom ? gte(receipts.receivedDate, filters.receivedFrom) : undefined,
              filters.receivedTo ? lte(receipts.receivedDate, filters.receivedTo) : undefined,
            ),
          )
          .groupBy(installments.projectId)
      : null
  const sums = new Map(
    effective.map((r) => [
      r.id,
      { paid: decimalUnits(r.amount ?? "0", false, 65), lastDate: r.latest },
    ]),
  )
  const windows = new Map(window?.map((r) => [r.projectId, r.amount]))
  const byProject = new Map<number, typeof plan>()
  for (const i of plan) {
    const list = byProject.get(i.projectId) ?? []
    list.push(i)
    byProject.set(i.projectId, list)
  }
  const finance = new Map(detail.map((row) => [row.id, row]))
  return {
    asOf,
    rows: p.map((r) => {
      const f = finance.get(r.id)!
      const receivable = currentReceivable(f)
      const value = receivable === null ? null : decimalUnits(receivable, false, 12)
      const rows = (byProject.get(r.id) ?? []).map((i) => ({
        id: i.id,
        name: i.name,
        dueDate: i.dueDate,
        isTail: i.isTail,
        amount: i.amount,
        ...installmentAging(i.amount, i.dueDate, sums.get(i.id), asOf),
      }))
      const paid = rows.reduce((a, i) => a + decimalUnits(i.paid, false, 65), 0n)
      const overdue = rows.reduce((a, i) => a + decimalUnits(i.overdueBalance, false, 65), 0n)
      const settlement = approved.get(r.id)
      return {
        id: r.id,
        name: r.name,
        code: r.code,
        status: r.status,
        contract: f.contractAmount,
        receivable,
        settlement: settlement?.amount ?? null,
        differenceReason: settlement?.reason ?? null,
        paid: decimalText(paid),
        receivedInPeriod: window ? (windows.get(r.id) ?? "0.00") : null,
        balance: value === null ? null : signedDecimal(value - paid),
        overdue: decimalText(overdue),
        pendingDates: rows.filter(
          (i) => !i.dueDate && !i.settled && decimalUnits(i.amount, false, 12) > 0n,
        ).length,
        overpaid: value !== null && paid > value,
        rate: value === null ? null : receivableRatio(paid, value),
        installments: rows,
      }
    }),
  }
}
