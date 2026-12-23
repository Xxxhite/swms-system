import type { User } from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import { dictionaries, positions, canSupervise } from "./identity.constants"
import type { IdentityState, AuthorizationInput } from "./identity.repository"

/** 校验完整授权集合：条目不重复，角色及组织启用，权限编码存在，子树范围有根节点。 */
export function validateAuthorization(state: IdentityState, input: AuthorizationInput) {
  if (
    new Set(input.roleIds).size !== input.roleIds.length ||
    new Set(input.extraPermissions).size !== input.extraPermissions.length ||
    new Set(input.managedOrgIds).size !== input.managedOrgIds.length
  )
    throw AppError.badRequest("授权条目重复")
  if (
    input.roleIds.some(
      (id) => !state.roles.some((role) => role.id === id && role.status === "ACTIVE"),
    )
  )
    throw AppError.badRequest("角色不存在或已停用")
  if (input.extraPermissions.some((code) => !state.permissions.some((item) => item.code === code)))
    throw AppError.badRequest("权限编码不存在")
  if (
    input.managedOrgIds.some(
      (id) => !state.orgs.some((org) => org.id === id && org.status === "ACTIVE"),
    )
  )
    throw AppError.badRequest("负责组织不存在或已停用")
  if (input.dataScope === "SUBTREE" && !input.managedOrgIds.length)
    throw AppError.badRequest("请选择负责组织")
}
/** 找出同时满足账号启用、管理员角色启用及角色已分配的人员。 */
function administratorIds(state: IdentityState): number[] {
  const role = state.roles.find((item) => item.code === "admin" && item.status === "ACTIVE")
  return state.users
    .filter(
      (user) =>
        user.status === "ACTIVE" &&
        state.userRoles.some((item) => item.userId === user.id && item.roleId === role?.id),
    )
    .map((item) => item.id)
}
/** 基于锁定后的身份状态检查，防止并发停用或移除角色导致机构无人能管理。 */
export function protectAdministrator(
  state: IdentityState,
  target: User,
  status: User["status"],
  roleIds?: number[],
) {
  const admins = administratorIds(state)
  const adminRole = state.roles.find((item) => item.code === "admin")
  if (
    admins.length === 1 &&
    admins[0] === target.id &&
    (status !== "ACTIVE" || (roleIds && !roleIds.includes(adminRole!.id)))
  )
    throw AppError.conflict("必须保留至少一名启用的机构管理员")
}
export type Placement = {
  orgId: number
  positionCode: string
  supervisorId: number | null
  isSupervisor?: boolean
}
/** 校验任职组织、岗位和直接主管链，阻止无效任职与循环主管关系。 */
export function validatePlacement(state: IdentityState, target: User, input: Placement) {
  if (!state.orgs.some((org) => org.id === input.orgId && org.status === "ACTIVE"))
    throw AppError.badRequest("请选择启用的组织")
  if (!positions.some((item) => item.code === input.positionCode))
    throw AppError.badRequest("岗位编码不存在")
  if ((input.isSupervisor ?? target.isSupervisor) && !canSupervise(input.positionCode))
    throw AppError.badRequest("总部专员和团队主任及以下岗位不能担任督导，请先取消督导身份")
  let id = input.supervisorId
  // 从目标本人开始记录，既拦截自设主管，也拦截经多级主管回到本人的间接循环。
  const visited = new Set<number>([target.id])
  while (id !== null) {
    if (visited.has(id)) throw AppError.conflict("主管关系不能形成循环")
    visited.add(id)
    const supervisor = state.users.find((user) => user.id === id)
    if (!supervisor || supervisor.status !== "ACTIVE")
      throw AppError.badRequest("主管不存在或未启用")
    id = supervisor.supervisorId
  }
}
/** 校验可选服务领域是否来自固定字典，空值表示尚未补填。 */
export function validateServiceField(value: string | null | undefined) {
  if (value && !dictionaries.serviceFields.some((item) => item.code === value))
    throw AppError.badRequest("服务领域不存在")
}

/** 验证多领域选择；未修改该字段时保留旧资料。 */
export function validateServiceFields(values: string[] | undefined, required = false) {
  if (values === undefined && !required) return
  if (
    !values?.length ||
    values.length > serviceFieldCount ||
    new Set(values).size !== values.length
  )
    throw AppError.badRequest("请至少选择一个不重复的服务领域")
  for (const value of values) validateServiceField(value)
}
const serviceFieldCount = dictionaries.serviceFields.length
/** 重试顺序无关；只有任职及授权全部一致，才视为同一次批准。 */
export function sameApproval(
  state: IdentityState,
  target: User,
  input: AuthorizationInput & Placement,
) {
  const sameItems = <T extends string | number>(actual: T[], expected: T[]) =>
    actual.length === expected.length &&
    actual.every((value) => expected.includes(value)) &&
    new Set(expected).size === expected.length

  return (
    target.orgId === input.orgId &&
    target.positionCode === input.positionCode &&
    target.isSupervisor === (input.isSupervisor ?? false) &&
    target.supervisorId === input.supervisorId &&
    target.dataScope === input.dataScope &&
    sameItems(
      state.userRoles.filter((row) => row.userId === target.id).map((row) => row.roleId),
      input.roleIds,
    ) &&
    sameItems(
      state.extras.filter((row) => row.userId === target.id).map((row) => row.permissionCode),
      input.extraPermissions,
    ) &&
    sameItems(
      state.managed.filter((row) => row.userId === target.id).map((row) => row.orgId),
      input.managedOrgIds,
    )
  )
}
