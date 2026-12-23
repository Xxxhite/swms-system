import { resolve } from "node:path"
import { and, eq, or, sql } from "drizzle-orm"
import { db } from "@/db/index"
import {
  headquartersMaterials as materials,
  headquartersMaterialFiles as files,
  headquartersProjects as projects,
  headquartersProjectMembers as members,
  userManagedOrgs,
  users,
} from "@/db/schema/index"
import { type Actor } from "@/utils/authorization"
import { env } from "@/utils/env"
import {
  headquartersMaterialCheckPermission,
  headquartersMaterialManagePermission,
} from "../shared/headquarters-permissions"

export const projectFields = {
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

export const currentFile = and(
  eq(materials.id, files.materialId),
  eq(materials.currentRevision, files.revision),
)

export const isParticipant = (p: Workspace, userId: number) =>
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
