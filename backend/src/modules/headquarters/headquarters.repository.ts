import { and, count, desc, eq, inArray, isNotNull, isNull, lte, gte, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/mysql-core"
import { db } from "@/db"
import {
  administrativeRegions,
  headquartersProjects as projects,
  organizations,
  users,
} from "@/db/schema"
import type { Database } from "@/modules/identity/identity.repository"
import type { HeadquartersQuery } from "./headquarters.validation"

const director = alias(users, "project_director")
const manager = alias(users, "project_manager")
const city = alias(administrativeRegions, "project_city")

export class HeadquartersRepository {
  constructor(private readonly database: Database = db) {}

  async list(actorId: number, managedOrgIds: number[], query: HeadquartersQuery) {
    const { page = 1, pageSize = 20, category, regionCode, status, dateFrom, dateTo } = query
    const keyword = query.keyword?.trim()
    const owner = query.owner?.trim()
    const where = and(
      or(
        eq(projects.directorId, actorId),
        eq(projects.managerId, actorId),
        managedOrgIds.length ? inArray(projects.ownerOrgId, managedOrgIds) : undefined,
      ),
      keyword
        ? or(
            sql`locate(${keyword}, ${projects.code}) > 0`,
            sql`locate(${keyword}, ${projects.name}) > 0`,
          )
        : undefined,
      category ? eq(projects.category, category) : undefined,
      owner
        ? or(
            sql`locate(${owner}, ${director.name}) > 0`,
            sql`locate(${owner}, ${manager.name}) > 0`,
          )
        : undefined,
      regionCode
        ? or(
            eq(projects.districtCode, regionCode),
            eq(administrativeRegions.parentCode, regionCode),
            eq(city.parentCode, regionCode),
          )
        : undefined,
      status === "UNFILLED"
        ? isNull(projects.status)
        : status
          ? eq(projects.status, status)
          : undefined,
      dateFrom || dateTo
        ? and(isNotNull(projects.startDate), isNotNull(projects.endDate))
        : undefined,
      dateFrom ? gte(projects.endDate, dateFrom) : undefined,
      dateTo ? lte(projects.startDate, dateTo) : undefined,
    )
    return this.database.transaction(
      async (tx) => {
        const matching = tx.$with("visible_headquarters_projects").as(
          tx
            .select({
              id: projects.id,
              code: projects.code,
              name: projects.name,
              category: projects.category,
              orgName: sql<string | null>`${organizations.name}`.as("org_name"),
              directorName: sql<string | null>`${director.name}`.as("director_name"),
              managerName: sql<string | null>`${manager.name}`.as("manager_name"),
              districtName: sql<string | null>`${administrativeRegions.name}`.as("district_name"),
              startDate: projects.startDate,
              endDate: projects.endDate,
              status: projects.status,
              updatedAt: projects.updatedAt,
            })
            .from(projects)
            .leftJoin(director, eq(director.id, projects.directorId))
            .leftJoin(manager, eq(manager.id, projects.managerId))
            .leftJoin(organizations, eq(organizations.id, projects.ownerOrgId))
            .leftJoin(administrativeRegions, eq(administrativeRegions.code, projects.districtCode))
            .leftJoin(city, eq(city.code, administrativeRegions.parentCode))
            .where(where),
        )
        const [result] = await tx.with(matching).select({ total: count() }).from(matching)
        const list = await tx
          .with(matching)
          .select()
          .from(matching)
          .orderBy(desc(matching.updatedAt), desc(matching.id))
          .limit(pageSize)
          .offset((page - 1) * pageSize)
        return { list, total: result?.total ?? 0, page, pageSize }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    )
  }
}
