import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { db } from "@/db"
import {
  knowledgeCategories as categories,
  knowledgeDocuments as documents,
  knowledgeVersionCategories as memberships,
  knowledgeVersions as versions,
} from "@/db/schema"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { basename, resolve } from "node:path"
import { mkdir, unlink } from "node:fs/promises"
import { env } from "@/utils/env"
import { contractFileType } from "@/modules/file/file.validation"
import { knowledgeOrgIds } from "./knowledge.authorization"
import { knowledgeDocumentMaintain, knowledgeView } from "./knowledge-permissions"
import type { Input } from "./knowledge-document.validation"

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

export async function saveVersion(actor: Actor, body: Input, id?: number, expected?: number) {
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
