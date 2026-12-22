import { mkdir, unlink } from "node:fs/promises"
import { basename, resolve } from "node:path"
import { and, eq, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersMaterials as materials,
  headquartersMaterialFiles as files,
  headquartersProjects as projects,
  headquartersProjectMembers as members,
  userManagedOrgs,
  users,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { contractFileType } from "@/modules/file/file.validation"
import { requirePermission, type Actor } from "@/utils/authorization"
import { env } from "@/utils/env"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  headquartersMaterialCheckPermission,
  headquartersMaterialManagePermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import { headquartersId } from "../project/headquarters.validation"

const itemParams = t.Object({
  id: headquartersId.properties.id,
  itemId: headquartersId.properties.id,
})
const addInput = t.Object(
  {
    name: t.String({ minLength: 1, maxLength: 150 }),
    required: t.Boolean(),
    responsibleId: t.Integer({ minimum: 1, maximum: 4294967295 }),
  },
  { additionalProperties: false },
)
const checkInput = t.Object(
  {
    revision: t.Integer({ minimum: 1 }),
    decision: t.Union([t.Literal("ACCEPTED"), t.Literal("RETURNED")]),
    reason: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)
const responsible = alias(users, "material_responsible")
const checker = alias(users, "material_checker")
const projectFields = {
  id: projects.id,
  status: projects.status,
  managerId: projects.managerId,
  directorId: projects.directorId,
  ownerOrgId: projects.ownerOrgId,
}
type Workspace = {
  id: number
  status: string | null
  managerId: number | null
  directorId: number
  ownerOrgId: number
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Query = typeof db | Tx
const currentFile = and(
  eq(materials.id, files.materialId),
  eq(materials.currentRevision, files.revision),
)
const isParticipant = (p: Workspace, userId: number) =>
  or(
    eq(users.id, p.directorId),
    p.managerId ? eq(users.id, p.managerId) : undefined,
    sql`exists(select 1 from ${members} where ${members.userId}=${userId} and ${members.projectId}=${p.id})`,
  )
export async function headquartersMaterialAccess(q: Query, actor: Actor, p: Workspace) {
  const id = actor.user.id
  const hasManage = actor.profile.permissions.includes(headquartersMaterialManagePermission)
  const hasCheck = actor.profile.permissions.includes(headquartersMaterialCheckPermission)
  const [bound] =
    hasManage || hasCheck
      ? await q
          .select({ id: userManagedOrgs.orgId })
          .from(userManagedOrgs)
          .where(and(eq(userManagedOrgs.userId, id), eq(userManagedOrgs.orgId, p.ownerOrgId)))
      : []
  const supervisor = p.managerId === id || Boolean(bound)
  const [related] = await q
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, id), isParticipant(p, id)))
  return {
    canManage: supervisor && hasManage,
    canCheck: supervisor && hasCheck,
    related: Boolean(related),
  }
}
export async function requiredMaterialBlockers(q: Query, id: number) {
  const rows = await q
    .select({
      id: materials.id,
      name: materials.name,
      status: files.reviewStatus,
      storageKey: files.storageKey,
    })
    .from(materials)
    .leftJoin(files, currentFile)
    .where(and(eq(materials.projectId, id), eq(materials.required, true)))
    .orderBy(materials.id)
  const blockers = await Promise.all(
    rows.map(async (r) => {
      const { id, name } = r
      if (
        !r.storageKey ||
        !(await Bun.file(resolve(env.headquartersUploadDir, r.storageKey)).exists())
      )
        return { id, name, status: "MISSING" as const }
      if (r.status !== "ACCEPTED")
        return {
          id,
          name,
          status: r.status === "RETURNED" ? ("RETURNED" as const) : ("UNCHECKED" as const),
        }
      return null
    }),
  )
  return blockers.filter((r) => r !== null)
}
export function createHeadquartersMaterialRoutes() {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication())
    .get(
      "/:id/materials",
      async ({ actor, params: { id } }) => {
        requirePermission(actor, headquartersViewPermission)
        const [p] = await db.select(projectFields).from(projects).where(eq(projects.id, id))
        if (!p) throw AppError.notFound("项目材料不可见")
        const a = await headquartersMaterialAccess(db, actor, p)
        if (!a.related && !a.canManage && !a.canCheck) throw AppError.notFound("项目材料不可见")
        const rows = await db
          .select({
            id: materials.id,
            name: materials.name,
            required: materials.required,
            responsibleId: materials.responsibleId,
            responsibleName: responsible.name,
            file: {
              revision: files.revision,
              name: files.name,
              size: files.size,
              uploadedAt: files.uploadedAt,
              reviewStatus: files.reviewStatus,
              reviewReason: files.reviewReason,
              checkedAt: files.checkedAt,
              checkedBy: files.checkedBy,
              checkedByName: checker.name,
            },
          })
          .from(materials)
          .innerJoin(responsible, eq(responsible.id, materials.responsibleId))
          .leftJoin(files, currentFile)
          .leftJoin(checker, eq(checker.id, files.checkedBy))
          .where(
            and(
              eq(materials.projectId, id),
              a.canManage || a.canCheck ? undefined : eq(materials.responsibleId, actor.user.id),
            ),
          )
          .orderBy(materials.id)
        return ok({
          canManage: a.canManage && p.status === "EXECUTING",
          canCheck: a.canCheck && p.status === "EXECUTING",
          rows: rows.map((row) => ({
            ...row,
            file: row.file?.revision ? row.file : null,
            canUpload: a.related && actor.user.id === row.responsibleId && p.status === "EXECUTING",
          })),
          candidates:
            a.canManage && p.status === "EXECUTING"
              ? await db
                  .select({ id: users.id, name: users.name })
                  .from(users)
                  .where(
                    and(
                      eq(users.status, "ACTIVE"),
                      or(
                        eq(users.id, p.directorId),
                        p.managerId ? eq(users.id, p.managerId) : undefined,
                        sql`exists(select 1 from ${members} where ${members.userId}=${users.id} and ${members.projectId}=${p.id})`,
                      ),
                    ),
                  )
                  .orderBy(users.name, users.id)
              : [],
        })
      },
      { auth: "active", params: headquartersId },
    )
    .post(
      "/:id/materials",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersMaterialManagePermission)
        const name = body.name.trim()
        if (!name) throw AppError.badRequest("请输入材料名称")
        return ok(
          await db.transaction(async (tx) => {
            const [p] = await tx
              .select(projectFields)
              .from(projects)
              .where(eq(projects.id, id))
              .for("update")
            if (!p || !(await headquartersMaterialAccess(tx, actor, p)).canManage)
              throw AppError.notFound("项目材料不可配置")
            if (p.status !== "EXECUTING") throw AppError.conflict("仅执行项目可配置材料")
            const [owner] = await tx
              .select({ id: users.id })
              .from(users)
              .where(
                and(
                  eq(users.id, body.responsibleId),
                  eq(users.status, "ACTIVE"),
                  isParticipant(p, body.responsibleId),
                ),
              )
            if (!owner) throw AppError.badRequest("责任人须为项目关联有效人员")
            const [duplicate] = await tx
              .select({ id: materials.id })
              .from(materials)
              .where(and(eq(materials.projectId, id), eq(materials.name, name)))
            if (duplicate) throw AppError.conflict("已配置同名材料")
            const [created] = await tx
              .insert(materials)
              .values({ projectId: id, name, required: body.required, responsibleId: owner.id })
              .$returningId()
            return { id: created!.id }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: addInput },
    )
    .post(
      "/:id/materials/:itemId/file",
      async ({ actor, params: { id, itemId }, body: { file } }) => {
        requirePermission(actor, headquartersViewPermission)
        if (!file.size || file.size > env.uploadMaxBytes)
          throw AppError.badRequest("材料文件大小无效")
        const name = basename(file.name.replaceAll("\\", "/"))
          .split("")
          .filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127)
          .join("")
          .slice(0, 255)
        const bytes = new Uint8Array(await file.arrayBuffer())
        const contentType = contractFileType(name, bytes, "材料文件")
        const storageKey = crypto.randomUUID(),
          path = resolve(env.headquartersUploadDir, storageKey)
        let saved = false
        try {
          return ok(
            await db.transaction(async (tx) => {
              const [p] = await tx
                .select(projectFields)
                .from(projects)
                .where(eq(projects.id, id))
                .for("update")
              if (!p || !(await headquartersMaterialAccess(tx, actor, p)).related)
                throw AppError.notFound("可上传的项目材料不存在")
              const [item] = await tx
                .select()
                .from(materials)
                .where(
                  and(
                    eq(materials.id, itemId),
                    eq(materials.projectId, id),
                    eq(materials.responsibleId, actor.user.id),
                  ),
                )
                .for("update")
              if (!item) throw AppError.notFound("可上传的项目材料不存在")
              if (p.status !== "EXECUTING") throw AppError.conflict("仅执行项目可上传材料")
              const revision = item.currentRevision + 1
              await mkdir(resolve(env.headquartersUploadDir), { recursive: true })
              await Bun.write(path, bytes)
              saved = true
              await tx.insert(files).values({
                materialId: itemId,
                revision,
                name,
                size: bytes.length,
                contentType,
                storageKey,
                uploadedAt: new Date(),
                uploadedBy: actor.user.id,
              })
              await tx
                .update(materials)
                .set({ currentRevision: revision, version: item.version + 1 })
                .where(eq(materials.id, itemId))
              return { id: itemId, revision }
            }),
          )
        } catch (error) {
          if (saved) await unlink(path).catch(() => {})
          throw error
        }
      },
      {
        auth: "active",
        params: itemParams,
        body: t.Object({ file: t.File({ maxSize: env.uploadMaxBytes }) }),
      },
    )
    .get(
      "/:id/materials/:itemId/file",
      async ({ actor, params: { id, itemId } }) => {
        requirePermission(actor, headquartersViewPermission)
        const [p] = await db.select(projectFields).from(projects).where(eq(projects.id, id))
        if (!p) throw AppError.notFound("项目材料不存在")
        const a = await headquartersMaterialAccess(db, actor, p)
        if (!a.related && !a.canCheck && !a.canManage) throw AppError.notFound("项目材料不存在")
        const [record] = await db
          .select({ key: files.storageKey, type: files.contentType, name: files.name })
          .from(materials)
          .innerJoin(files, currentFile)
          .where(
            and(
              eq(materials.projectId, id),
              eq(materials.id, itemId),
              a.canCheck || a.canManage ? undefined : eq(materials.responsibleId, actor.user.id),
            ),
          )
        if (!record) throw AppError.notFound("没有可下载的材料")
        const file = Bun.file(resolve(env.headquartersUploadDir, record.key))
        if (!(await file.exists())) throw AppError.notFound("材料文件缺失")
        return new Response(file, {
          headers: {
            "content-type": record.type,
            "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(record.name)}`,
            "x-content-type-options": "nosniff",
            "cache-control": "private, no-store",
          },
        })
      },
      { auth: "active", params: itemParams },
    )
    .post(
      "/:id/materials/:itemId/check",
      async ({ actor, params: { id, itemId }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersMaterialCheckPermission)
        const reason = body.reason?.trim() || null
        if (body.decision === "RETURNED" && !reason) throw AppError.badRequest("退回须说明原因")
        return ok(
          await db.transaction(async (tx) => {
            const [p] = await tx
              .select(projectFields)
              .from(projects)
              .where(eq(projects.id, id))
              .for("update")
            if (!p || !(await headquartersMaterialAccess(tx, actor, p)).canCheck)
              throw AppError.notFound("可核对的项目材料不存在")
            if (p.status !== "EXECUTING") throw AppError.conflict("仅执行项目可核对材料")
            const [row] = await tx
              .select({
                fileId: files.id,
                revision: files.revision,
                reviewStatus: files.reviewStatus,
                storageKey: files.storageKey,
              })
              .from(materials)
              .innerJoin(files, currentFile)
              .where(and(eq(materials.id, itemId), eq(materials.projectId, id)))
              .for("update")
            if (!row || row.revision !== body.revision || row.reviewStatus !== null)
              throw AppError.conflict("材料未上传、版本已变化或已经核对")
            if (!(await Bun.file(resolve(env.headquartersUploadDir, row.storageKey)).exists()))
              throw AppError.notFound("材料文件缺失，不能核对")
            await tx
              .update(files)
              .set({
                reviewStatus: body.decision,
                reviewReason: reason,
                checkedBy: actor.user.id,
                checkedAt: new Date(),
              })
              .where(eq(files.id, row.fileId))
            return { id: itemId, revision: row.revision, status: body.decision }
          }),
        )
      },
      { auth: "active", params: itemParams, body: checkInput },
    )
}
