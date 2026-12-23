import { and, desc, eq, exists, inArray, isNull, or, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { resolve } from "node:path"
import { db } from "@/db"
import {
  knowledgeCategories as categories,
  knowledgeDocuments as documents,
  knowledgeVersions as versions,
  knowledgeVersionCategories as memberships,
  knowledgeDownloadEvents as events,
  knowledgeReviewRequests as requests,
  organizations,
} from "@/db/schema"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import { env } from "@/utils/env"
import { knowledgeOrgIds } from "./knowledge.authorization"
import { knowledgeId } from "./knowledge-document.validation"
import { maintenance, ownKnowledgeDocument } from "./knowledge-document.service"
import { knowledgeDownload, knowledgeView, knowledgeReview } from "./knowledge-permissions"
import { resolveKnowledgeSupervisor } from "./knowledge-review.service"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
function access(actor: Actor) {
  requirePermission(actor, knowledgeView)
  requirePermission(actor, knowledgeDownload)
  return knowledgeOrgIds(actor)
}
function visible(orgIds: number[]) {
  return and(
    orgIds.length ? inArray(documents.ownerOrgId, orgIds) : sql`false`,
    eq(organizations.status, "ACTIVE"),
    isNull(documents.archivedAt),
    eq(versions.id, documents.publishedVersionId),
    eq(versions.status, "APPROVED"),
    exists(
      db
        .select({ id: categories.id })
        .from(memberships)
        .innerJoin(categories, eq(categories.id, memberships.categoryId))
        .where(
          and(
            eq(memberships.versionId, versions.id),
            eq(categories.ownerOrgId, documents.ownerOrgId),
            isNull(categories.archivedAt),
          ),
        ),
    ),
  )
}
const baseFields = {
  id: documents.id,
  ownerOrgId: documents.ownerOrgId,
  versionId: versions.id,
  revision: versions.revision,
  title: versions.title,
  summary: versions.summary,
  keywords: versions.keywords,
  serviceField: versions.serviceField,
  audience: versions.audience,
  fileName: versions.fileName,
}
const searchQuery = t.Object({
  q: t.Optional(t.String({ maxLength: 150 })),
  categoryId: t.Optional(t.Numeric({ minimum: 1, maximum: 4294967295 })),
  page: t.Optional(t.Numeric({ minimum: 1, maximum: 10000 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
})
function textSearch(query: string) {
  if (!query) return undefined
  const term = "%" + query.replaceAll("!", "!!").replaceAll("%", "!%").replaceAll("_", "!_") + "%"
  return or(
    ...[
      versions.title,
      versions.summary,
      versions.body,
      versions.keywords,
      versions.serviceField,
      versions.audience,
    ].map((column) => sql`${column} like ${term} escape '!'`),
  )
}
async function download(
  tx: Tx,
  row: {
    documentId: number
    versionId: number
    storageKey: string | null
    fileName: string | null
    fileType: string | null
  },
  userId: number,
  requestId: number | null,
) {
  if (
    !row.fileName ||
    !row.storageKey ||
    !row.fileType ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.storageKey)
  )
    throw AppError.notFound("附件不可见或不存在")
  const file = Bun.file(resolve(env.knowledgeUploadDir, row.storageKey))
  if (!(await file.exists())) throw AppError.notFound("附件不存在")
  // Read before recording so missing/unreadable local content does not generate a delivery event.
  const bytes = await file.arrayBuffer()
  await tx
    .insert(events)
    .values({ documentId: row.documentId, versionId: row.versionId, actorId: userId, requestId })
  return new Response(bytes, {
    headers: {
      "content-type": row.fileType,
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  })
}
const fileFields = {
  documentId: documents.id,
  versionId: versions.id,
  storageKey: versions.storageKey,
  fileName: versions.fileName,
  fileType: versions.fileType,
}
export function createKnowledgeReadRoutes() {
  return new Elysia({ prefix: "/knowledge", tags: ["知识查询"] })
    .use(createAuthentication())
    .get(
      "/documents",
      async ({ actor, query }) => {
        const scoped = access(actor)
        const suffix =
          query.categoryId === undefined
            ? undefined
            : exists(
                db
                  .select({ id: categories.id })
                  .from(memberships)
                  .innerJoin(categories, eq(categories.id, memberships.categoryId))
                  .where(
                    and(
                      eq(memberships.versionId, versions.id),
                      eq(categories.id, query.categoryId),
                      eq(categories.ownerOrgId, documents.ownerOrgId),
                      isNull(categories.archivedAt),
                    ),
                  ),
              )
        const limit = Math.floor(query.limit ?? 20),
          page = Math.floor(query.page ?? 1)
        const matches = and(visible(scoped), suffix, textSearch(query.q?.trim() || ""))
        return ok(
          await db.transaction(
            async (tx) => {
              const [total] = await tx
                .select({ count: sql<number>`count(*)`.mapWith(Number) })
                .from(documents)
                .innerJoin(organizations, eq(organizations.id, documents.ownerOrgId))
                .innerJoin(versions, eq(versions.documentId, documents.id))
                .where(matches)
              const items = await tx
                .select(baseFields)
                .from(documents)
                .innerJoin(organizations, eq(organizations.id, documents.ownerOrgId))
                .innerJoin(versions, eq(versions.documentId, documents.id))
                .where(matches)
                .orderBy(desc(documents.id))
                .limit(limit)
                .offset((page - 1) * limit)
              return { items, total: total?.count ?? 0, page, limit }
            },
            { isolationLevel: "repeatable read", accessMode: "read only" },
          ),
        )
      },
      { auth: "active", query: searchQuery },
    )
    .get(
      "/documents/:id",
      async ({ actor, params: { id } }) => {
        const scoped = access(actor)
        return ok(
          await db.transaction(
            async (tx) => {
              const [record] = await tx
                .select({ ...baseFields, body: versions.body, sourceNote: versions.sourceNote })
                .from(documents)
                .innerJoin(organizations, eq(organizations.id, documents.ownerOrgId))
                .innerJoin(versions, eq(versions.documentId, documents.id))
                .where(and(eq(documents.id, id), visible(scoped)))
              if (!record) throw AppError.notFound("资料不可见")
              const labels = await tx
                .select({ id: categories.id, name: categories.name })
                .from(memberships)
                .innerJoin(categories, eq(categories.id, memberships.categoryId))
                .where(
                  and(
                    eq(memberships.versionId, record.versionId),
                    isNull(categories.archivedAt),
                    eq(categories.ownerOrgId, record.ownerOrgId),
                  ),
                )
              return { ...record, categories: labels }
            },
            { isolationLevel: "repeatable read", accessMode: "read only" },
          ),
        )
      },
      { auth: "active", params: knowledgeId },
    )
    .get(
      "/documents/:id/download",
      async ({ actor, params: { id } }) => {
        const scoped = access(actor)
        return db.transaction(async (tx) => {
          const [row] = await tx
            .select(fileFields)
            .from(documents)
            .innerJoin(organizations, eq(organizations.id, documents.ownerOrgId))
            .innerJoin(versions, eq(versions.documentId, documents.id))
            .where(and(eq(documents.id, id), visible(scoped)))
            .for("update")
          if (!row) throw AppError.notFound("资料不可见")
          return download(tx, row, actor.user.id, null)
        })
      },
      { auth: "active", params: knowledgeId },
    )
    .get(
      "/requests/:id/download",
      async ({ actor, params: { id } }) => {
        const scoped = access(actor)
        requirePermission(actor, knowledgeReview)
        return db.transaction(async (tx) => {
          const [r] = await tx
            .select()
            .from(requests)
            .where(
              and(
                eq(requests.id, id),
                eq(requests.status, "PENDING"),
                eq(requests.kind, "DOCUMENT_PUBLISH"),
                eq(requests.reviewerId, actor.user.id),
              ),
            )
            .for("update")
          if (
            !r ||
            !scoped.includes(r.ownerOrgId) ||
            r.versionId === null ||
            r.documentId === null ||
            r.applicantId === actor.user.id
          )
            throw AppError.notFound("送审附件不可见")
          if ((await resolveKnowledgeSupervisor(tx, r.applicantId, r.ownerOrgId)) !== actor.user.id)
            throw AppError.forbidden("直属主管已变更")
          const [row] = await tx
            .select(fileFields)
            .from(documents)
            .innerJoin(versions, eq(versions.documentId, documents.id))
            .innerJoin(organizations, eq(organizations.id, documents.ownerOrgId))
            .where(
              and(
                eq(versions.id, r.versionId),
                eq(versions.status, "PENDING"),
                eq(documents.id, r.documentId),
                eq(documents.ownerOrgId, r.ownerOrgId),
                eq(organizations.status, "ACTIVE"),
                isNull(documents.archivedAt),
              ),
            )
            .for("update")
          if (!row) throw AppError.notFound("送审附件不可见")
          return download(tx, row, actor.user.id, r.id)
        })
      },
      { auth: "active", params: knowledgeId },
    )
    .get(
      "/drafts/:id/download-history",
      async ({ actor, params: { id } }) => {
        maintenance(actor)
        return ok(
          await db.transaction(
            async (tx) => {
              await ownKnowledgeDocument(tx, actor, id)
              return tx
                .select({
                  id: events.id,
                  revision: versions.revision,
                  fileName: versions.fileName,
                  actorId: events.actorId,
                  occurredAt: events.occurredAt,
                  review: events.requestId,
                })
                .from(events)
                .innerJoin(
                  versions,
                  and(
                    eq(versions.id, events.versionId),
                    eq(versions.documentId, events.documentId),
                  ),
                )
                .where(eq(events.documentId, id))
                .orderBy(desc(events.id))
                .limit(100)
            },
            { isolationLevel: "repeatable read", accessMode: "read only" },
          ),
        )
      },
      { auth: "active", params: knowledgeId },
    )
}
