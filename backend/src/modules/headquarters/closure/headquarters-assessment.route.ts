import { and, desc, eq } from "drizzle-orm"
import { resolve } from "node:path"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersAssessments as assessments,
  headquartersMaterials as materials,
  headquartersMaterialFiles as files,
  headquartersProjects as projects,
  userManagedOrgs,
  users,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission, type Actor } from "@/utils/authorization"
import { env } from "@/utils/env"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  headquartersAssessmentPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import { headquartersId } from "../project/headquarters.validation"
import { headquartersMaterialAccess } from "./headquarters-material.service"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Query = Tx | typeof db
const input = t.Object(
  {
    phase: t.Union([t.Literal("MIDTERM"), t.Literal("CLOSURE")]),
    subject: t.String({ minLength: 1, maxLength: 150 }),
    assessmentDate: t.String({ format: "date" }),
    conclusion: t.String({ minLength: 1, maxLength: 1000 }),
    notes: t.Optional(t.String({ maxLength: 4000 })),
    materialFileId: t.Optional(t.Integer({ minimum: 1, maximum: 4294967295 })),
  },
  { additionalProperties: false },
)
const fields = {
  id: projects.id,
  status: projects.status,
  managerId: projects.managerId,
  directorId: projects.directorId,
  ownerOrgId: projects.ownerOrgId,
}
async function assessmentProject(q: Query, id: number, actor: Actor, lock = false) {
  const query = q.select(fields).from(projects).where(eq(projects.id, id))
  const [p] = lock ? await query.for("update") : await query
  if (!p) throw AppError.notFound("项目评估不可见")
  if (p.managerId !== actor.user.id) {
    const [bound] = await q
      .select({ id: userManagedOrgs.orgId })
      .from(userManagedOrgs)
      .where(
        and(eq(userManagedOrgs.userId, actor.user.id), eq(userManagedOrgs.orgId, p.ownerOrgId)),
      )
    if (!bound) throw AppError.notFound("项目评估不可见")
  }
  return p
}
async function readableAttachments(
  q: Query,
  actor: Actor,
  p: Awaited<ReturnType<typeof assessmentProject>>,
  fileId?: number,
) {
  const a = await headquartersMaterialAccess(q, actor, p)
  if (!a.related && !a.canManage && !a.canCheck) return []
  return q
    .select({
      id: files.id,
      materialName: materials.name,
      name: files.name,
      revision: files.revision,
      key: files.storageKey,
      type: files.contentType,
    })
    .from(files)
    .innerJoin(materials, eq(materials.id, files.materialId))
    .where(
      and(
        eq(materials.projectId, p.id),
        eq(files.reviewStatus, "ACCEPTED"),
        a.canManage || a.canCheck ? undefined : eq(materials.responsibleId, actor.user.id),
        fileId === undefined ? eq(files.revision, materials.currentRevision) : eq(files.id, fileId),
      ),
    )
    .orderBy(desc(files.id))
    .limit(100)
}
const allow = (actor: Actor) => {
  requirePermission(actor, headquartersViewPermission)
  requirePermission(actor, headquartersAssessmentPermission)
}
export function createHeadquartersAssessmentRoutes() {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication())
    .get(
      "/:id/evaluations",
      async ({ actor, params: { id } }) => {
        allow(actor)
        const p = await assessmentProject(db, id, actor)
        const rows = await db
          .select({
            id: assessments.id,
            phase: assessments.phase,
            subject: assessments.subject,
            assessmentDate: assessments.assessmentDate,
            conclusion: assessments.conclusion,
            notes: assessments.notes,
            materialFileId: assessments.materialFileId,
            recordedByName: users.name,
          })
          .from(assessments)
          .innerJoin(users, eq(users.id, assessments.recordedBy))
          .where(eq(assessments.projectId, id))
          .orderBy(desc(assessments.id))
          .limit(100)
        const current = p.status === "EXECUTING" ? await readableAttachments(db, actor, p) : []
        return ok({
          canRecord: p.status === "EXECUTING",
          rows: rows.map(({ materialFileId, ...row }) => ({
            ...row,
            hasAttachment: materialFileId !== null,
          })),
          candidates: current.map(({ id: attachmentId, materialName, name, revision }) => ({
            id: attachmentId,
            materialName,
            name,
            revision,
          })),
        })
      },
      { auth: "active", params: headquartersId },
    )
    .post(
      "/:id/evaluations",
      async ({ actor, params: { id }, body }) => {
        allow(actor)
        const subject = body.subject.trim(),
          conclusion = body.conclusion.trim()
        if (!subject || !conclusion) throw AppError.badRequest("请填写评估主体与结论")
        return ok(
          await db.transaction(async (tx) => {
            const p = await assessmentProject(tx, id, actor, true)
            if (p.status !== "EXECUTING") throw AppError.conflict("仅执行期间可登记可选评估")
            const fileId = body.materialFileId
            if (fileId !== undefined) {
              const [file] = await readableAttachments(tx, actor, p, fileId)
              if (!file || !(await Bun.file(resolve(env.headquartersUploadDir, file.key)).exists()))
                throw AppError.notFound("可引用的总部材料版本不存在")
            }
            const [record] = await tx
              .insert(assessments)
              .values({
                projectId: id,
                phase: body.phase,
                assessmentDate: body.assessmentDate,
                subject,
                conclusion,
                notes: body.notes?.trim() || null,
                materialFileId: fileId ?? null,
                recordedBy: actor.user.id,
              })
              .$returningId()
            return { id: record!.id }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: input },
    )
    .get(
      "/:id/evaluations/:evaluationId/file",
      async ({ actor, params: { id, evaluationId } }) => {
        allow(actor)
        const p = await assessmentProject(db, id, actor)
        const [assessment] = await db
          .select({ fileId: assessments.materialFileId })
          .from(assessments)
          .where(and(eq(assessments.projectId, id), eq(assessments.id, evaluationId)))
        if (!assessment?.fileId) throw AppError.notFound("评估附件不存在")
        const [attachment] = await readableAttachments(db, actor, p, assessment.fileId)
        if (!attachment) throw AppError.notFound("评估附件不可下载")
        const file = Bun.file(resolve(env.headquartersUploadDir, attachment.key))
        if (!(await file.exists())) throw AppError.notFound("评估附件缺失")
        return new Response(file, {
          headers: {
            "content-type": attachment.type,
            "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,
            "x-content-type-options": "nosniff",
            "cache-control": "private, no-store",
          },
        })
      },
      {
        auth: "active",
        params: t.Object({
          id: headquartersId.properties.id,
          evaluationId: headquartersId.properties.id,
        }),
      },
    )
}
