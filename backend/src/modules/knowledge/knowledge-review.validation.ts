import { t } from "elysia"
const checkId = t.Integer({ minimum: 1, maximum: 4294967295 })
const reason = t.String({ minLength: 1, maxLength: 500 })
const requestBase = { version: checkId, reason }
export const categoryInput = t.Object(
  {
    ...requestBase,
    kind: t.Union([t.Literal("CATEGORY_RENAME"), t.Literal("CATEGORY_REMOVE")]),
    name: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
    description: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
export const documentInput = t.Object(
  {
    ...requestBase,
    kind: t.Union([t.Literal("DOCUMENT_PUBLISH"), t.Literal("DOCUMENT_REMOVE")]),
    revisionId: t.Optional(checkId),
  },
  { additionalProperties: false },
)
export const decisionInput = t.Object(
  {
    status: t.Union([t.Literal("APPROVED"), t.Literal("RETURNED")]),
    note: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
