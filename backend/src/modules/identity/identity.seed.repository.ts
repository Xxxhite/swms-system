import { feedbackRoleDefaults } from "@/modules/feedback/feedback-permissions"
import { managementRoleDefaults } from "@/modules/management/management-permissions"
import { executionRoleDefaults } from "@/modules/execution/execution-permissions"
import { taskRoleDefaults } from "@/modules/task/task-permissions"
import { resourceRoleDefaults } from "@/modules/resource/resource-permissions"
import { businessRoleDefaults } from "@/modules/project/business-permissions"
import { eq } from "drizzle-orm"
import { loadState, type Database } from "./identity.repository"
import * as s from "@/db/schema"
import { hashPassword } from "@/utils/password"
import { permissionCatalog } from "./identity.constants"

/**
 * 初始化必要身份目录、组织和管理员，保留已有账号密码。
 * @param database 要执行初始化的数据库实例，可注入独立测试库。
 * @param input 管理员账号及显式密码；提供 demoPassword 时另外创建虚构演示账号。
 */
export async function seedIdentity(
  database: Database,
  input: { adminUsername: string; adminPassword: string; demoPassword?: string },
) {
  if (
    !/^[a-z0-9_]{3,32}$/.test(input.adminUsername) ||
    input.adminPassword.length < 8 ||
    input.adminPassword.length > 128
  )
    throw new Error("初始化账号格式不正确或密码不足 8 位")
  if (
    input.demoPassword !== undefined &&
    (input.demoPassword.length < 8 || input.demoPassword.length > 128)
  )
    throw new Error("演示密码须为 8—128 字符")
  const adminHash = await hashPassword(input.adminPassword)
  const demoHash =
    input.demoPassword === undefined ? undefined : await hashPassword(input.demoPassword)
  await database.transaction(async (tx) => {
    for (const permission of permissionCatalog)
      await tx
        .insert(s.permissions)
        .values(permission)
        .onDuplicateKeyUpdate({ set: { name: permission.name } })
    /** 按唯一编码复用或新增组织，返回主键供后续人员和下级节点关联。 */
    const org = async (
      code: string,
      name: string,
      type: typeof s.organizations.$inferInsert.type,
      parentId: number | null,
    ) => {
      const [existing] = await tx
        .select()
        .from(s.organizations)
        .where(eq(s.organizations.code, code))
      if (existing) return existing.id
      const [result] = await tx.insert(s.organizations).values({ code, name, type, parentId })
      return result.insertId
    }
    const root = await org("headquarters", "温馨社工总部", "HEADQUARTERS", null)
    await org("unassigned", "待分配人员", "DEPARTMENT", root)
    const all = permissionCatalog.map((item) => item.code)
    const business = [
      "service:monitor:view",
      "service:archive:view",
      "service:archive:approve",
      "project:view",
      "activity:view",
      "resource:view",
      "analysis:view",
      "knowledge:view",
      "knowledge:document:download",
    ]
    const definitions = [
      { code: "admin", name: "机构管理员", permissions: all },
      {
        code: "supervisor",
        name: "项目督导",
        permissions: [...business, "system:view", "system:user:view"],
      },
      {
        code: "leader",
        name: "团队负责人",
        permissions: [
          ...business.filter((code) => code !== "analysis:view"),
          "system:view",
          "system:user:view",
        ],
      },
      {
        code: "social",
        name: "社工",
        permissions: ["service:archive:view", "knowledge:view", "knowledge:document:download"],
      },
      { code: "intern", name: "实习生", permissions: ["knowledge:view"] },
      {
        code: "project_manager",
        name: "项目总监",
        permissions: businessRoleDefaults.project_manager!,
      },
    ]
    const roleIds = new Map<string, number>()
    for (const definition of definitions) {
      let [role] = await tx.select().from(s.roles).where(eq(s.roles.code, definition.code))
      if (!role) {
        const [result] = await tx
          .insert(s.roles)
          .values({ code: definition.code, name: definition.name, builtIn: 1 })
        ;[role] = await tx.select().from(s.roles).where(eq(s.roles.id, result.insertId))
        await tx
          .insert(s.rolePermissions)
          .values(
            [
              ...new Set([
                ...definition.permissions,
                ...(businessRoleDefaults[definition.code] ?? []),
                ...(resourceRoleDefaults[definition.code] ?? []),
                ...(taskRoleDefaults[definition.code] ?? []),
                ...(executionRoleDefaults[definition.code] ?? []),
                ...(managementRoleDefaults[definition.code] ?? []),
                ...(feedbackRoleDefaults[definition.code] ?? []),
              ]),
            ].map((permissionCode) => ({ roleId: role.id, permissionCode })),
          )
      }
      if (definition.code === "admin")
        for (const permissionCode of all)
          await tx
            .insert(s.rolePermissions)
            .values({ roleId: role.id, permissionCode })
            .onDuplicateKeyUpdate({ set: { permissionCode } })
      roleIds.set(role.code, role.id)
    }
    /** 按账号复用或新增种子人员；新增时设置角色及范围，管理员账号另校验已有身份。 */
    const person = async (
      username: string,
      name: string,
      role: string,
      orgId: number,
      supervisorId: number | null,
      scope: typeof s.users.$inferInsert.dataScope,
      hash: string,
      positionCode: string,
    ) => {
      const [existing] = await tx.select().from(s.users).where(eq(s.users.username, username))
      if (existing) {
        if (role === "admin") {
          const memberships = await tx
            .select()
            .from(s.userRoles)
            .where(eq(s.userRoles.userId, existing.id))
          if (
            existing.status !== "ACTIVE" ||
            !memberships.some((row) => row.roleId === roleIds.get("admin"))
          )
            throw new Error("初始化账号已被其他人员占用，请指定新的管理员账号")
        }
        return existing.id
      }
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
      await tx.insert(s.userRoles).values({ userId: result.insertId, roleId: roleIds.get(role)! })
      if (scope === "SUBTREE")
        await tx.insert(s.userManagedOrgs).values({ userId: result.insertId, orgId })
      return result.insertId
    }
    const admin = await person(
      input.adminUsername,
      "机构管理员",
      "admin",
      root,
      null,
      "ALL",
      adminHash,
      "position-12",
    )
    if (demoHash) {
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
      await person(
        "social",
        "演示一线社工",
        "social",
        teamA,
        leader,
        "TEAM",
        demoHash,
        "position-3",
      )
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
    }
    await reconcileInstitutionAdmin(tx as unknown as Database, true)
  })
}

