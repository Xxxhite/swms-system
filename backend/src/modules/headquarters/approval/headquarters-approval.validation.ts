import { t } from "elysia"

export const initiationSubmission = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    approverId: t.Integer({ minimum: 1, maximum: 4294967295 }),
  },
  { additionalProperties: false },
)

export const initiationDecision = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    comment: t.Optional(t.String({ maxLength: 1000 })),
  },
  { additionalProperties: false },
)

export const initiationInbox = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, maximum: 1000000, multipleOf: 1 })),
  status: t.Optional(t.Union([t.Literal("PENDING"), t.Literal("APPROVED"), t.Literal("REJECTED")])),
})
