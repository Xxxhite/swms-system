import { t } from "elysia"
import type { Static } from "elysia"

export const headquartersQuery = t.Object({
  page: t.Optional(t.Numeric({ minimum: 1, maximum: 1000000, multipleOf: 1 })),
  pageSize: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })),
  keyword: t.Optional(t.String({ maxLength: 150 })),
  category: t.Optional(t.Union([t.Literal("HEADQUARTERS"), t.Literal("FUND")])),
  owner: t.Optional(t.String({ maxLength: 50 })),
  regionCode: t.Optional(t.String({ minLength: 1, maxLength: 24 })),
  status: t.Optional(t.String({ minLength: 1, maxLength: 32 })),
  dateFrom: t.Optional(t.String({ format: "date" })),
  dateTo: t.Optional(t.String({ format: "date" })),
})

export type HeadquartersQuery = Static<typeof headquartersQuery>
