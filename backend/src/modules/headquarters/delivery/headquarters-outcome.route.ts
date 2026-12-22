import { and, desc, eq, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { db } from "@/db/index"
import {
  headquartersMetricTargets as targets,
  headquartersOutcomes as outcomes,
  headquartersProjectMembers as members,
  headquartersProjectMetrics as metrics,
  headquartersProjectPlans as plans,
  headquartersProjects as projects,
} from "@/db/schema/index"
import { createAuthentication } from "@/plugins/auth"
import { requirePermission } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { ok } from "@/utils/response"
import {
  headquartersOutcomePermission,
  headquartersPlanPermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"
import { headquartersId } from "../project/headquarters.validation"
import { headquartersPlanVersion } from "./headquarters-plan.validation"

const input = t.Object(
  {
    metricId: t.Integer({ minimum: 1, maximum: 4294967295 }),
    serviceDate: t.String({ format: "date" }),
    sourceDescription: t.String({ minLength: 1, maxLength: 500 }),
    quantity: t.Optional(t.String({ maxLength: 13 })),
    description: t.Optional(t.String({ maxLength: 4000 })),
    sourceKey: t.String({ minLength: 1, maxLength: 64 }),
    requestKey: t.String({ minLength: 16, maxLength: 64, pattern: "^[a-zA-Z0-9_-]+$" }),
  },
  { additionalProperties: false },
)

function outcomeValues(
  kind: "QUANTITATIVE" | "QUALITATIVE",
  body: { quantity?: string; description?: string },
) {
  const description = body.description?.trim()
  const quantity = body.quantity
  if (kind === "QUANTITATIVE") {
    if (
      body.description !== undefined ||
      quantity === undefined ||
      !/^(?:0|[1-9][0-9]{0,9})(?:[.][0-9]{1,2})?$/.test(quantity)
    )
      throw AppError.badRequest("定量成果须填写非负数量，最多两位小数")
  } else if (!description || quantity !== undefined)
    throw AppError.badRequest("定性成果须填写事实描述")
  return { quantity: quantity ?? null, description: description ?? null }
}

export const headquartersOutcomeMemberScope = (actorId: number) => sql`
  (${projects.managerId} = ${actorId} or exists (
    select 1 from ${members} where ${members.projectId} = ${projects.id} and ${members.userId} = ${actorId}
  ))`

export function createHeadquartersOutcomeRoutes() {
  return new Elysia({ prefix: "/headquarters/projects", tags: ["总部项目"] })
    .use(createAuthentication())
    .post(
      "/:id/start",
      async ({ actor, params: { id }, body: { version } }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersPlanPermission)
        return ok(
          await db.transaction(async (tx) => {
            const [project] = await tx
              .select({
                status: projects.status,
                version: projects.version,
                start: projects.startDate,
                end: projects.endDate,
              })
              .from(projects)
              .where(and(eq(projects.id, id), eq(projects.managerId, actor.user.id)))
              .for("update")
            if (!project) throw AppError.notFound("可启动的项目不存在")
            if (project.version !== version || project.status !== "PREPARING")
              throw AppError.conflict("项目已变化或不处于筹备状态，请刷新")
            const [plan] = await tx
              .select({ confirmedAt: plans.confirmedAt })
              .from(plans)
              .where(eq(plans.projectId, id))
            const readiness = await tx
              .select({ id: metrics.id, targetId: targets.metricId })
              .from(metrics)
              .leftJoin(targets, eq(metrics.id, targets.metricId))
              .where(eq(metrics.projectId, id))
            if (
              !project.start ||
              !project.end ||
              project.start > project.end ||
              !plan?.confirmedAt ||
              readiness.length === 0 ||
              readiness.some((row) => row.targetId === null)
            )
              throw AppError.badRequest(
                "启动前须确定服务周期、确认计划基线，并为至少一项指标填写全部指标目标",
              )
            await tx
              .update(projects)
              .set({ status: "EXECUTING", version: version + 1 })
              .where(eq(projects.id, id))
            return { id, version: version + 1, status: "EXECUTING" }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: headquartersPlanVersion },
    )
    .get(
      "/:id/outcomes",
      async ({ actor, params: { id } }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersOutcomePermission)
        const actorId = actor.user.id
        const [project] = await db
          .select({
            status: projects.status,
            startDate: projects.startDate,
            endDate: projects.endDate,
          })
          .from(projects)
          .where(and(eq(projects.id, id), headquartersOutcomeMemberScope(actorId)))
        if (!project) throw AppError.notFound("可登记成果的项目不存在")
        const rows = await db
          .select({
            id: outcomes.id,
            metricId: outcomes.metricId,
            version: outcomes.version,
            metricName: metrics.name,
            unit: metrics.unit,
            serviceDate: outcomes.serviceDate,
            quantity: outcomes.quantity,
            description: outcomes.description,
            sourceDescription: outcomes.sourceDescription,
            sourceKey: outcomes.sourceKey,
            replacesId: outcomes.replacesId,
            correctionReason: outcomes.correctionReason,
            status: outcomes.status,
          })
          .from(outcomes)
          .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
          .where(and(eq(metrics.projectId, id), eq(outcomes.createdBy, actorId)))
          .orderBy(desc(outcomes.id))
          .limit(100)
        const options =
          project.status === "EXECUTING"
            ? await db
                .select({
                  id: metrics.id,
                  name: metrics.name,
                  unit: metrics.unit,
                  kind: targets.kind,
                })
                .from(metrics)
                .innerJoin(targets, eq(metrics.id, targets.metricId))
                .where(eq(metrics.projectId, id))
            : []
        return ok({ ...project, canCreate: project.status === "EXECUTING", rows, options })
      },
      { auth: "active", params: headquartersId },
    )
    .post(
      "/:id/outcomes",
      async ({ actor, params: { id }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersOutcomePermission)
        const actorId = actor.user.id
        const sourceDescription = body.sourceDescription.trim()
        const sourceKey = body.sourceKey.trim().toLowerCase()
        if (!/^[a-z0-9][a-z0-9_.:-]*$/.test(sourceKey))
          throw AppError.badRequest("来源标识须为稳定记录编号，仅可用字母、数字与 . _ : -")
        if (!sourceDescription) throw AppError.badRequest("请输入成果来源依据")
        return ok(
          await db.transaction(async (tx) => {
            const [project] = await tx
              .select({
                status: projects.status,
                start: projects.startDate,
                end: projects.endDate,
              })
              .from(projects)
              .where(and(eq(projects.id, id), headquartersOutcomeMemberScope(actorId)))
              .for("update")
            if (!project) throw AppError.notFound("可登记成果的项目不存在")
            if (project.status !== "EXECUTING") throw AppError.conflict("仅执行中的项目可登记成果")
            if (
              !project.start ||
              !project.end ||
              body.serviceDate < project.start ||
              body.serviceDate > project.end
            )
              throw AppError.badRequest("服务日期须在项目服务周期内")
            const [metric] = await tx
              .select({ kind: targets.kind })
              .from(metrics)
              .innerJoin(targets, eq(metrics.id, targets.metricId))
              .where(and(eq(metrics.id, body.metricId), eq(metrics.projectId, id)))
            if (!metric) throw AppError.notFound("项目指标不存在")
            const values = outcomeValues(metric.kind, body)
            const [duplicateSource] = await tx
              .select({ id: outcomes.id })
              .from(outcomes)
              .where(and(eq(outcomes.metricId, body.metricId), eq(outcomes.sourceKey, sourceKey)))
              .for("update")
            if (duplicateSource) throw AppError.conflict("此原指标已登记同一来源，请核对原成果")
            const [existing] = await tx
              .select({ id: outcomes.id })
              .from(outcomes)
              .where(and(eq(outcomes.createdBy, actorId), eq(outcomes.requestKey, body.requestKey)))
            if (existing) throw AppError.conflict("该登记请求已处理，请刷新列表确认")
            const [created] = await tx
              .insert(outcomes)
              .values({
                metricId: body.metricId,
                createdBy: actorId,
                serviceDate: body.serviceDate,
                sourceDescription,
                requestKey: body.requestKey,
                sourceKey,
                ...values,
              })
              .$returningId()
            return { id: created!.id, status: "DRAFT" }
          }),
        )
      },
      { auth: "active", params: headquartersId, body: input },
    )

    .patch(
      "/:id/outcomes/:outcomeId",
      async ({ actor, params: { id, outcomeId }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersOutcomePermission)
        const actorId = actor.user.id
        const sourceDescription = body.sourceDescription.trim()
        if (!sourceDescription) throw AppError.badRequest("请输入成果来源依据")
        return ok(
          await db.transaction(async (tx) => {
            const [project] = await tx
              .select({ status: projects.status, start: projects.startDate, end: projects.endDate })
              .from(projects)
              .where(and(eq(projects.id, id), headquartersOutcomeMemberScope(actorId)))
              .for("update")
            if (!project) throw AppError.notFound("成果不存在")
            const [item] = await tx
              .select({ status: outcomes.status, version: outcomes.version, kind: targets.kind })
              .from(outcomes)
              .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
              .innerJoin(targets, eq(targets.metricId, metrics.id))
              .where(
                and(
                  eq(metrics.projectId, id),
                  eq(outcomes.id, outcomeId),
                  eq(outcomes.createdBy, actorId),
                ),
              )
              .for("update")
            if (!item) throw AppError.notFound("成果不存在")
            if (
              project.status !== "EXECUTING" ||
              item.version !== body.version ||
              !["DRAFT", "RETURNED"].includes(item.status)
            )
              throw AppError.conflict("成果已变化，或当前不可编辑")
            if (
              !project.start ||
              !project.end ||
              body.serviceDate < project.start ||
              body.serviceDate > project.end
            )
              throw AppError.badRequest("服务日期须在项目服务周期内")
            const values = outcomeValues(item.kind, body)
            await tx
              .update(outcomes)
              .set({
                serviceDate: body.serviceDate,
                sourceDescription,
                ...values,
                version: item.version + 1,
              })
              .where(eq(outcomes.id, outcomeId))
            return { id: outcomeId, version: item.version + 1 }
          }),
        )
      },
      {
        auth: "active",
        params: t.Object({
          id: headquartersId.properties.id,
          outcomeId: headquartersId.properties.id,
        }),
        body: t.Object(
          {
            version: t.Integer({ minimum: 1 }),
            serviceDate: input.properties.serviceDate,
            sourceDescription: input.properties.sourceDescription,
            quantity: input.properties.quantity,
            description: input.properties.description,
          },
          { additionalProperties: false },
        ),
      },
    )

    .post(
      "/:id/outcomes/:outcomeId/correction",
      async ({ actor, params: { id, outcomeId }, body }) => {
        requirePermission(actor, headquartersViewPermission)
        requirePermission(actor, headquartersOutcomePermission)
        const actorId = actor.user.id
        const reason = body.reason.trim()
        if (!reason) throw AppError.badRequest("请输入更正原因")
        return ok(
          await db.transaction(async (tx) => {
            const [project] = await tx
              .select({ status: projects.status })
              .from(projects)
              .where(and(eq(projects.id, id), headquartersOutcomeMemberScope(actorId)))
              .for("update")
            if (!project) throw AppError.notFound("可更正成果不存在")
            const [prior] = await tx
              .select({
                status: outcomes.status,
                version: outcomes.version,
                metricId: outcomes.metricId,
                serviceDate: outcomes.serviceDate,
                sourceDescription: outcomes.sourceDescription,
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
            if (!prior) throw AppError.notFound("可更正成果不存在")
            if (
              project.status !== "EXECUTING" ||
              prior.status !== "CONFIRMED" ||
              prior.version !== body.version
            )
              throw AppError.conflict("仅可更正当前有效版本，请刷新")
            const [replacement] = await tx
              .select({ id: outcomes.id })
              .from(outcomes)
              .where(eq(outcomes.replacesId, outcomeId))
            if (replacement) throw AppError.conflict("已有更正版本，请在该版本继续处理")
            const [row] = await tx
              .insert(outcomes)
              .values({
                metricId: prior.metricId,
                createdBy: actorId,
                serviceDate: prior.serviceDate,
                sourceDescription: prior.sourceDescription,
                quantity: prior.quantity,
                description: prior.description,
                replacesId: outcomeId,
                correctionReason: reason,
                requestKey: crypto.randomUUID(),
              })
              .$returningId()
            return { id: row!.id, status: "DRAFT", replacesId: outcomeId }
          }),
        )
      },
      {
        auth: "active",
        params: t.Object({
          id: headquartersId.properties.id,
          outcomeId: headquartersId.properties.id,
        }),
        body: t.Object(
          {
            version: t.Integer({ minimum: 1 }),
            reason: t.String({ minLength: 1, maxLength: 500 }),
          },
          { additionalProperties: false },
        ),
      },
    )
}
