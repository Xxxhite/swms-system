import { and, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"
import { t } from "elysia"
import {
  administrativeRegions as districts,
  headquartersProjectTags as tags,
  headquartersProjects as projects,
  users,
} from "@/db/schema/index"
import { db } from "@/db/index"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { decimalText, decimalUnits } from "@/utils/decimal"
import {
  headquartersAmountPermission,
  headquartersScopePermission,
  headquartersViewPermission,
} from "../shared/headquarters-permissions"

const city = alias(districts, "headquarters_report_city")
const signer = alias(users, "headquarters_report_signer")
const idFilter = t.Numeric({ minimum: 1, maximum: 4294967295, multipleOf: 1 })
const codeFilter = t.String({ minLength: 1, maxLength: 100 })
export const headquartersReportQuery = t.Object({
  projectId: t.Optional(idFilter),
  keyword: t.Optional(t.String({ maxLength: 150 })),
  sourceId: t.Optional(idFilter),
  regionCode: t.Optional(codeFilter),
  serviceFieldCode: t.Optional(codeFilter),
  objectCode: t.Optional(codeFilter),
  brandCode: t.Optional(codeFilter),
  signerId: t.Optional(idFilter),
  signedFrom: t.Optional(t.String({ format: "date" })),
  signedTo: t.Optional(t.String({ format: "date" })),
})
export type HeadquartersReportQuery = typeof headquartersReportQuery.static
type Query = Parameters<Parameters<typeof db.transaction>[0]>[0]
export function headquartersReportGate(actor: Actor) {
  requirePermission(actor, "analysis:view")
  requirePermission(actor, "analysis:report:view")
  requirePermission(actor, headquartersViewPermission)
}
export function headquartersReportScope(actor: Actor) {
  const managed = actor.profile.permissions.includes(headquartersScopePermission)
    ? actor.profile.managedOrgIds
    : []
  return or(
    eq(projects.directorId, actor.user.id),
    eq(projects.managerId, actor.user.id),
    managed.length ? inArray(projects.ownerOrgId, managed) : undefined,
  )
}
export async function reportPopulation(tx: Query, actor: Actor, q: HeadquartersReportQuery) {
  headquartersReportGate(actor)
  if (q.signedFrom && q.signedTo && q.signedFrom > q.signedTo)
    throw AppError.badRequest("签约起始日期不能晚于结束日期")
  const maySeeAmount = actor.profile.permissions.includes(headquartersAmountPermission)
  const keyword = q.keyword?.trim()
  const hasTag = (kind: "OBJECT" | "BRAND", code: string) => sql`exists (
    select 1 from ${tags} where ${tags.projectId} = ${projects.id} and ${tags.kind} = ${kind} and ${tags.code} = ${code}
  )`
  const rows = await tx
    .select({
      id: projects.id,
      name: projects.name,
      code: projects.code,
      status: projects.status,
      sourceId: projects.sourceId,
      districtCode: projects.districtCode,
      districtName: districts.name,
      serviceFieldCode: projects.serviceFieldCode,
      signerId: projects.signerId,
      signerName: signer.name,
      signedOn: projects.signedOn,
      managerId: projects.managerId,
      contractAmount: maySeeAmount ? projects.contractAmount : sql<null>`null`,
    })
    .from(projects)
    .leftJoin(districts, eq(districts.code, projects.districtCode))
    .leftJoin(city, eq(city.code, districts.parentCode))
    .leftJoin(signer, eq(signer.id, projects.signerId))
    .where(
      and(
        headquartersReportScope(actor),
        q.projectId !== undefined ? eq(projects.id, q.projectId) : undefined,
        or(
          isNull(projects.status),
          inArray(projects.status, [
            "PREPARING",
            "EXECUTING",
            "CLOSURE_PENDING",
            "ARCHIVED",
            "TERMINATION_PENDING",
            "TERMINATED",
          ]),
        ),
        keyword
          ? or(
              sql`locate(${keyword},${projects.code}) > 0`,
              sql`locate(${keyword},${projects.name}) > 0`,
            )
          : undefined,
        q.sourceId !== undefined ? eq(projects.sourceId, q.sourceId) : undefined,
        q.regionCode
          ? or(
              eq(projects.districtCode, q.regionCode),
              eq(districts.parentCode, q.regionCode),
              eq(city.parentCode, q.regionCode),
            )
          : undefined,
        q.serviceFieldCode ? eq(projects.serviceFieldCode, q.serviceFieldCode) : undefined,
        q.objectCode ? hasTag("OBJECT", q.objectCode) : undefined,
        q.brandCode ? hasTag("BRAND", q.brandCode) : undefined,
        q.signerId !== undefined ? eq(projects.signerId, q.signerId) : undefined,
        q.signedFrom ? gte(projects.signedOn, q.signedFrom) : undefined,
        q.signedTo ? lte(projects.signedOn, q.signedTo) : undefined,
      ),
    )
    .orderBy(projects.id)
  return { rows, maySeeAmount }
}
type Project = Awaited<ReturnType<typeof reportPopulation>>["rows"][number]

export const reportDimension = t.Union([
  t.Literal("sources"),
  t.Literal("districts"),
  t.Literal("fields"),
  t.Literal("objects"),
  t.Literal("brands"),
  t.Literal("signers"),
  t.Literal("signedMonths"),
])
type Dimension = typeof reportDimension.static
export const distributionDetailsQuery = t.Object({
  ...headquartersReportQuery.properties,
  dimension: t.Optional(reportDimension),
  groupKey: t.Optional(t.String({ maxLength: 100 })),
  page: t.Optional(t.Numeric({ minimum: 1, maximum: 10000, multipleOf: 1 })),
})
type Detail = typeof distributionDetailsQuery.static
function summarize(rows: Iterable<Project>, showAmount: boolean) {
  const projects = new Map<number, Project>()
  for (const row of rows) projects.set(row.id, row)
  let amount = 0n,
    known = 0
  if (showAmount)
    for (const p of projects.values())
      if (p.contractAmount !== null) {
        amount += decimalUnits(p.contractAmount, false, 12)
        known++
      }
  return {
    count: projects.size,
    amount: showAmount && known ? decimalText(amount) : null,
    amountKnown: showAmount ? known : null,
  }
}
const nullable = (value: string | number | null, name?: string | null): [string, string][] =>
  value === null ? [["", "待补录"]] : [[String(value), name ?? String(value)]]
const noTags: { OBJECT: string[]; BRAND: string[] } = { OBJECT: [], BRAND: [] }
async function withMemberships(tx: Query, actor: Actor, query: HeadquartersReportQuery) {
  const { rows, maySeeAmount } = await reportPopulation(tx, actor, query)
  const selectedTags = rows.length
    ? await tx
        .select()
        .from(tags)
        .where(
          inArray(
            tags.projectId,
            rows.map((r) => r.id),
          ),
        )
    : []
  const byProject = new Map<number, typeof noTags>()
  for (const tag of selectedTags) {
    const group = byProject.get(tag.projectId) ?? { OBJECT: [], BRAND: [] }
    group[tag.kind].push(tag.code)
    byProject.set(tag.projectId, group)
  }
  return { rows, maySeeAmount, byProject }
}
function classify(p: Project, d: Dimension, tags: typeof noTags) {
  switch (d) {
    case "sources":
      return nullable(p.sourceId)
    case "districts":
      return nullable(p.districtCode, p.districtName)
    case "fields":
      return nullable(p.serviceFieldCode)
    case "objects":
      return tags.OBJECT.length ? tags.OBJECT.flatMap((x) => nullable(x)) : nullable(null)
    case "brands":
      return tags.BRAND.length ? tags.BRAND.flatMap((x) => nullable(x)) : nullable(null)
    case "signers":
      return p.signedOn ? nullable(p.signerId, p.signerName) : []
    case "signedMonths":
      return nullable(p.signedOn?.slice(0, 7) ?? null)
  }
}
export async function projectDistribution(tx: Query, actor: Actor, query: HeadquartersReportQuery) {
  const { rows, maySeeAmount, byProject } = await withMemberships(tx, actor, query)
  const group = (dimension: Dimension) => {
    const groups = new Map<string, { name: string; rows: Project[] }>()
    for (const p of rows)
      for (const [key, name] of classify(p, dimension, byProject.get(p.id) ?? noTags)) {
        const g = groups.get(key) ?? { name, rows: [] }
        g.rows.push(p)
        groups.set(key, g)
      }
    return Array.from(groups, ([key, g]) => ({
      key,
      name: g.name,
      ...summarize(g.rows, maySeeAmount),
    })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"))
  }
  const signed = rows.filter((r) => r.signedOn !== null)
  return {
    total: summarize(rows, maySeeAmount),
    signed: summarize(signed, maySeeAmount),
    signedUnknown: rows.length - signed.length,
    maySeeAmount,
    groups: {
      sources: group("sources"),
      districts: group("districts"),
      fields: group("fields"),
      objects: group("objects"),
      brands: group("brands"),
      signers: group("signers"),
      signedMonths: group("signedMonths"),
    },
  }
}
export async function distributionDetails(
  tx: Query,
  actor: Actor,
  query: Detail,
  exporting = false,
) {
  const { rows, maySeeAmount, byProject } = await withMemberships(tx, actor, query)
  if ((query.dimension === undefined) !== (query.groupKey === undefined))
    throw AppError.badRequest("下钻需同时指定统计维度及分组值")
  const selected =
    query.dimension === undefined
      ? rows
      : rows.filter((p) =>
          classify(p, query.dimension!, byProject.get(p.id) ?? noTags).some(
            ([key]) => key === query.groupKey,
          ),
        )
  const page = query.page ?? 1
  const items = exporting ? selected : selected.slice((page - 1) * 25, page * 25)
  return {
    total: summarize(selected, maySeeAmount),
    page,
    pageSize: 25,
    maySeeAmount,
    rows: items.map((r) => {
      const t = byProject.get(r.id) ?? noTags
      return {
        id: r.id,
        name: r.name,
        code: r.code,
        sourceId: r.sourceId,
        districtName: r.districtName,
        districtCode: r.districtCode,
        serviceFieldCode: r.serviceFieldCode,
        objectCodes: t.OBJECT,
        brandCodes: t.BRAND,
        signerName: r.signerName,
        signerId: r.signerId,
        signedOn: r.signedOn,
        status: r.status,
        ...(maySeeAmount ? { amount: r.contractAmount } : {}),
      }
    }),
  }
}
