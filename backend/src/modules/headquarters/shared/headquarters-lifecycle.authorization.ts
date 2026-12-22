import { and, eq, ne, or, sql } from "drizzle-orm"
import {
  organizations,
  roles,
  rolePermissions,
  userRoles,
  userExtraPermissions,
  userManagedOrgs,
  users,
} from "@/db/schema/index"
import { headquartersViewPermission } from "./headquarters-permissions"

export function hasStoredPermission(code: string) {
  return sql`(
    exists (select 1 from ${userExtraPermissions} where ${userExtraPermissions.userId}=${users.id} and ${userExtraPermissions.permissionCode}=${code})
    or exists (select 1 from ${userRoles} join ${roles} on ${roles.id}=${userRoles.roleId}
      join ${rolePermissions} on ${rolePermissions.roleId}=${roles.id}
      where ${userRoles.userId}=${users.id} and ${roles.status}='ACTIVE' and ${rolePermissions.permissionCode}=${code})
  )`
}

/** 总部独立业务审批：明确组织绑定、有效岗位和具体权限；不继承通用管理员。 */
export function eligibleLifecycleReviewer(
  permission: string,
  project: { ownerOrgId: number; directorId: number; managerId: number | null },
  applicantId: number,
) {
  return and(
    eq(users.status, "ACTIVE"),
    ne(users.id, applicantId),
    ne(users.id, project.directorId),
    project.managerId ? ne(users.id, project.managerId) : undefined,
    sql`exists (select 1 from ${organizations} where ${organizations.id}=${users.orgId} and ${organizations.status}='ACTIVE' and ${organizations.code}<>'unassigned')`,
    or(
      eq(users.orgId, project.ownerOrgId),
      sql`exists (select 1 from ${userManagedOrgs} where ${userManagedOrgs.userId}=${users.id} and ${userManagedOrgs.orgId}=${project.ownerOrgId})`,
    ),
    hasStoredPermission(headquartersViewPermission),
    hasStoredPermission(permission),
  )
}
