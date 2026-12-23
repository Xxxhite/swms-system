import { descendants, teamFor, type Actor, type User } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { env } from "@/utils/env"
import type { IdentityState } from "./identity.repository"

/** 根据账号及关联表计算有效身份；角色负责功能权限，账号 dataScope 独立决定数据范围。 */
export function actorFrom(state: IdentityState, user: User): Actor {
  const active = user.status === "ACTIVE"
  const assigned = state.roles.filter(
    (role) =>
      role.status === "ACTIVE" &&
      state.userRoles.some((item) => item.userId === user.id && item.roleId === role.id),
  )
  const isAdmin = assigned.some((role) => role.code === "admin")
  const permissions = [
    ...new Set([
      ...state.rolePermissions
        .filter((item) => assigned.some((role) => role.id === item.roleId))
        .map((item) => item.permissionCode),
      ...state.extras.filter((item) => item.userId === user.id).map((item) => item.permissionCode),
    ]),
  ]
  const effectiveScope =
    ["position-1", "position-2", "position-3", "position-4"].includes(user.positionCode ?? "") &&
    !isAdmin &&
    ["ALL", "SUBTREE"].includes(user.dataScope)
      ? "TEAM"
      : user.dataScope
  const org = state.orgs.find((item) => item.id === user.orgId)
  // 待分配人员仅保留本人及已授权知识入口；管理员例外，确保初始化后能管理机构。
  const unassigned = (!org || org.code === "unassigned") && !isAdmin
  const managedOrgIds = active
    ? state.managed.filter((item) => item.userId === user.id).map((item) => item.orgId)
    : []
  const team = active ? teamFor(state.orgs, user.orgId) : undefined
  const isDemoSuperadmin = active && isAdmin && user.username === env.demoSuperadminUsername
  // TEAM/SUBTREE 展开成组织 ID 集合供列表和详情复用；SELF 直接按人员 ID 校验。
  const orgIds = unassigned
    ? []
    : effectiveScope === "ALL"
      ? state.orgs.map((item) => item.id)
      : effectiveScope === "TEAM"
        ? descendants(state.orgs, team ? [team.id] : [])
        : effectiveScope === "SUBTREE"
          ? descendants(state.orgs, managedOrgIds)
          : []
  return {
    user,
    orgIds,
    profile: {
      id: user.id,
      username: user.username,
      name: user.name,
      status: user.status,
      reviewComment: user.reviewComment,
      orgId: active ? user.orgId : null,
      orgName: active ? (org?.name ?? null) : null,
      teamId: team?.id ?? null,
      teamName: team?.name ?? null,
      isSupervisor: active && user.isSupervisor,
      serviceFieldCodes: user.serviceFieldCodes ?? [],
      isDemoSuperadmin: isDemoSuperadmin,
      positionCode: active ? user.positionCode : null,
      supervisorId: active ? user.supervisorId : null,
      managedOrgIds,
      dataScope: active && !unassigned ? effectiveScope : "SELF",
      roles: active ? assigned.map((item) => item.code) : [],
      roleNames: active ? assigned.map((item) => item.name) : [],
      permissions: active
        ? unassigned
          ? permissions.filter((code) => code.startsWith("knowledge:"))
          : permissions
        : [],
    },
  }
}
/** 代办是独立的本机演示能力，不等同于普通的数据范围超级管理员。 */
export function canDemoDelegate(actor: Actor): boolean {
  return (
    env.demoDelegationEnabled &&
    actor.user.status === "ACTIVE" &&
    !!actor.profile.isDemoSuperadmin &&
    actor.profile.roles.includes("admin")
  )
}

/** 仅认证接口返回该标记；不改变责任人的正常岗位、角色或数据范围。 */
export function withDemoProfile(actor: Actor, real = actor): Actor {
  if (!canDemoDelegate(real)) return actor
  return {
    ...actor,
    profile: {
      ...actor.profile,
      demo: {
        enabled: true,
        realActor: { id: real.user.id, name: real.user.name, username: real.user.username },
        effectiveActorId: actor.user.id === real.user.id ? null : actor.user.id,
      },
    },
  }
}

export function demoCandidate(actor: Actor) {
  return (
    actor.user.status === "ACTIVE" &&
    !actor.profile.isDemoSuperadmin &&
    !actor.profile.roles.includes("admin") &&
    !!actor.profile.orgId &&
    !!actor.profile.positionCode
  )
}

/** 在当前身份快照中核对登录凭证。用于管理事务与演示代办。 */
export function currentActor(state: IdentityState, actor: Actor): Actor {
  const user = state.users.find((item) => item.id === actor.user.id)
  if (!user || user.authVersion !== actor.user.authVersion) throw AppError.tokenExpired()
  return actorFrom(state, user)
}

export function requireDemoAdmin(actor: Actor): void {
  if (!canDemoDelegate(actor)) throw AppError.forbidden("未启用演示代办")
}
