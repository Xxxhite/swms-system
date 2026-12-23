import { and, desc, eq, inArray, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db"
import {
  knowledgeDocuments as documents,
  knowledgeVersionCategories as memberships,
  knowledgeVersions as versions,
} from "@/db/schema"
import { createAuthentication } from "@/plugins/auth"
import { ok } from "@/utils/response"
import { knowledgeOrgIds } from "./knowledge.authorization"
import { knowledgeId, form } from "./knowledge-document.validation"
import {
  maintenance,
  knowledgeVersionFields,
  ownKnowledgeDocument,
  saveVersion,
} from "./knowledge-document.service"

export function createKnowledgeDocumentRoutes() {
  return new Elysia({ prefix: "/knowledge", tags: ["知识资料维护"] })
    .use(createAuthentication())
    .get(
      "/drafts",
      async ({ actor }) => {
        maintenance(actor)
        const orgs = knowledgeOrgIds(actor)
        if (!orgs.length) return ok([])
        const latest = sql`(select max(v.revision) from ${versions} as v where v.document_id=${documents.id})`
        return ok(
          await db
            .select({
              id: documents.id,
              version: documents.version,
              archivedAt: documents.archivedAt,
              publishedVersionId: documents.publishedVersionId,
              latest: {
                id: versions.id,
                title: versions.title,
                status: versions.status,
                revision: versions.revision,
                fileName: versions.fileName,
              },
            })
            .from(documents)
            .innerJoin(
              versions,
              and(eq(versions.documentId, documents.id), sql`${versions.revision}=${latest}`),
            )
            .where(inArray(documents.ownerOrgId, orgs))
            .orderBy(desc(documents.updatedAt), desc(documents.id))
            .limit(100),
        )
      },
      { auth: "active" },
    )
    .get(
      "/drafts/:id",
      async ({ actor, params: { id } }) => {
        maintenance(actor)
        const doc = await ownKnowledgeDocument(db, actor, id)
        const rows = await db
          .select(knowledgeVersionFields)
          .from(versions)
          .where(eq(versions.documentId, id))
          .orderBy(desc(versions.revision))
        const associations = rows.length
          ? await db
              .select()
              .from(memberships)
              .where(
                inArray(
                  memberships.versionId,
                  rows.map((r) => r.id),
                ),
              )
          : []
        return ok({
          ...doc,
          versions: rows.map((r) => ({
            ...r,
            categories: associations
              .filter((a) => a.versionId === r.id)
              .map((a) => ({ id: a.categoryId, name: a.categoryName })),
          })),
        })
      },
      { auth: "active", params: knowledgeId },
    )
    .post("/drafts", async ({ actor, body }) => ok(await saveVersion(actor, body)), {
      auth: "active",
      body: form,
    })
    .post(
      "/drafts/:id",
      async ({ actor, params: { id }, body: { version, ...body } }) =>
        ok(await saveVersion(actor, body, id, version)),
      {
        auth: "active",
        params: knowledgeId,
        body: t.Object(
          { ...form.properties, version: t.Numeric({ minimum: 1, multipleOf: 1 }) },
          { additionalProperties: false },
        ),
      },
    )
}
