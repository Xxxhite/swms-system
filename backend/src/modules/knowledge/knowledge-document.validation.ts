import { t } from "elysia"
import { env } from "@/utils/env"

export const knowledgeId = t.Object({
  id: t.Numeric({ minimum: 1, maximum: 4294967295, multipleOf: 1 }),
})

export const form = t.Object(
  {
    title: t.String({ minLength: 1, maxLength: 150 }),
    summary: t.Optional(t.String({ maxLength: 500 })),
    body: t.Optional(t.String({ maxLength: 12000 })),
    keywords: t.Optional(t.String({ maxLength: 500 })),
    serviceField: t.Optional(t.String({ maxLength: 100 })),
    audience: t.Optional(t.String({ maxLength: 100 })),
    sourceNote: t.Optional(t.String({ maxLength: 500 })),
    categoryIds: t.String({ pattern: "^[0-9]{1,10}(,[0-9]{1,10}){0,9}$" }),
    file: t.Optional(t.File({ maxSize: env.uploadMaxBytes })),
  },
  { additionalProperties: false },
)

export type Input = typeof form.static
