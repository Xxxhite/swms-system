import { t } from "elysia"
import type { Static } from "elysia"

export const headquartersPlanVersion = t.Object(
  { version: t.Integer({ minimum: 1 }) },
  { additionalProperties: false },
)
export const headquartersPlanDraft = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    summary: t.String({ maxLength: 4000 }),
    milestones: t.Array(
      t.Object({
        title: t.String({ minLength: 1, maxLength: 150 }),
        dueDate: t.String({ format: "date" }),
      }),
      { maxItems: 30 },
    ),
  },
  { additionalProperties: false },
)
export type HeadquartersPlanDraft = Static<typeof headquartersPlanDraft>