/** Explicit additive reconciliation; no ordinary role or business workflow changes. */
export async function reconcileInstitutionAdmin(database: Database, apply = false) {
  return database.transaction(async (tx) => {
    const state = await loadState(tx, apply)
    const role = state.roles.find(
      (r) => r.code === "admin" && r.builtIn === 1 && r.status === "ACTIVE",
    )
    if (!role) throw new Error("未找到启用的内置机构管理员角色")
    const existing = new Set(state.permissions.map((p) => p.code))
    const missingCatalog = permissionCatalog.filter((p) => !existing.has(p.code))
    const catalog = [...new Set([...existing, ...permissionCatalog.map((p) => p.code)])]
    const granted = new Set(
      state.rolePermissions.filter((p) => p.roleId === role.id).map((p) => p.permissionCode),
    )
    const missingGrants = catalog.filter((code) => !granted.has(code))
    const scopes: { userId: number; orgId: number }[] = []
    for (const user of state.users) {
      if (
        user.status !== "ACTIVE" ||
        user.positionCode !== "position-12" ||
        user.dataScope !== "ALL" ||
        !state.userRoles.some((r) => r.roleId === role.id && r.userId === user.id)
      )
        continue
      let organization = state.orgs.find((o) => o.id === user.orgId)
      const seen = new Set<number>()
      while (organization && organization.parentId !== null && !seen.has(organization.id)) {
        seen.add(organization.id)
        organization = state.orgs.find((o) => o.id === organization!.parentId)
      }
      if (
        !organization ||
        organization.parentId !== null ||
        organization.type !== "HEADQUARTERS" ||
        organization.status !== "ACTIVE"
      )
        continue
      const ids = new Set([organization.id])
      let changed = true
      while (changed) {
        changed = false
        for (const o of state.orgs)
          if (
            o.status === "ACTIVE" &&
            o.code !== "unassigned" &&
            o.parentId !== null &&
            ids.has(o.parentId) &&
            !ids.has(o.id)
          ) {
            ids.add(o.id)
            changed = true
          }
      }
      for (const orgId of ids)
        if (!state.managed.some((m) => m.userId === user.id && m.orgId === orgId))
          scopes.push({ userId: user.id, orgId })
    }
    if (apply) {
      if (missingCatalog.length) await tx.insert(s.permissions).values(missingCatalog)
      if (missingGrants.length)
        await tx
          .insert(s.rolePermissions)
          .values(missingGrants.map((permissionCode) => ({ roleId: role.id, permissionCode })))
      if (scopes.length) await tx.insert(s.userManagedOrgs).values(scopes)
    }
    return {
      applied: apply,
      catalog: catalog.length,
      missingCatalog: missingCatalog.length,
      missingGrants: missingGrants.length,
      missingScopes: scopes.length,
    }
  })
}
