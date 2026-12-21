import { Elysia, t } from "elysia"
import { and, eq, inArray, isNull, sql } from "drizzle-orm"
import { db } from "@/db"
import { knowledgeCategories as categories, organizations } from "@/db/schema"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  knowledgeCategoryMaintain,
  knowledgeDocumentMaintain,
  knowledgeReview,
  knowledgeView,
} from "./knowledge-permissions"

export function knowledgeOrgIds(actor: Actor) {
  const extra = [knowledgeCategoryMaintain, knowledgeDocumentMaintain, knowledgeReview].some(
    (code) => actor.profile.permissions.includes(code),
  )
    ? actor.profile.managedOrgIds
    : []
  return [...new Set([...(actor.user.orgId ? [actor.user.orgId] : []), ...extra])]
}
const form = t.Object(
  {
    name: t.String({ minLength: 1, maxLength: 100 }),
    description: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
export function createKnowledgeCatalogRoutes() {
  return new Elysia({ prefix: "/knowledge", tags: ["知识管理"] })
    .use(createAuthentication())
    .get(
      "/categories",
      async ({ actor }) => {
        requirePermission(actor, knowledgeView)
        const ids = knowledgeOrgIds(actor)
        if (!ids.length) return ok([])
        return ok(
          await db
            .select({
              id: categories.id,
              name: categories.name,
              description: categories.description,
              ownerOrgId: categories.ownerOrgId,
              orgName: organizations.name,
              version: categories.version,
            })
            .from(categories)
            .innerJoin(organizations, eq(organizations.id, categories.ownerOrgId))
            .where(
              and(
                inArray(categories.ownerOrgId, ids),
                eq(organizations.status, "ACTIVE"),
                sql`${organizations.code}<>'unassigned'`,
                isNull(categories.archivedAt),
              ),
            )
            .orderBy(organizations.name, categories.name, categories.id),
        )
      },
      { auth: "active" },
    )
    .post(
      "/categories",
      async ({ actor, body }) => {
        requirePermission(actor, knowledgeView)
        requirePermission(actor, knowledgeCategoryMaintain)
        const name = body.name.trim(),
          org = actor.user.orgId
        if (!name) throw AppError.badRequest("分类名称不能为空")
        if (!org) throw AppError.forbidden("请先配置有效任职组织")
        return ok(
          await db.transaction(async (tx) => {
            const [actual] = await tx
              .select({ id: organizations.id })
              .from(organizations)
              .where(
                and(
                  eq(organizations.id, org),
                  eq(organizations.status, "ACTIVE"),
                  sql`${organizations.code}<>'unassigned'`,
                ),
              )
              .for("update")
            if (!actual) throw AppError.forbidden("请先配置有效任职组织")
            const [duplicate] = await tx
              .select({ id: categories.id })
              .from(categories)
              .where(and(eq(categories.ownerOrgId, org), eq(categories.name, name)))
              .limit(1)
            if (duplicate) throw AppError.conflict("本组织已有同名分类或其历史记录")
            const [created] = await tx
              .insert(categories)
              .values({
                ownerOrgId: org,
                name,
                description: body.description?.trim() ?? "",
                createdBy: actor.user.id,
              })
              .$returningId()
            return created
          }),
        )
      },
      { auth: "active", body: form },
    )
}
