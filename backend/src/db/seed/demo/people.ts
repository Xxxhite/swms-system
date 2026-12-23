import { eq } from "drizzle-orm"
import * as s from "../../schema"
import type { Database } from "@/modules/identity/identity.repository"
import { seedIdentity } from "@/modules/identity/identity.seed.repository"
import { seedRegions } from "@/modules/region/region.seed"
import { dictionaries, positions } from "@/modules/identity/identity.constants"
import { businessToday, subtractMonths } from "@/modules/service-record/indicator-calculation"
import { hashPassword } from "@/utils/password"
import { safeUser } from "@/utils/authorization"
import { DEMO_PASSWORD } from "./password"

type PersonDefinition = {
  username: string
  name: string
  position: string | null
  role: string
  org: string
  supervisor: string | null
  scope: (typeof s.dataScopes)[number]
  status?: (typeof s.accountStatuses)[number]
  isSupervisor?: boolean
}

const people: PersonDefinition[] = [
  {
    username: "chief",
    name: "测试·陈负责人",
    position: "position-11",
    role: "project_manager",
    org: "headquarters",
    supervisor: null,
    scope: "ALL",
  },
  {
    username: "admin",
    name: "测试·机构管理员",
    position: "position-12",
    role: "admin",
    org: "headquarters",
    supervisor: "chief",
    scope: "ALL",
  },
  {
    username: "executive",
    name: "测试·林高管",
    position: "position-10",
    role: "project_manager",
    org: "headquarters",
    supervisor: "chief",
    scope: "ALL",
  },
  {
    username: "department",
    name: "测试·周部门总监",
    position: "position-9",
    role: "project_manager",
    org: "demo-service",
    supervisor: "executive",
    scope: "SUBTREE",
  },
  {
    username: "department_b",
    name: "测试·吴部门总监",
    position: "position-9",
    role: "project_manager",
    org: "demo-other",
    supervisor: "executive",
    scope: "SUBTREE",
  },
  {
    username: "project_manager",
    name: "测试·李项目总监",
    position: "position-6",
    role: "project_manager",
    org: "demo-service",
    supervisor: "department",
    scope: "ALL",
  },
  {
    username: "manager_b",
    name: "测试·郑项目总监",
    position: "position-6",
    role: "project_manager",
    org: "demo-other",
    supervisor: "department_b",
    scope: "SUBTREE",
  },
  {
    username: "supervisor",
    name: "测试·王高级主任",
    position: "position-8",
    role: "supervisor",
    org: "demo-service",
    supervisor: "project_manager",
    scope: "SUBTREE",
    isSupervisor: true,
  },
  {
    username: "senior_director",
    name: "测试·赵高级主任",
    position: "position-8",
    role: "project_manager",
    org: "demo-other",
    supervisor: "manager_b",
    scope: "SUBTREE",
  },
  {
    username: "hq_specialist",
    name: "测试·钱总部专员",
    position: "position-7",
    role: "social",
    org: "headquarters",
    supervisor: "department",
    scope: "SELF",
  },
  {
    username: "leader",
    name: "测试·孙团队主任",
    position: "position-4",
    role: "leader",
    org: "demo-team-a",
    supervisor: "supervisor",
    scope: "TEAM",
  },
  {
    username: "leader_b",
    name: "测试·冯团队主任",
    position: "position-4",
    role: "leader",
    org: "demo-team-b",
    supervisor: "supervisor",
    scope: "TEAM",
  },
  {
    username: "leader_c",
    name: "测试·何团队主任",
    position: "position-4",
    role: "leader",
    org: "demo-team-c",
    supervisor: "senior_director",
    scope: "TEAM",
  },
  {
    username: "leader_d",
    name: "测试·许团队主任",
    position: "position-4",
    role: "leader",
    org: "demo-team-d",
    supervisor: "senior_director",
    scope: "TEAM",
  },
  {
    username: "social",
    name: "测试·张社工",
    position: "position-3",
    role: "social",
    org: "demo-team-a",
    supervisor: "leader",
    scope: "TEAM",
  },
  {
    username: "other_social",
    name: "测试·刘社工",
    position: "position-3",
    role: "social",
    org: "demo-team-b",
    supervisor: "leader_b",
    scope: "TEAM",
  },
  {
    username: "social_c",
    name: "测试·杨社工",
    position: "position-3",
    role: "social",
    org: "demo-team-c",
    supervisor: "leader_c",
    scope: "TEAM",
  },
  {
    username: "assistant",
    name: "测试·黄助理",
    position: "position-2",
    role: "social",
    org: "demo-team-d",
    supervisor: "leader_d",
    scope: "TEAM",
  },
  {
    username: "intern",
    name: "测试·朱实习生",
    position: "position-1",
    role: "intern",
    org: "demo-team-a",
    supervisor: "leader",
    scope: "SELF",
  },
  {
    username: "pending",
    name: "测试·胡待审核",
    position: null,
    role: "",
    org: "unassigned",
    supervisor: null,
    scope: "SELF",
    status: "PENDING",
  },
  {
    username: "rejected",
    name: "测试·高已驳回",
    position: null,
    role: "",
    org: "unassigned",
    supervisor: null,
    scope: "SELF",
    status: "REJECTED",
  },
  {
    username: "disabled",
    name: "测试·罗已停用",
    position: "position-3",
    role: "social",
    org: "demo-team-c",
    supervisor: "leader_c",
    scope: "TEAM",
    status: "DISABLED",
  },
  {
    username: "left",
    name: "测试·梁已离职",
    position: "position-3",
    role: "social",
    org: "demo-team-d",
    supervisor: "leader_d",
    scope: "TEAM",
    status: "LEFT",
  },
  {
    username: "social_d",
    name: "测试·宋社工",
    position: "position-3",
    role: "social",
    org: "demo-team-d",
    supervisor: "leader_d",
    scope: "TEAM",
  },
]

