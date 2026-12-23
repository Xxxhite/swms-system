import { t } from "elysia"
import { allocationInput } from "../finance/headquarters-receivable-adjustment"
const positiveId = t.Integer({ minimum: 1, maximum: 4294967295 })
export const submit = t.Object(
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
export const decide = t.Object(
  {
    decision: t.Union([t.Literal("APPROVED"), t.Literal("RETURNED")]),
    reason: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
