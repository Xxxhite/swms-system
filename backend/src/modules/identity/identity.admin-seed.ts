import { descendants } from "@/utils/authorization"
import { loadState, type Database, type Transaction } from "./identity.repository"
import * as s from "@/db/schema"
import { permissionCatalog } from "./identity.constants"

/** 补齐内置管理员目录、权限及组织负责范围，不改普通角色。 */
export async function reconcileAdmin(tx: Transaction, apply = false) {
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
    const activeOrgs = state.orgs.filter(
      (org) => org.status === "ACTIVE" && org.code !== "unassigned",
    )
    const ids = descendants(activeOrgs, [organization.id])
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
}

export function reconcileInstitutionAdmin(database: Database, apply = false) {
  return database.transaction((tx) => reconcileAdmin(tx, apply))
}
