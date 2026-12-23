import { feedbackRoleDefaults } from "@/modules/feedback/feedback-permissions"
import { managementRoleDefaults } from "@/modules/management-followup/management-followup-permissions"
import { executionRoleDefaults } from "@/modules/execution/execution-permissions"
import { taskRoleDefaults } from "@/modules/service-task/service-task-permissions"
import { resourceRoleDefaults } from "@/modules/resource/resource-permissions"
import { businessRoleDefaults } from "@/modules/contract-package/business-permissions"
import { eq } from "drizzle-orm"
import type { Database } from "./identity.repository"
import { reconcileAdmin } from "./identity.admin-seed"

import * as s from "@/db/schema"
import { hashPassword } from "@/utils/password"
import { permissionCatalog } from "./identity.constants"

export { reconcileInstitutionAdmin } from "./identity.admin-seed"

/**
 * 初始化必要身份目录、组织和管理员，保留已有账号密码。
 * @param database 要执行初始化的数据库实例。
 * @param input 管理员账号及密码。
 */
export async function seedIdentity(
  database: Database,
  input: { adminUsername: string; adminPassword: string },
) {
  if (
    !/^[a-z0-9_]{3,32}$/.test(input.adminUsername) ||
    input.adminPassword.length < 8 ||
    input.adminPassword.length > 128
  )
    throw new Error("初始化账号格式不正确或密码不足 8 位")
  const adminHash = await hashPassword(input.adminPassword)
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
      roleIds.set(role.code, role.id)
    }
    const roleId = roleIds.get("admin")!
    const [existing] = await tx
      .select()
      .from(s.users)
      .where(eq(s.users.username, input.adminUsername))
    if (existing) {
      const memberships = await tx
        .select()
        .from(s.userRoles)
        .where(eq(s.userRoles.userId, existing.id))
      if (existing.status !== "ACTIVE" || !memberships.some((row) => row.roleId === roleId))
        throw new Error("初始化账号已被其他人员占用，请指定新的管理员账号")
    } else {
      const [result] = await tx.insert(s.users).values({
        username: input.adminUsername,
        name: "机构管理员",
        passwordHash: adminHash,
        phone: "13800000000",
        arrivalDate: "2026-10-01",
        major: "社会工作",
        proposedPosition: "机构管理员",
        education: "本科",
        politicalStatus: "群众",
        orgId: root,
        positionCode: "position-12",
        serviceFieldCodes: ["社区建设"],
        isSupervisor: false,
        supervisorId: null,
        dataScope: "ALL",
        status: "ACTIVE",
      })
      await tx.insert(s.userRoles).values({ userId: result.insertId, roleId })
    }
    await reconcileAdmin(tx, true)
  })
}
