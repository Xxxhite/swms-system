import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"
import {
  headquartersProjects as projects,
  headquartersProjectMembers as members,
  headquartersProjectPlans as plans,
  headquartersProjectMetrics as metrics,
  headquartersOutcomes as outcomes,
  headquartersMaterials as materials,
  headquartersMaterialFiles as files,
  headquartersInstallments as installments,
  headquartersReceipts as receipts,
  users,
} from "@/db/schema/index"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import type { HeadquartersQuery } from "./headquarters.validation"
import { utc8BusinessDate } from "../finance/headquarters-receivable-aging"
import {
  headquartersAmountPermission,
  headquartersReceivableViewPermission,
  headquartersOutcomePermission,
  headquartersPlanPermission,
  headquartersMaterialManagePermission,
  headquartersMaterialCheckPermission,
} from "../shared/headquarters-permissions"

const states = {
  delivery: ["PLAN_PENDING", "OUTCOME_DRAFT", "OUTCOME_RETURNED", "OUTCOME_PENDING"],
  closure: ["MATERIAL_MISSING", "MATERIAL_UNCHECKED", "MATERIAL_RETURNED", "CLOSURE_PENDING"],
  finance: ["OVERDUE", "UNSETTLED", "NO_SCHEDULE"],
}
const postInitiation = [
  "PREPARING",
  "EXECUTING",
  "CLOSURE_PENDING",
  "ARCHIVED",
  "TERMINATION_PENDING",
  "TERMINATED",
] as const

/** These filters narrow the existing ledger population. They mirror each detail endpoint's
 * authority and only inspect the original active rows; no data is exposed for inaccessible work. */
export function workspaceConditions(actor: Actor, query: HeadquartersQuery): SQL | undefined {
  const { workstage: stage, workState, materialOwner } = query
  if (!stage) {
    if (workState || materialOwner) throw AppError.badRequest("请指定工作分区")
    return
  }
  if (workState && !states[stage].includes(workState))
    throw AppError.badRequest("处理状态不属于当前工作分区")
  if (materialOwner && stage !== "closure")
    throw AppError.badRequest("仅履约工作区支持材料责任人员")
  const id = actor.user.id
  const permission = (code: string) => actor.profile.permissions.includes(code)
  const assigned = or(eq(projects.directorId, id), eq(projects.managerId, id))
  const member = sql`exists (select 1 from ${members} where ${members.projectId}=${projects.id} and ${members.userId}=${id})`
  const managed = actor.profile.managedOrgIds.length
    ? inArray(projects.ownerOrgId, actor.profile.managedOrgIds)
    : sql`false`
  const stageStatus = inArray(
    projects.status,
    stage === "closure" ? [...postInitiation.slice(1)] : [...postInitiation],
  )
  let stateFilter: SQL | undefined
  let scope: SQL | undefined
  if (stage === "delivery") {
    if (workState === "PLAN_PENDING") {
      stateFilter = permission(headquartersPlanPermission)
        ? and(
            eq(projects.managerId, id),
            eq(projects.status, "PREPARING"),
            sql`not exists (select 1 from ${plans} where ${plans.projectId}=${projects.id} and ${plans.confirmedAt} is not null)`,
          )
        : sql`false`
    } else if (workState?.startsWith("OUTCOME_")) {
      const status = workState.slice("OUTCOME_".length)
      stateFilter = permission(headquartersOutcomePermission)
        ? and(
            or(eq(projects.managerId, id), member),
            sql`exists (
          select 1 from ${outcomes} join ${metrics} on ${metrics.id}=${outcomes.metricId}
          where ${metrics.projectId}=${projects.id} and ${outcomes.createdBy}=${id} and ${outcomes.status}=${status})`,
          )
        : sql`false`
    }
  } else if (stage === "closure") {
    const operator =
      permission(headquartersMaterialManagePermission) ||
      permission(headquartersMaterialCheckPermission)
        ? or(eq(projects.managerId, id), managed)
        : sql`false`
    const visibleMaterial = or(operator, and(or(assigned, member), eq(materials.responsibleId, id)))
    const responsible = alias(users, "workspace_material_responsible")
    if (materialOwner || workState?.startsWith("MATERIAL_")) {
      const fileCondition =
        workState === "MATERIAL_MISSING"
          ? sql`${files.id} is null and ${materials.required}=true`
          : workState === "MATERIAL_UNCHECKED"
            ? sql`${files.id} is not null and ${files.reviewStatus} is null`
            : workState === "MATERIAL_RETURNED"
              ? eq(files.reviewStatus, "RETURNED")
              : undefined
      stateFilter = sql`exists (select 1 from ${materials}
        join ${users} as ${sql.identifier("workspace_material_responsible")} on ${responsible.id}=${materials.responsibleId}
        left join ${files} on ${files.materialId}=${materials.id} and ${files.revision}=${materials.currentRevision}
        where ${and(
          eq(materials.projectId, projects.id),
          visibleMaterial,
          fileCondition,
          materialOwner ? sql`locate(${materialOwner},${responsible.name})>0` : undefined,
        )})`
    }
    if (workState === "CLOSURE_PENDING")
      stateFilter = and(stateFilter, eq(projects.status, "CLOSURE_PENDING"))
  } else {
    requirePermission(actor, headquartersAmountPermission)
    requirePermission(actor, headquartersReceivableViewPermission)
    // Finance detail allows assigned director/manager or an explicit managed organization; never mere participation.
    scope = or(assigned, managed)
    const i = alias(installments, "workspace_installment")
    const r = alias(receipts, "workspace_receipt")
    const paidForInstallment = sql`(select coalesce(sum(${r.amount}),0) from ${receipts} as ${sql.identifier("workspace_receipt")} where ${r.installmentId}=${i.id} and ${r.status}='EFFECTIVE')`
    if (workState === "OVERDUE")
      stateFilter = sql`exists(select 1 from ${installments} as ${sql.identifier("workspace_installment")} where ${i.projectId}=${projects.id} and ${i.active}=true and ${i.dueDate}<${utc8BusinessDate()} and ${i.amount}>${paidForInstallment})`
    else if (workState === "NO_SCHEDULE")
      stateFilter = sql`not exists(select 1 from ${installments} where ${installments.projectId}=${projects.id} and ${installments.active}=true)`
    else if (workState === "UNSETTLED")
      stateFilter = sql`coalesce(${projects.effectiveReceivable},${projects.contractAmount}) >
        (select coalesce(sum(${receipts.amount}),0) from ${receipts} join ${installments} on ${installments.id}=${receipts.installmentId} where ${installments.projectId}=${projects.id} and ${receipts.status}='EFFECTIVE')`
  }
  return and(stageStatus, scope, stateFilter)
}
