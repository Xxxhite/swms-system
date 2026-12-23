import * as s from "@/db/schema"
import type { Database } from "./identity.repository"
import { hashPassword } from "@/utils/password"
import { reconcileAdmin } from "./identity.admin-seed"
import { eq } from "drizzle-orm"

/** 身份集成测试的最小组织和账号夹具；仅由 test:integration 在已重置的 swms 内调用。 */
export async function seedIdentityFixture(database: Database, password: string) {
  const demoHash = await hashPassword(password)
  await database.transaction(async (tx) => {
    const [rootOrg] = await tx
      .select()
      .from(s.organizations)
      .where(eq(s.organizations.code, "headquarters"))
    const [adminUser] = await tx.select().from(s.users).where(eq(s.users.username, "admin"))
    const root = rootOrg.id
    const admin = adminUser.id
    const roles = new Map((await tx.select().from(s.roles)).map((role) => [role.code, role.id]))
    async function org(
      code: string,
      name: string,
      type: typeof s.organizations.$inferInsert.type,
      parentId: number,
    ) {
      const [result] = await tx.insert(s.organizations).values({ code, name, type, parentId })
      return result.insertId
    }
    async function person(
      username: string,
      name: string,
      role: string,
      orgId: number,
      supervisorId: number,
      scope: typeof s.users.$inferInsert.dataScope,
      hash: string,
      positionCode: string,
    ) {
      const [result] = await tx.insert(s.users).values({
        username,
        name,
        passwordHash: hash,
        phone: "13800000000",
        arrivalDate: "2026-10-01",
        major: "社会工作",
        proposedPosition: name,
        education: "本科",
        politicalStatus: "群众",
        orgId,
        positionCode,
        serviceFieldCodes: ["社区建设"],
        isSupervisor: role === "supervisor",
        supervisorId,
        dataScope: scope,
        status: "ACTIVE",
      })
      await tx.insert(s.userRoles).values({ userId: result.insertId, roleId: roles.get(role)! })
      if (scope === "SUBTREE")
        await tx.insert(s.userManagedOrgs).values({ userId: result.insertId, orgId })
      return result.insertId
    }
    const department = await org("demo-service", "演示服务一部", "DEPARTMENT", root)
    const other = await org("demo-other", "演示服务二部", "DEPARTMENT", root)
    const teamA = await org("demo-team-a", "演示团队甲", "TEAM", department)
    const teamB = await org("demo-team-b", "演示团队乙", "TEAM", other)
    const supervisor = await person(
      "supervisor",
      "演示高级主任（兼督导）",
      "supervisor",
      root,
      admin,
      "ALL",
      demoHash,
      "position-8",
    )
    await person(
      "project_manager",
      "演示项目总监",
      "project_manager",
      root,
      supervisor,
      "ALL",
      demoHash,
      "position-6",
    )
    await person(
      "department",
      "演示部门主管",
      "supervisor",
      department,
      supervisor,
      "SUBTREE",
      demoHash,
      "position-9",
    )
    const leader = await person(
      "leader",
      "演示团队负责人",
      "leader",
      teamA,
      supervisor,
      "TEAM",
      demoHash,
      "position-4",
    )
    await person("social", "演示一线社工", "social", teamA, leader, "TEAM", demoHash, "position-3")
    await person("intern", "演示实习生", "intern", teamA, leader, "SELF", demoHash, "position-1")
    await person(
      "other_social",
      "演示其他团队社工",
      "social",
      teamB,
      supervisor,
      "TEAM",
      demoHash,
      "position-3",
    )
    const [pending] = await tx.select().from(s.users).where(eq(s.users.username, "pending"))
    if (!pending)
      await tx.insert(s.users).values({
        username: "pending",
        name: "演示待审核人员",
        passwordHash: demoHash,
        phone: "13800000001",
        arrivalDate: "2026-10-01",
        major: "社会工作",
        proposedPosition: "社工",
        education: "本科",
        politicalStatus: "群众",
      })
    await reconcileAdmin(tx, true)
  })
}
