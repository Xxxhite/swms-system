import { eq } from "drizzle-orm"
import { t } from "elysia"
import {
  headquartersInstallments,
  headquartersProjects,
  type HeadquartersAllocationRow,
} from "@/db/schema/index"
import { decimalText, decimalUnits } from "@/utils/decimal"
import { AppError } from "@/utils/errors"
import {
  activeInstallments,
  type HeadquartersFinanceQuery,
} from "./headquarters-receivable.service"

export const allocationInput = t.Array(
  t.Object(
    {
      id: t.Integer({ minimum: 1, maximum: 4294967295 }),
      amount: t.String({ minLength: 1, maxLength: 15 }),
    },
    { additionalProperties: false },
  ),
  { minItems: 1, maxItems: 60 },
)

type AmountProject = Pick<
  typeof headquartersProjects.$inferSelect,
  "id" | "contractAmount" | "effectiveReceivable"
>
export function currentReceivable(p: AmountProject) {
  return p.effectiveReceivable ?? p.contractAmount
}
export async function validateAllocation(
  q: HeadquartersFinanceQuery,
  projectId: number,
  amount: string,
  input: HeadquartersAllocationRow[],
) {
  const rows = await activeInstallments(q, projectId)
  const byId = new Map(input.map((row) => [row.id, row.amount]))
  if (
    !rows.length ||
    input.length !== byId.size ||
    rows.length !== byId.size ||
    !rows.every((r) => byId.has(r.id))
  )
    throw AppError.badRequest("请提交本项目全部现行期次的新金额，每个期次仅填一次")
  const after = rows.map((r) => ({
    id: r.id,
    amount: decimalText(decimalUnits(byId.get(r.id)!.trim(), false, 12)),
  }))
  if (
    after.reduce((total, r) => total + decimalUnits(r.amount, false, 12), 0n) !==
    decimalUnits(amount, false, 12)
  )
    throw AppError.badRequest("调整后分期合计须等于有效应收 " + amount)
  return { before: rows.map((r) => ({ id: r.id, amount: r.amount })), after }
}
export async function applyAllocation(
  q: HeadquartersFinanceQuery,
  p: AmountProject,
  amount: string,
  before: HeadquartersAllocationRow[],
  after: HeadquartersAllocationRow[],
) {
  const checked = await validateAllocation(q, p.id, amount, after)
  const original = new Map(before.map((r) => [r.id, r.amount]))
  if (
    before.length !== checked.before.length ||
    original.size !== before.length ||
    checked.before.some((r) => original.get(r.id) !== r.amount)
  )
    throw AppError.conflict("分期基线已变，请退回后重新提交")
  for (const row of checked.after)
    await q
      .update(headquartersInstallments)
      .set({ amount: row.amount })
      .where(eq(headquartersInstallments.id, row.id))
  await q
    .update(headquartersProjects)
    .set({ effectiveReceivable: amount })
    .where(eq(headquartersProjects.id, p.id))
}
