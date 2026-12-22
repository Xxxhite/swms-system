import { and, eq, inArray, or } from "drizzle-orm"
import { db } from "@/db/index"
import {
  administrativeRegions,
  headquartersProjectTags as tags,
  headquartersProjects as projects,
} from "@/db/schema/index"
import type { Database } from "@/modules/identity/identity.repository"
import { AppError } from "@/utils/errors"

export interface HeadquartersDimensionsInput {
  version: number
  districtCode: string | null
  serviceFieldCode: string | null
  objectCodes: string[]
  brandCodes: string[]
}
const editable = (actorId: number, id: number) =>
  and(
    eq(projects.id, id),
    inArray(projects.status, ["DRAFT", "RETURNED", "PREPARING"]),
    or(eq(projects.directorId, actorId), eq(projects.managerId, actorId)),
  )

export class HeadquartersDimensionsRepository {
  constructor(private readonly database: Database = db) {}

  async get(actorId: number, id: number) {
    return this.database.transaction(
      async (tx) => {
        const [project] = await tx
          .select({
            id: projects.id,
            version: projects.version,
            districtCode: projects.districtCode,
            serviceFieldCode: projects.serviceFieldCode,
          })
          .from(projects)
          .where(editable(actorId, id))
        if (!project) throw AppError.notFound("可维护项目不存在")
        const rows = await tx.select().from(tags).where(eq(tags.projectId, id)).orderBy(tags.code)
        return {
          ...project,
          objectCodes: rows.filter((row) => row.kind === "OBJECT").map((row) => row.code),
          brandCodes: rows.filter((row) => row.kind === "BRAND").map((row) => row.code),
        }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    )
  }

  async update(actorId: number, id: number, input: HeadquartersDimensionsInput) {
    return this.database.transaction(async (tx) => {
      const [project] = await tx
        .select({ version: projects.version })
        .from(projects)
        .where(editable(actorId, id))
        .for("update")
      if (!project) throw AppError.notFound("可维护项目不存在")
      if (project.version !== input.version) throw AppError.conflict("项目维度已变化，请刷新")
      if (input.districtCode) {
        const [district] = await tx
          .select({ code: administrativeRegions.code })
          .from(administrativeRegions)
          .where(
            and(
              eq(administrativeRegions.code, input.districtCode),
              eq(administrativeRegions.enabled, true),
              eq(administrativeRegions.kind, "ADMIN"),
              eq(administrativeRegions.level, 3),
            ),
          )
        if (!district) throw AppError.badRequest("请选择有效区县")
      }
      await tx
        .update(projects)
        .set({
          districtCode: input.districtCode,
          serviceFieldCode: input.serviceFieldCode,
          version: project.version + 1,
        })
        .where(eq(projects.id, id))
      await tx.delete(tags).where(eq(tags.projectId, id))
      const rows = [
        ...input.objectCodes.map((code) => ({ projectId: id, kind: "OBJECT" as const, code })),
        ...input.brandCodes.map((code) => ({ projectId: id, kind: "BRAND" as const, code })),
      ]
      if (rows.length) await tx.insert(tags).values(rows)
      return { id, version: project.version + 1 }
    })
  }
}
