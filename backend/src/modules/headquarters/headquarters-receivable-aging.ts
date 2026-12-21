import { decimalText, decimalUnits } from "@/utils/decimal"

const day = 86_400_000
export const utc8BusinessDate = (now = Date.now()) =>
  new Date(now + 8 * 3_600_000).toISOString().slice(0, 10)

export function ageBand(days: number) {
  if (days <= 0) return null
  if (days <= 90) return "1–90"
  if (days <= 180) return "91–180"
  if (days <= 365) return "181–365"
  if (days <= 730) return "366–730"
  return "731+"
}
const dayGap = (after: string, before: string) =>
  (Date.parse(after + "T00:00:00Z") - Date.parse(before + "T00:00:00Z")) / day
export const signedDecimal = (value: bigint) =>
  value < 0n ? "-" + decimalText(-value) : decimalText(value)
export function receivableRatio(paid: bigint, receivable: bigint) {
  return receivable <= 0n ? null : decimalText((paid * 10000n + receivable / 2n) / receivable)
}
export interface InstallmentReceipts {
  paid: bigint
  lastDate: string | null
}
export function installmentAging(
  amount: string,
  dueDate: string | null,
  group: InstallmentReceipts | undefined,
  asOf: string,
) {
  const receivable = decimalUnits(amount, false, 12)
  const paid = group?.paid ?? 0n
  const balance = receivable - paid
  const lastDate = group?.lastDate ?? null
  const settled = receivable > 0n && balance <= 0n
  const late = dueDate && balance > 0n ? Math.max(0, dayGap(asOf, dueDate)) : null
  return {
    paid: decimalText(paid),
    balance: signedDecimal(balance),
    settled,
    lastDate,
    overdueDays: late,
    ageBand: late ? ageBand(late) : null,
    settledDeltaDays: settled && dueDate && lastDate ? dayGap(lastDate, dueDate) : null,
    overdueBalance: decimalText(late ? balance : 0n),
    overpaid: balance < 0n,
  }
}
