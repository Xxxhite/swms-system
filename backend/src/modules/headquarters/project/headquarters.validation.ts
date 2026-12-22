import { t } from "elysia"
import type { Static } from "elysia"

export const headquartersQuery = t.Object({
  workstage: t.Optional(
    t.Union([t.Literal("delivery"), t.Literal("closure"), t.Literal("finance")]),
  ),
  workState: t.Optional(
    t.Union([
      t.Literal("PLAN_PENDING"),
      t.Literal("OUTCOME_DRAFT"),
      t.Literal("OUTCOME_RETURNED"),
      t.Literal("OUTCOME_PENDING"),
      t.Literal("MATERIAL_MISSING"),
      t.Literal("MATERIAL_UNCHECKED"),
      t.Literal("MATERIAL_RETURNED"),
      t.Literal("CLOSURE_PENDING"),
      t.Literal("OVERDUE"),
      t.Literal("UNSETTLED"),
      t.Literal("NO_SCHEDULE"),
    ]),
  ),
  materialOwner: t.Optional(t.String({ maxLength: 50 })),
  projectId: t.Optional(t.Numeric({ minimum: 1, maximum: 4294967295, multipleOf: 1 })),
  page: t.Optional(t.Numeric({ minimum: 1, maximum: 1000000, multipleOf: 1 })),
  pageSize: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })),
  keyword: t.Optional(t.String({ maxLength: 150 })),
  category: t.Optional(t.Union([t.Literal("HEADQUARTERS"), t.Literal("FUND")])),
  owner: t.Optional(t.String({ maxLength: 50 })),
  serviceFieldCode: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
  objectCode: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
  brandCode: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
  regionCode: t.Optional(t.String({ minLength: 1, maxLength: 24 })),
  status: t.Optional(t.String({ minLength: 1, maxLength: 32 })),
  dateFrom: t.Optional(t.String({ format: "date" })),
  dateTo: t.Optional(t.String({ format: "date" })),
})

export type HeadquartersQuery = Static<typeof headquartersQuery>

const nullableText = (maxLength: number) => t.Optional(t.Union([t.String({ maxLength }), t.Null()]))
const nullableDate = t.Optional(t.Union([t.String({ format: "date" }), t.Null()]))
const draftFields = {
  name: t.String({ minLength: 1, maxLength: 150 }),
  category: t.Union([t.Literal("HEADQUARTERS"), t.Literal("FUND")]),
  signingEntity: nullableText(150),
  partnerNameSnapshot: nullableText(150),
  partnerId: t.Optional(t.Union([t.Integer({ minimum: 1, maximum: 4294967295 }), t.Null()])),
  districtCode: nullableText(24),
  startDate: nullableDate,
  endDate: nullableDate,
  purpose: nullableText(4000),
  contractAmount: t.Optional(
    t.Union([t.String({ pattern: "^(0|[1-9][0-9]{0,11})(\\.[0-9]{1,2})?$" }), t.Null()]),
  ),
}

export const headquartersDraft = t.Object(draftFields, { additionalProperties: false })
export const headquartersDraftUpdate = t.Object(
  { ...draftFields, version: t.Integer({ minimum: 1 }) },
  { additionalProperties: false },
)
export const headquartersId = t.Object({
  id: t.Numeric({ minimum: 1, multipleOf: 1, maximum: 4294967295 }),
})
export type HeadquartersDraft = Static<typeof headquartersDraft>
