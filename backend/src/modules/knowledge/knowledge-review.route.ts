import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { resolve } from "node:path"
import { db } from "@/db"
import {
  knowledgeCategories as categories,
  knowledgeDocuments as documents,
  knowledgeVersionCategories as memberships,
  knowledgeVersions as versions,
  knowledgeReviewRequests as requests,
  organizations,
  userManagedOrgs,
  users,
} from "@/db/schema"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission, type Actor } from "@/utils/authorization"
import { canSupervise } from "@/modules/identity/identity.constants"
import { hasStoredPermission } from "@/modules/headquarters/shared/headquarters-lifecycle.authorization"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import { env } from "@/utils/env"
import { knowledgeOrgIds } from "./knowledge-catalog.route"
import {
  knowledgeId,
  knowledgeVersionFields,
  maintenance,
  ownKnowledgeDocument,
} from "./knowledge-document.route"
import { knowledgeCategoryMaintain, knowledgeReview, knowledgeView } from "./knowledge-permissions"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
const checkId = t.Integer({ minimum: 1, maximum: 4294967295 })
const reason = t.String({ minLength: 1, maxLength: 500 })
const requestBase = { version: checkId, reason }
const categoryInput = t.Object(
  {
    ...requestBase,
    kind: t.Union([t.Literal("CATEGORY_RENAME"), t.Literal("CATEGORY_REMOVE")]),
    name: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
    description: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
const documentInput = t.Object(
  {
    ...requestBase,
    kind: t.Union([t.Literal("DOCUMENT_PUBLISH"), t.Literal("DOCUMENT_REMOVE")]),
    revisionId: t.Optional(checkId),
  },
  { additionalProperties: false },
)
const decisionInput = t.Object(
  {
    status: t.Union([t.Literal("APPROVED"), t.Literal("RETURNED")]),
    note: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)

export async function resolveKnowledgeSupervisor(tx: Tx, applicantId: number, ownerOrgId: number) {
  const [applicant] = await tx
    .select({ supervisorId: users.supervisorId })
    .from(users)
    .where(eq(users.id, applicantId))
  if (!applicant?.supervisorId || applicant.supervisorId === applicantId)
    throw AppError.conflict("未配置独立直属主管")
  const [reviewer] = await tx
    .select({ id: users.id, positionCode: users.positionCode })
    .from(users)
    .where(
      and(
        eq(users.id, applicant.supervisorId),
        eq(users.status, "ACTIVE"),
        hasStoredPermission(knowledgeView),
        hasStoredPermission(knowledgeReview),
        or(
          eq(users.orgId, ownerOrgId),
          sql`exists(select 1 from ${userManagedOrgs}
           where ${userManagedOrgs.userId}=${users.id} and ${userManagedOrgs.orgId}=${ownerOrgId})`,
        ),
      ),
    )
  if (!reviewer || !canSupervise(reviewer.positionCode))
    throw AppError.conflict("直属主管未具备组织范围和知识审批权限")
  return reviewer.id
}
function clean(s: string) {
  const value = s.trim()
  if (!value) throw AppError.badRequest("请填写申请原因")
  return value
}
async function pending(
  tx: Tx,
  column: typeof requests.categoryId | typeof requests.documentId,
  id: number,
) {
  const [found] = await tx
    .select({ id: requests.id })
    .from(requests)
    .where(and(eq(column, id), eq(requests.status, "PENDING")))
    .limit(1)
  if (found) throw AppError.conflict("已有同目标待审申请")
}
async function categoryChange(tx: Tx, id: number, actor: Actor) {
  const orgs = knowledgeOrgIds(actor)
  const [category] = await tx
    .select()
    .from(categories)
    .where(
      and(
        eq(categories.id, id),
        orgs.length ? inArray(categories.ownerOrgId, orgs) : sql`false`,
        isNull(categories.archivedAt),
      ),
    )
    .for("update")
  if (!category) throw AppError.notFound("分类不可见")
  return category
}
async function noPublishedReference(tx: Tx, categoryId: number) {
  const [used] = await tx
    .select({ id: documents.id })
    .from(memberships)
    .innerJoin(versions, eq(versions.id, memberships.versionId))
    .innerJoin(documents, eq(documents.id, versions.documentId))
    .where(
      and(
        eq(memberships.categoryId, categoryId),
        isNull(documents.archivedAt),
        or(eq(documents.publishedVersionId, versions.id), eq(versions.status, "PENDING")),
      ),
    )
    .limit(1)
  if (used) throw AppError.conflict("分类仍被在审或生效资料引用")
}
async function checkPublish(tx: Tx, row: typeof versions.$inferSelect, ownerOrgId: number) {
  const bound = await tx
    .select({ id: categories.id, archivedAt: categories.archivedAt, owner: categories.ownerOrgId })
    .from(memberships)
    .innerJoin(categories, eq(categories.id, memberships.categoryId))
    .where(eq(memberships.versionId, row.id))
    .for("update")
  if (!bound.length || bound.some((c) => c.archivedAt || c.owner !== ownerOrgId))
    throw AppError.conflict("所属分类不可用，请另存版本")
  if (row.storageKey && !(await Bun.file(resolve(env.knowledgeUploadDir, row.storageKey)).exists()))
    throw AppError.conflict("源附件缺失，不可发布")
}
export function createKnowledgeReviewRoutes() {
  return new Elysia({ prefix: "/knowledge", tags: ["知识审批"] })
    .use(createAuthentication())
    .get(
      "/requests",
      async ({ actor }) => {
        requirePermission(actor, knowledgeView)
        const scoped = knowledgeOrgIds(actor)
        if (!scoped.length) return ok([])
        const reviewable = actor.profile.permissions.includes(knowledgeReview)
        return ok(
          await db
            .select({
              id: requests.id,
              kind: requests.kind,
              originalLabel: requests.originalLabel,
              proposedName: requests.proposedName,
              proposedDescription: requests.proposedDescription,
              reason: requests.reason,
              status: requests.status,
              decisionReason: requests.decisionReason,
              reviewerId: requests.reviewerId,
              applicantId: requests.applicantId,
              categoryId: requests.categoryId,
              documentId: requests.documentId,
            })
            .from(requests)
            .innerJoin(organizations, eq(organizations.id, requests.ownerOrgId))
            .where(
              and(
                inArray(requests.ownerOrgId, scoped),
                eq(organizations.status, "ACTIVE"),
                or(
                  eq(requests.applicantId, actor.user.id),
                  reviewable ? eq(requests.reviewerId, actor.user.id) : undefined,
                ),
              ),
            )
            .orderBy(desc(requests.id))
            .limit(100),
        )
      },
      { auth: "active" },
    )

    .get(
      "/requests/:id/details",
      async ({ actor, params: { id } }) => {
        requirePermission(actor, knowledgeView)
        requirePermission(actor, knowledgeReview)
        return ok(
          await db.transaction(
            async (tx) => {
              const [r] = await tx
                .select()
                .from(requests)
                .where(
                  and(
                    eq(requests.id, id),
                    eq(requests.reviewerId, actor.user.id),
                    eq(requests.status, "PENDING"),
                  ),
                )
              if (
                !r ||
                r.applicantId === actor.user.id ||
                !knowledgeOrgIds(actor).includes(r.ownerOrgId)
              )
                throw AppError.notFound("审批不可见")
              if (
                (await resolveKnowledgeSupervisor(tx, r.applicantId, r.ownerOrgId)) !==
                actor.user.id
              )
                throw AppError.forbidden("直属主管已变更")
              if (r.versionId === null || r.documentId === null) return null
              const [version] = await tx
                .select(knowledgeVersionFields)
                .from(versions)
                .where(
                  and(
                    eq(versions.id, r.versionId),
                    eq(versions.documentId, r.documentId),
                    eq(versions.status, "PENDING"),
                  ),
                )
              if (!version) throw AppError.notFound("版本不存在")
              const labels = await tx
                .select({ name: memberships.categoryName })
                .from(memberships)
                .where(eq(memberships.versionId, version.id))
              return { ...version, categories: labels.map((c) => c.name) }
            },
            { isolationLevel: "repeatable read", accessMode: "read only" },
          ),
        )
      },
      { auth: "active", params: knowledgeId },
    )
    .post(
      "/categories/:id/request",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, knowledgeView)
        requirePermission(actor, knowledgeCategoryMaintain)
        const note = clean(body.reason)
        return ok(
          await db.transaction(async (tx) => {
            const category = await categoryChange(tx, id, actor)
            if (category.version !== body.version) throw AppError.conflict("目录版本已变化")
            await pending(tx, requests.categoryId, id)
            const reviewerId = await resolveKnowledgeSupervisor(
              tx,
              actor.user.id,
              category.ownerOrgId,
            )
            const next = body.name?.trim() ?? null
            if (body.kind === "CATEGORY_RENAME" && !next)
              throw AppError.badRequest("请填写拟用分类名")
            if (body.kind === "CATEGORY_REMOVE") await noPublishedReference(tx, id)
            const [created] = await tx
              .insert(requests)
              .values({
                kind: body.kind,
                categoryId: id,
                ownerOrgId: category.ownerOrgId,
                applicantId: actor.user.id,
                reviewerId,
                baseVersion: body.version,
                originalLabel: category.name,
                proposedName: body.kind === "CATEGORY_RENAME" ? next : null,
                proposedDescription:
                  body.kind === "CATEGORY_RENAME"
                    ? (body.description?.trim() ?? category.description)
                    : null,
                reason: note,
              })
              .$returningId()
            return created
          }),
        )
      },
      { auth: "active", params: knowledgeId, body: categoryInput },
    )
    .post(
      "/drafts/:id/request",
      async ({ actor, params: { id }, body }) => {
        maintenance(actor)
        const note = clean(body.reason)
        return ok(
          await db.transaction(async (tx) => {
            const doc = await ownKnowledgeDocument(tx, actor, id, true)
            if (doc.archivedAt || doc.version !== body.version)
              throw AppError.conflict("资料状态或版本已变化")
            await pending(tx, requests.documentId, id)
            const [latest] = await tx
              .select()
              .from(versions)
              .where(eq(versions.documentId, id))
              .orderBy(desc(versions.revision))
              .limit(1)
            if (!latest) throw AppError.notFound("版本不存在")
            if (body.kind === "DOCUMENT_PUBLISH") {
              if (body.revisionId !== latest.id || latest.status !== "DRAFT")
                throw AppError.conflict("仅可提交最新草稿")
              await checkPublish(tx, latest, doc.ownerOrgId)
              await tx.update(versions).set({ status: "PENDING" }).where(eq(versions.id, latest.id))
            } else if (body.revisionId !== undefined)
              throw AppError.badRequest("删除申请针对资料，不是单个版本")
            const reviewerId = await resolveKnowledgeSupervisor(tx, actor.user.id, doc.ownerOrgId)
            const [created] = await tx
              .insert(requests)
              .values({
                kind: body.kind,
                documentId: id,
                ownerOrgId: doc.ownerOrgId,
                versionId: body.kind === "DOCUMENT_PUBLISH" ? latest.id : null,
                applicantId: actor.user.id,
                reviewerId,
                baseVersion: body.version,
                originalLabel: latest.title,
                reason: note,
              })
              .$returningId()
            return created
          }),
        )
      },
      { auth: "active", params: knowledgeId, body: documentInput },
    )
    .post(
      "/requests/:id/decision",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, knowledgeView)
        requirePermission(actor, knowledgeReview)
        const note = body.note?.trim() || null
        if (body.status === "RETURNED" && !note) throw AppError.badRequest("退回须填写原因")
        return ok(
          await db.transaction(async (tx) => {
            const [r] = await tx
              .select()
              .from(requests)
              .where(and(eq(requests.id, id), eq(requests.reviewerId, actor.user.id)))
              .for("update")
            if (!r || r.applicantId === actor.user.id) throw AppError.notFound("审批不可见")
            if (r.status !== "PENDING") throw AppError.conflict("审批已处理")
            if (
              (await resolveKnowledgeSupervisor(tx, r.applicantId, r.ownerOrgId)) !== actor.user.id
            )
              throw AppError.forbidden("直属主管已变更")
            const approved = body.status === "APPROVED"
            if (r.categoryId !== null) {
              const c = await categoryChange(tx, r.categoryId, actor)
              if (approved) {
                if (c.version !== r.baseVersion) throw AppError.conflict("分类已变化，请退回后重提")
                if (r.kind === "CATEGORY_REMOVE") {
                  await noPublishedReference(tx, c.id)
                  await tx
                    .update(categories)
                    .set({ archivedAt: new Date(), version: c.version + 1 })
                    .where(eq(categories.id, c.id))
                } else if (r.kind === "CATEGORY_RENAME" && r.proposedName) {
                  await tx
                    .select({ id: organizations.id })
                    .from(organizations)
                    .where(eq(organizations.id, c.ownerOrgId))
                    .for("update")
                  const [collision] = await tx
                    .select({ id: categories.id })
                    .from(categories)
                    .where(
                      and(
                        eq(categories.ownerOrgId, c.ownerOrgId),
                        eq(categories.name, r.proposedName),
                        ne(categories.id, c.id),
                      ),
                    )
                  if (collision) throw AppError.conflict("分类名称已有记录")
                  await tx
                    .update(categories)
                    .set({
                      name: r.proposedName,
                      description: r.proposedDescription ?? c.description,
                      version: c.version + 1,
                    })
                    .where(eq(categories.id, c.id))
                } else throw AppError.conflict("分类申请无效")
              }
            } else if (r.documentId !== null) {
              const doc = await ownKnowledgeDocument(tx, actor, r.documentId, true)
              if (approved && (doc.archivedAt || doc.version !== r.baseVersion))
                throw AppError.conflict("资料状态已变化")
              if (r.kind === "DOCUMENT_PUBLISH" && r.versionId !== null) {
                const [v] = await tx
                  .select()
                  .from(versions)
                  .where(and(eq(versions.id, r.versionId), eq(versions.documentId, doc.id)))
                  .for("update")
                if (!v || v.status !== "PENDING") throw AppError.conflict("资料版本已变化")
                if (approved) {
                  await checkPublish(tx, v, doc.ownerOrgId)
                  await tx
                    .update(documents)
                    .set({ publishedVersionId: v.id, version: doc.version + 1 })
                    .where(eq(documents.id, doc.id))
                }
                await tx.update(versions).set({ status: body.status }).where(eq(versions.id, v.id))
              } else if (r.kind === "DOCUMENT_REMOVE") {
                if (approved)
                  await tx
                    .update(documents)
                    .set({ archivedAt: new Date(), version: doc.version + 1 })
                    .where(eq(documents.id, doc.id))
              } else throw AppError.conflict("资料申请无效")
            } else throw AppError.conflict("审批目标缺失")
            await tx
              .update(requests)
              .set({ status: body.status, decisionReason: note, decidedAt: new Date() })
              .where(eq(requests.id, r.id))
            return { id, status: body.status }
          }),
        )
      },
      { auth: "active", params: knowledgeId, body: decisionInput },
    )
}