export async function seedDemoPeople(tx: Database) {
  await seedRegions(tx)
  await seedIdentity(tx, { adminUsername: "admin", adminPassword: DEMO_PASSWORD })
  const today = businessToday()
  const orgs = new Map((await tx.select().from(s.organizations)).map((o) => [o.code, o.id]))
  for (const [code, name, type, parent] of [
    ["demo-service", "馨守护服务部（测试）", "DEPARTMENT", "headquarters"],
    ["demo-other", "馨生活服务部（测试）", "DEPARTMENT", "headquarters"],
    ["demo-team-a", "社区守护团队（测试）", "TEAM", "demo-service"],
    ["demo-team-b", "新就业服务团队（测试）", "TEAM", "demo-service"],
    ["demo-team-c", "长者关爱团队（测试）", "TEAM", "demo-other"],
    ["demo-team-d", "家庭支持团队（测试）", "TEAM", "demo-other"],
  ] as const) {
    const [row] = await tx
      .insert(s.organizations)
      .values({ code, name, type, parentId: orgs.get(parent)! })
    orgs.set(code, row.insertId)
  }
  const roles = new Map((await tx.select().from(s.roles)).map((r) => [r.code, r.id]))
  const demoHash = await hashPassword(DEMO_PASSWORD)
  const ids = new Map((await tx.select().from(s.users)).map((u) => [u.username, u.id]))
  for (const [index, person] of people.entries()) {
    const fields = [
      dictionaries.serviceFields[index % 23]!.code,
      dictionaries.serviceFields[(index + 5) % 23]!.code,
    ]
    const status = person.status ?? "ACTIVE"
    const profile = {
      name: person.name,
      phone: `1990000${String(index + 1).padStart(4, "0")}`,
      arrivalDate: subtractMonths(today, (index % 6) + 1),
      major: ["社会工作", "心理学", "社会学"][index % 3]!,
      socialWorkerNo: ["position-1", "position-2"].includes(person.position ?? "")
        ? "测试·尚未持证"
        : `TEST-SW-${String(index + 1).padStart(4, "0")}`,
      serviceFieldCode: fields[0],
      serviceFieldCodes: fields,
      isSupervisor: person.isSupervisor ?? false,
      proposedPosition: positions.find((p) => p.code === person.position)?.name ?? "社工",
      proposedTeam:
        person.org === "unassigned"
          ? "社区守护团队（测试）"
          : (
              await tx
                .select()
                .from(s.organizations)
                .where(eq(s.organizations.id, orgs.get(person.org)!))
            )[0]!.name,
      orgId: orgs.get(person.org)!,
      positionCode: person.position,
      education: dictionaries.education[index % dictionaries.education.length]!.code,
      politicalStatus:
        dictionaries.politicalStatus[index % dictionaries.politicalStatus.length]!.code,
      dataScope: person.scope,
      status,
      reviewComment:
        status === "PENDING"
          ? null
          : status === "REJECTED"
            ? "测试审核：请补充服务经历后重新提交"
            : "测试资料已核验",
      reviewedAt: status === "PENDING" ? null : new Date(),
    }
    let id = ids.get(person.username)
    if (id) await tx.update(s.users).set(profile).where(eq(s.users.id, id))
    else {
      const [row] = await tx
        .insert(s.users)
        .values({ ...profile, username: person.username, passwordHash: demoHash })
      id = row.insertId
      ids.set(person.username, id)
    }
    if (person.role && person.username !== "admin")
      await tx.insert(s.userRoles).values({ userId: id, roleId: roles.get(person.role)! })
    if (person.scope === "SUBTREE")
      await tx.insert(s.userManagedOrgs).values({ userId: id, orgId: orgs.get(person.org)! })
  }
  for (const person of people) {
    await tx
      .update(s.users)
      .set({
        supervisorId: person.supervisor ? ids.get(person.supervisor)! : null,
        reviewedBy:
          person.status === "PENDING"
            ? null
            : ids.get(person.username === "admin" ? "chief" : "admin")!,
      })
      .where(eq(s.users.id, ids.get(person.username)!))
  }
  await tx
    .insert(s.userExtraPermissions)
    .values(
      [
        "system:view",
        "system:user:view",
        "project:record:view",
        "service:monthly:view",
        "service:indicator:view",
        "service:monitor:view",
      ].map((permissionCode) => ({ userId: ids.get("intern")!, permissionCode })),
    )
  const users = await tx.select().from(s.users)
  await tx.insert(s.auditLogs).values(
    users.map((u) => ({
      actorId: ids.get("admin")!,
      action: "update-user",
      entityType: "user",
      entityId: u.id,
      afterData: safeUser(u),
    })),
  )
  return { today, orgs, ids, users }
}
