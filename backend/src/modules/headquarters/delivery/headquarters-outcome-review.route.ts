import { and, desc, eq, ne, or, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersOutcomes as outcomes,
  headquartersOutcomeReviews as reviews,
  headquartersProjectMetrics as metrics,
  headquartersProjects as projects,
  organizations,
  roles,
  rolePermissions,
  userRoles,
  userExtraPermissions,
  userManagedOrgs,
  users,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  headquartersOutcomePermission,
  headquartersOutcomeReviewPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import { headquartersOutcomeMemberScope } from "./headquarters-outcome.service"

const numericId = t.Numeric({ minimum: 1, maximum: 4294967295, multipleOf: 1 })
const outcomeParams = t.Object({ id: numericId, outcomeId: numericId })
const reviewParams = t.Object({ reviewId: numericId })
const submit = t.Object(
  {
    version: t.Integer({ minimum: 1 }),
    reviewerId: t.Optional(t.Integer({ minimum: 1, maximum: 4294967295 })),
  },
  { additionalProperties: false },
)
const decide = t.Object(
  {
    decision: t.Union([t.Literal("CONFIRMED"), t.Literal("RETURNED")]),
    reason: t.Optional(t.String({ maxLength: 500 })),
  },
  { additionalProperties: false },
)

const permissionsOf = (code: string, userId: number | typeof users.id = users.id) => sql`(
  exists (select 1 from ${userExtraPermissions} where ${userExtraPermissions.userId} = ${userId} and ${userExtraPermissions.permissionCode} = ${code})
  or exists (select 1 from ${userRoles} join ${roles} on ${roles.id} = ${userRoles.roleId}
    join ${rolePermissions} on ${rolePermissions.roleId} = ${roles.id}
    where ${userRoles.userId} = ${userId} and ${roles.status} = 'ACTIVE' and ${rolePermissions.permissionCode} = ${code})
)`
const actualReviewer = (ownerOrgId: number, creatorId: number, managerId: number | null) =>
  and(
    eq(users.status, "ACTIVE"),
    ne(users.id, creatorId),
    sql`exists (select 1 from ${organizations} where ${organizations.id} = ${users.orgId} and ${organizations.status} = 'ACTIVE' and ${organizations.code} <> 'unassigned')`,
    permissionsOf(headquartersViewPermission),
    permissionsOf(headquartersOutcomeReviewPermission),
    creatorId === managerId
      ? or(
          eq(users.orgId, ownerOrgId),
          sql`exists (select 1 from ${userManagedOrgs} where ${userManagedOrgs.userId} = ${users.id} and ${userManagedOrgs.orgId} = ${ownerOrgId})`,
        )
      : managerId
        ? eq(users.id, managerId)
        : sql`false`,
  )

export function createHeadquartersOutcomeReviewRoutes() {
  return new Elysia({ prefix: "/headquarters", tags: ["总部项目"] })
    .use(createAuthentication())
    .get(
      "/projects/:id/outcomes/:outcomeId/review",
      async ({ actor, params: { id, outcomeId } }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersOutcomePermission)
        const [row] = await db
          .select({
            orgId: projects.ownerOrgId,
            managerId: projects.managerId,
            projectStatus: projects.status,
            outcomeStatus: outcomes.status,
            version: outcomes.version,
          })
          .from(outcomes)
          .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
          .innerJoin(projects, eq(projects.id, metrics.projectId))
          .where(
            and(
              eq(projects.id, id),
              eq(outcomes.id, outcomeId),
              eq(outcomes.createdBy, actor.user.id),
              headquartersOutcomeMemberScope(actor.user.id),
            ),
          )
        if (!row) throw AppError.notFound("成果不可见")
        const history = await db
          .select({
            round: reviews.round,
            status: reviews.status,
            reason: reviews.reason,
            reviewerName: users.name,
            submittedAt: reviews.submittedAt,
            decidedAt: reviews.decidedAt,
            snapshot: reviews.snapshot,
          })
          .from(reviews)
          .innerJoin(users, eq(users.id, reviews.reviewerId))
          .where(eq(reviews.outcomeId, outcomeId))
          .orderBy(desc(reviews.round))
        const canSubmit =
          row.projectStatus === "EXECUTING" && ["DRAFT", "RETURNED"].includes(row.outcomeStatus)
        const candidates = canSubmit
          ? await db
              .select({ id: users.id, name: users.name })
              .from(users)
              .where(actualReviewer(row.orgId, actor.user.id, row.managerId))
              .orderBy(users.name, users.id)
          : []
        return ok({ canSubmit, version: row.version, history, candidates })
      },
      { auth: "active", params: outcomeParams },
    )
    .post(
      "/projects/:id/outcomes/:outcomeId/submit",
      async ({ actor, params: { id, outcomeId }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersOutcomePermission)
        const actorId = actor.user.id
        return ok(
          await db.transaction(async (tx) => {
            const [project] = await tx
              .select({
                status: projects.status,
                orgId: projects.ownerOrgId,
                managerId: projects.managerId,
              })
              .from(projects)
              .where(and(eq(projects.id, id), headquartersOutcomeMemberScope(actorId)))
              .for("update")
            if (!project) throw AppError.notFound("成果不可提交")
            const [item] = await tx
              .select({
                status: outcomes.status,
                version: outcomes.version,
                metricName: metrics.name,
                unit: metrics.unit,
                serviceDate: outcomes.serviceDate,
                sourceDescription: outcomes.sourceDescription,
                sourceKey: outcomes.sourceKey,
                replacesId: outcomes.replacesId,
                correctionReason: outcomes.correctionReason,
                quantity: outcomes.quantity,
                description: outcomes.description,
              })
              .from(outcomes)
              .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
              .where(
                and(
                  eq(metrics.projectId, id),
                  eq(outcomes.id, outcomeId),
                  eq(outcomes.createdBy, actorId),
                ),
              )
              .for("update")
            if (!item) throw AppError.notFound("成果不可提交")
            const { status, version, ...snapshot } = item
            if (
              project.status !== "EXECUTING" ||
              version !== body.version ||
              !["DRAFT", "RETURNED"].includes(status)
            )
              throw AppError.conflict("成果已变化或当前不可提交，请刷新")
            const reviewerId = actorId === project.managerId ? body.reviewerId : project.managerId
            if (!reviewerId || (body.reviewerId && body.reviewerId !== reviewerId))
              throw AppError.badRequest("请选择符合权限的独立确认人")
            const [reviewer] = await tx
              .select({ id: users.id })
              .from(users)
              .where(
                and(
                  eq(users.id, reviewerId),
                  actualReviewer(project.orgId, actorId, project.managerId),
                ),
              )
            if (!reviewer) throw AppError.badRequest("指定确认人不可用，请核对职责及授权")
            const [last] = await tx
              .select({ round: reviews.round })
              .from(reviews)
              .where(eq(reviews.outcomeId, outcomeId))
              .orderBy(desc(reviews.round))
              .limit(1)
            const now = new Date(),
              round = (last?.round ?? 0) + 1
            await tx
              .insert(reviews)
              .values({ outcomeId, round, reviewerId, snapshot, submittedAt: now })
            await tx
              .update(outcomes)
              .set({ status: "PENDING", version: version + 1 })
              .where(eq(outcomes.id, outcomeId))
            return { outcomeId, round, status: "PENDING" }
          }),
        )
      },
      { auth: "active", params: outcomeParams, body: submit },
    )
    .get(
      "/outcome-reviews",
      async ({ actor }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersOutcomeReviewPermission)
        const pending = await db
          .select({
            id: reviews.id,
            round: reviews.round,
            snapshot: reviews.snapshot,
            submittedAt: reviews.submittedAt,
            projectName: projects.name,
            authorName: users.name,
          })
          .from(reviews)
          .innerJoin(outcomes, eq(reviews.outcomeId, outcomes.id))
          .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
          .innerJoin(projects, eq(projects.id, metrics.projectId))
          .innerJoin(users, eq(users.id, outcomes.createdBy))
          .where(
            and(
              eq(reviews.reviewerId, actor.user.id),
              eq(reviews.status, "PENDING"),
              eq(outcomes.status, "PENDING"),
              eq(projects.status, "EXECUTING"),
              ne(outcomes.createdBy, actor.user.id),
              permissionsOf(headquartersViewPermission, actor.user.id),
              permissionsOf(headquartersOutcomeReviewPermission, actor.user.id),
              sql`exists(select 1 from ${organizations} where ${organizations.id} = ${actor.user.orgId} and ${organizations.status} = 'ACTIVE' and ${organizations.code} <> 'unassigned')`,
              sql`(${outcomes.createdBy} <> ${projects.managerId} and ${projects.managerId} = ${actor.user.id}
          or ${outcomes.createdBy} = ${projects.managerId} and (${projects.ownerOrgId} = ${actor.user.orgId}
            or exists(select 1 from ${userManagedOrgs} where ${userManagedOrgs.userId} = ${actor.user.id} and ${userManagedOrgs.orgId} = ${projects.ownerOrgId})))`,
            ),
          )
          .orderBy(desc(reviews.id))
          .limit(100)
        return ok(pending)
      },
      { auth: "active" },
    )
    .post(
      "/outcome-reviews/:reviewId/decision",
      async ({ actor, params: { reviewId }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersOutcomeReviewPermission)
        const actorId = actor.user.id,
          reason = body.reason?.trim() || null
        if (body.decision === "RETURNED" && !reason) throw AppError.badRequest("退回须填写原因")
        return ok(
          await db.transaction(async (tx) => {
            const [routing] = await tx
              .select({ projectId: metrics.projectId, outcomeId: reviews.outcomeId })
              .from(reviews)
              .innerJoin(outcomes, eq(outcomes.id, reviews.outcomeId))
              .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
              .where(and(eq(reviews.id, reviewId), eq(reviews.reviewerId, actorId)))
            if (!routing) throw AppError.notFound("待确认记录不存在")
            const [project] = await tx
              .select({
                status: projects.status,
                orgId: projects.ownerOrgId,
                managerId: projects.managerId,
              })
              .from(projects)
              .where(eq(projects.id, routing.projectId))
              .for("update")
            const [item] = await tx
              .select({
                creator: outcomes.createdBy,
                replacesId: outcomes.replacesId,
                status: outcomes.status,
                version: outcomes.version,
              })
              .from(outcomes)
              .where(eq(outcomes.id, routing.outcomeId))
              .for("update")
            const [review] = await tx
              .select({ status: reviews.status })
              .from(reviews)
              .where(eq(reviews.id, reviewId))
              .for("update")
            if (!project || !item || !review) throw AppError.notFound("待确认记录不存在")
            const [eligible] = await tx
              .select({ id: users.id })
              .from(users)
              .where(
                and(
                  eq(users.id, actorId),
                  actualReviewer(project.orgId, item.creator, project.managerId),
                ),
              )
            if (!eligible) throw AppError.notFound("待确认记录不存在")
            if (
              project.status !== "EXECUTING" ||
              item.status !== "PENDING" ||
              review.status !== "PENDING"
            )
              throw AppError.conflict("该轮已处理或项目已变化")
            if (body.decision === "CONFIRMED" && item.replacesId !== null) {
              const [prior] = await tx
                .select({ status: outcomes.status, version: outcomes.version })
                .from(outcomes)
                .where(eq(outcomes.id, item.replacesId))
                .for("update")
              if (!prior || prior.status !== "CONFIRMED")
                throw AppError.conflict("被替代版本不再有效，请核对更正链")
              await tx
                .update(outcomes)
                .set({ status: "SUPERSEDED", version: prior.version + 1 })
                .where(eq(outcomes.id, item.replacesId))
            }
            await tx
              .update(reviews)
              .set({ status: body.decision, reason, decidedAt: new Date() })
              .where(eq(reviews.id, reviewId))
            await tx
              .update(outcomes)
              .set({ status: body.decision, version: item.version + 1 })
              .where(eq(outcomes.id, routing.outcomeId))
            return { outcomeId: routing.outcomeId, status: body.decision }
          }),
        )
      },
      { auth: "active", params: reviewParams, body: decide },
    )
}
