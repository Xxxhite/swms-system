import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db"
import {
  knowledgeCategories as categories,
  knowledgeDocuments as documents,
  knowledgeVersionCategories as memberships,
  knowledgeVersions as versions,
} from "@/db/schema"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import { basename, resolve } from "node:path"
import { mkdir, unlink } from "node:fs/promises"
import { env } from "@/utils/env"
import { contractFileType } from "@/modules/file/file.validation"
import { knowledgeOrgIds } from "./knowledge-catalog.route"
import { knowledgeDocumentMaintain, knowledgeView } from "./knowledge-permissions"

export const knowledgeId = t.Object({
  id: t.Numeric({ minimum: 1, maximum: 4294967295, multipleOf: 1 }),
})
const form = t.Object(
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
type Input = typeof form.static
type Query = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]
export function maintenance(actor: Actor) {
  requirePermission(actor, knowledgeView)
  requirePermission(actor, knowledgeDocumentMaintain)
}
export const knowledgeVersionFields = {
  id: versions.id,
  documentId: versions.documentId,
  revision: versions.revision,
  title: versions.title,
  summary: versions.summary,
  body: versions.body,
  keywords: versions.keywords,
  serviceField: versions.serviceField,
  audience: versions.audience,
  sourceNote: versions.sourceNote,
  fileName: versions.fileName,
  fileSize: versions.fileSize,
  status: versions.status,
  createdAt: versions.createdAt,
}
export async function ownKnowledgeDocument(q: Query, actor: Actor, id: number, lock = false) {
  const orgs = knowledgeOrgIds(actor)
  const filter = and(
    eq(documents.id, id),
    orgs.length ? inArray(documents.ownerOrgId, orgs) : sql`false`,
  )
  const stmt = q.select().from(documents).where(filter)
  const [row] = lock ? await stmt.for("update") : await stmt
  if (!row) throw AppError.notFound("资料不可见")
  return row
}
async function saveVersion(actor: Actor, body: Input, id?: number, expected?: number) {
  maintenance(actor)
  const title = body.title.trim(),
    text = body.body?.trim() ?? ""
  const cats = body.categoryIds.split(",").map(Number)
  if (!title || (!text && !body.file)) throw AppError.badRequest("请填写标题，并提供正文或附件")
  if (new Set(cats).size !== cats.length || cats.some((x) => !x || x > 4294967295))
    throw AppError.badRequest("所选分类无效或重复")
  let attachment: {
    storageKey: string
    fileName: string
    fileSize: number
    fileType: string
    bytes: Uint8Array
  } | null = null
  if (body.file) {
    if (!body.file.size || body.file.size > env.uploadMaxBytes)
      throw AppError.badRequest("知识附件为空或超出大小")
    const fileName = basename(body.file.name.replaceAll("\\", "/"))
      .split("")
      .filter((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127)
      .join("")
      .slice(0, 255)
    const bytes = new Uint8Array(await body.file.arrayBuffer())
    attachment = {
      storageKey: crypto.randomUUID(),
      fileName,
      fileSize: bytes.length,
      fileType: contractFileType(fileName, bytes),
      bytes,
    }
  }
  let written: string | null = null
  try {
    return await db.transaction(async (tx) => {
      const old = id === undefined ? null : await ownKnowledgeDocument(tx, actor, id, true)
      if (old && (old.version !== expected || old.archivedAt))
        throw AppError.conflict("资料已归档或版本已变化")
      const selected = await tx
        .select({ id: categories.id, name: categories.name, org: categories.ownerOrgId })
        .from(categories)
        .where(and(inArray(categories.id, cats), isNull(categories.archivedAt)))
        .orderBy(categories.id)
        .for("update")
      const org = old?.ownerOrgId ?? actor.user.orgId
      if (!org || selected.length !== cats.length || selected.some((c) => c.org !== org))
        throw AppError.badRequest("分类须有效且同属资料组织")
      const [previous] = old
        ? await tx
            .select({ revision: versions.revision, status: versions.status })
            .from(versions)
            .where(eq(versions.documentId, old.id))
            .orderBy(desc(versions.revision))
            .limit(1)
        : []
      if (previous?.status === "PENDING")
        throw AppError.conflict("当前版本处于待审批，不可另存新版")
      const [doc] = old
        ? [old]
        : await tx
            .insert(documents)
            .values({ ownerOrgId: org, createdBy: actor.user.id })
            .$returningId()
      const n = (previous?.revision ?? 0) + 1
      let metadata: Omit<NonNullable<typeof attachment>, "bytes"> | undefined
      if (attachment) {
        const { bytes, ...values } = attachment
        metadata = values
        await mkdir(resolve(env.knowledgeUploadDir), { recursive: true })
        written = resolve(env.knowledgeUploadDir, metadata.storageKey)
        await Bun.write(written, bytes)
      }
      const [stored] = await tx
        .insert(versions)
        .values({
          documentId: doc.id,
          revision: n,
          title,
          body: text,
          summary: body.summary?.trim() ?? "",
          keywords: body.keywords?.trim() ?? "",
          serviceField: body.serviceField?.trim() ?? "",
          audience: body.audience?.trim() ?? "",
          sourceNote: body.sourceNote?.trim() ?? "",
          creatorId: actor.user.id,
          ...metadata,
        })
        .$returningId()
      await tx
        .insert(memberships)
        .values(
          selected.map((c) => ({ versionId: stored.id, categoryId: c.id, categoryName: c.name })),
        )
      const version = (old?.version ?? 0) + 1
      if (old) await tx.update(documents).set({ version }).where(eq(documents.id, old.id))
      return { id: doc.id, version, revision: n, revisionId: stored.id }
    })
  } catch (e) {
    if (written) await unlink(written).catch(() => {})
    throw e
  }
}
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
