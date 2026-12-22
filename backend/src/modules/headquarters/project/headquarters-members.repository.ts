import { and, eq, inArray, or } from "drizzle-orm"
import { db } from "@/db/index"
import {
  headquartersProjectMembers as members,
  headquartersProjects as projects,
  organizations,
  users,
} from "@/db/schema/index"
import type { Database } from "@/modules/identity/identity.repository"
import { AppError } from "@/utils/errors"

export interface HeadquartersMembershipInput {
  version: number
  managerId: number | null
  signerId: number | null
  members: { userId: number; role: "MEMBER" | "SUPERVISOR" }[]
}
const projectScope = (actorId: number, id: number) =>
  and(
    eq(projects.id, id),
    inArray(projects.status, ["DRAFT", "RETURNED", "PREPARING"]),
    or(eq(projects.directorId, actorId), eq(projects.managerId, actorId)),
  )
const activeInProjectOrg = (orgId: number) =>
  and(eq(users.status, "ACTIVE"), eq(users.orgId, orgId), eq(organizations.status, "ACTIVE"))

export class HeadquartersMembersRepository {
  constructor(private readonly database: Database = db) {}

  async get(actorId: number, id: number) {
    return this.database.transaction(
      async (tx) => {
        const [project] = await tx
          .select({
            id: projects.id,
            ownerOrgId: projects.ownerOrgId,
            version: projects.version,
            managerId: projects.managerId,
            signerId: projects.signerId,
          })
          .from(projects)
          .where(projectScope(actorId, id))
        if (!project) throw AppError.notFound("可维护项目不存在")
        const candidates = await tx
          .select({ id: users.id, name: users.name, isSupervisor: users.isSupervisor })
          .from(users)
          .innerJoin(organizations, eq(organizations.id, users.orgId))
          .where(activeInProjectOrg(project.ownerOrgId))
          .orderBy(users.name, users.id)
        const assigned = await tx
          .select({ userId: members.userId, role: members.role, name: users.name })
          .from(members)
          .innerJoin(users, eq(users.id, members.userId))
          .where(eq(members.projectId, id))
          .orderBy(users.name, users.id)
        return { ...project, candidates, members: assigned }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    )
  }

  async update(actorId: number, id: number, input: HeadquartersMembershipInput) {
    return this.database.transaction(async (tx) => {
      const [project] = await tx
        .select()
        .from(projects)
        .where(projectScope(actorId, id))
        .for("update")
      if (!project) throw AppError.notFound("可维护项目不存在")
      if (project.version !== input.version) throw AppError.conflict("项目成员已变化，请刷新")
      const memberIds = input.members.map((row) => row.userId)
      if (new Set(memberIds).size !== memberIds.length)
        throw AppError.badRequest("项目成员不能重复")
      const rosterIds = [
        ...new Set(
          [...memberIds, input.managerId, input.signerId].filter((x): x is number => x !== null),
        ),
      ]
      const roster = rosterIds.length
        ? await tx
            .select({ id: users.id, isSupervisor: users.isSupervisor })
            .from(users)
            .innerJoin(organizations, eq(organizations.id, users.orgId))
            .where(and(activeInProjectOrg(project.ownerOrgId), inArray(users.id, rosterIds)))
        : []
      if (roster.length !== rosterIds.length)
        throw AppError.badRequest("请从项目组织的启用人员中选择")
      if (
        input.members.some(
          (row) =>
            row.role === "SUPERVISOR" && !roster.some((u) => u.id === row.userId && u.isSupervisor),
        )
      )
        throw AppError.badRequest("督导须为已有督导身份的启用人员")
      await tx
        .update(projects)
        .set({
          managerId: input.managerId,
          signerId: input.signerId,
          version: project.version + 1,
        })
        .where(eq(projects.id, id))
      await tx.delete(members).where(eq(members.projectId, id))
      if (input.members.length)
        await tx.insert(members).values(input.members.map((row) => ({ ...row, projectId: id })))
      return { id, version: project.version + 1 }
    })
  }
}
