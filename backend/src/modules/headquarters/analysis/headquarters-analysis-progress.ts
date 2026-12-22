import { and, count, eq, gte, inArray, lte, sum } from "drizzle-orm"
import { t } from "elysia"
import {
  headquartersOutcomes as outcomes,
  headquartersProjectMetrics as metrics,
  headquartersMetricTargets as targets,
  headquartersMetricStandards as standards,
} from "@/db/schema/index"
import { db } from "@/db/index"
import { headquartersReportQuery, reportPopulation } from "./headquarters-analysis.service"
import { decimalText, decimalUnits } from "@/utils/decimal"
import { AppError } from "@/utils/errors"
import type { Actor } from "@/utils/authorization"

export const headquartersProgressQuery = t.Object({
  ...headquartersReportQuery.properties,
  serviceFrom: t.Optional(t.String({ format: "date" })),
  serviceTo: t.Optional(t.String({ format: "date" })),
  managerId: t.Optional(t.Numeric({ minimum: 1, maximum: 4294967295, multipleOf: 1 })),
})
type Filters = typeof headquartersProgressQuery.static
type Query = Parameters<Parameters<typeof db.transaction>[0]>[0]
export async function headquartersProgress(tx: Query, actor: Actor, filters: Filters) {
  const { rows } = await reportPopulation(tx, actor, filters)
  if (filters.serviceFrom && filters.serviceTo && filters.serviceFrom > filters.serviceTo)
    throw AppError.badRequest("服务开始日期不能晚于结束日期")
  const projects = new Map(
    rows
      .filter((p) => filters.managerId === undefined || p.managerId === filters.managerId)
      .map((p) => [p.id, p]),
  )
  const matched = [...projects.keys()]
  if (!matched.length) return { quantitative: [], qualitative: [], unconfigured: [] }
  const confirmed = tx
    .select({
      metricId: outcomes.metricId,
      total: sum(outcomes.quantity).as("outcome_total"),
      factCount: count(outcomes.id).as("fact_count"),
    })
    .from(outcomes)
    .innerJoin(metrics, eq(metrics.id, outcomes.metricId))
    .where(
      and(
        eq(outcomes.status, "CONFIRMED"),
        inArray(metrics.projectId, matched),
        filters.serviceFrom ? gte(outcomes.serviceDate, filters.serviceFrom) : undefined,
        filters.serviceTo ? lte(outcomes.serviceDate, filters.serviceTo) : undefined,
      ),
    )
    .groupBy(outcomes.metricId)
    .as("report_effective_outcomes")
  const baseline = await tx
    .select({
      id: metrics.id,
      name: metrics.name,
      unit: metrics.unit,
      projectId: metrics.projectId,
      standardId: metrics.standardId,
      standardName: standards.name,
      kind: targets.kind,
      target: targets.quantity,
      criterion: targets.criterion,
      total: confirmed.total,
      factCount: confirmed.factCount,
    })
    .from(metrics)
    .leftJoin(targets, eq(targets.metricId, metrics.id))
    .leftJoin(standards, eq(standards.id, metrics.standardId))
    .leftJoin(confirmed, eq(confirmed.metricId, metrics.id))
    .where(inArray(metrics.projectId, matched))
    .orderBy(metrics.projectId, metrics.id)
  const quantitative = [],
    qualitative = [],
    unconfigured = []
  for (const row of baseline) {
    const common = {
      id: row.id,
      name: row.name,
      unit: row.unit,
      projectId: row.projectId,
      projectName: projects.get(row.projectId)!.name,
      standardId: row.standardId,
      standardName: row.standardName,
    }
    const facts = Number(row.factCount ?? 0)
    if (row.kind === "QUANTITATIVE" && row.target) {
      const target = decimalUnits(row.target, true),
        completed = decimalUnits(row.total ?? "0", false, 65)
      quantitative.push({
        ...common,
        target: row.target,
        completed: decimalText(completed),
        facts,
        shortfall: decimalText(target > completed ? target - completed : 0n),
        rate: decimalText((completed * 10000n + target / 2n) / target),
      })
    } else if (row.kind === "QUALITATIVE" && row.criterion) {
      qualitative.push({ ...common, criterion: row.criterion, facts })
    } else {
      unconfigured.push(common)
    }
  }
  return { quantitative, qualitative, unconfigured }
}
