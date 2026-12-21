import { and, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"
import { t } from "elysia"
import {
  administrativeRegions as districts,
  headquartersProjectTags as tags,
  headquartersProjects as projects,
  users,
} from "@/db/schema"
import { db } from "@/db"
import { requirePermission, type Actor } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { decimalText, decimalUnits } from "@/utils/decimal"
import {
  headquartersAmountPermission,
  headquartersScopePermission,
  headquartersViewPermission,
} from "./headquarters-permissions"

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
function sumRows(rows: Iterable<Project>, showAmount: boolean) {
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
export async function projectDistribution(tx: Query, actor: Actor, query: HeadquartersReportQuery) {
  const { rows, maySeeAmount } = await reportPopulation(tx, actor, query)
  const selectedTags = rows.length
    ? await tx
        .select()
        .from(tags)
        .where(
          inArray(
            tags.projectId,
            rows.map((row) => row.id),
          ),
        )
    : []
  const byProject = new Map<number, { OBJECT: string[]; BRAND: string[] }>()
  for (const tag of selectedTags) {
    const group = byProject.get(tag.projectId) ?? { OBJECT: [], BRAND: [] }
    group[tag.kind].push(tag.code)
    byProject.set(tag.projectId, group)
  }
  const build = (labels: (row: Project) => [string, string][], population = rows) => {
    const groups = new Map<string, { name: string; rows: Project[] }>()
    for (const p of population)
      for (const [key, name] of labels(p)) {
        const group = groups.get(key) ?? { name, rows: [] }
        group.rows.push(p)
        groups.set(key, group)
      }
    return Array.from(groups, ([key, g]) => ({
      key,
      name: g.name,
      ...sumRows(g.rows, maySeeAmount),
    })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"))
  }
  const nullable = (value: string | number | null, name?: string | null): [string, string][] =>
    value === null ? [["", "待补录"]] : [[String(value), name ?? String(value)]]
  const signed = rows.filter((p) => p.signedOn !== null)
  return {
    total: sumRows(rows, maySeeAmount),
    signed: sumRows(signed, maySeeAmount),
    signedUnknown: rows.length - signed.length,
    maySeeAmount,
    groups: {
      sources: build((p) => nullable(p.sourceId)),
      districts: build((p) => nullable(p.districtCode, p.districtName)),
      fields: build((p) => nullable(p.serviceFieldCode)),
      objects: build((p) =>
        byProject.get(p.id)?.OBJECT.length
          ? byProject.get(p.id)!.OBJECT.flatMap((x) => nullable(x))
          : nullable(null),
      ),
      brands: build((p) =>
        byProject.get(p.id)?.BRAND.length
          ? byProject.get(p.id)!.BRAND.flatMap((x) => nullable(x))
          : nullable(null),
      ),
      signers: build((p) => nullable(p.signerId, p.signerName), signed),
      signedMonths: build((p) => nullable(p.signedOn?.slice(0, 7) ?? null)),
    },
  }
}
