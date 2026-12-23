import {
  descendants,
  teamFor,
  requireAdmin,
  requirePermission,
  canSee,
  assertVersion,
  safeUser,
  type Actor,
} from "@/utils/authorization"
import { AppError } from "@/utils/errors"
import {
  actorFrom,
  currentActor,
  requireDemoAdmin,
  withDemoProfile,
  demoCandidate,
} from "./identity.actor"
import {
  validateAuthorization,
  sameApproval,
  validatePlacement,
  protectAdministrator,
  validateServiceFields,
  type Placement,
} from "./identity.rules"
import {
  identityRepository,
  type IdentityRepository,
  type IdentityState,
  type AuthorizationInput,
  type ListQuery,
} from "./identity.repository"

export { actorFrom, canDemoDelegate, withDemoProfile } from "./identity.actor"
export {
  validateAuthorization,
  validateServiceField,
  validateServiceFields,
  type Placement,
} from "./identity.rules"

/** 在锁定后的身份状态上重新核对管理权限。 */
function fresh(state: IdentityState, actor: Actor, permission: string): Actor {
  const current = currentActor(state, actor)
  requireAdmin(current, permission)
  return current
}

/** 身份业务服务：负责有效授权、组织人员维护、注册审核及角色管理规则。 */
export class IdentityService {
  constructor(readonly repository: IdentityRepository = identityRepository) {}
  /** 按当前数据库状态构建操作人上下文，供认证插件及业务授权使用。 */
  async actor(id: number) {
    const state = await this.repository.state()
    const user = state.users.find((item) => item.id === id)
    if (!user) throw AppError.unauthorized()
    return actorFrom(state, user)
  }
  /** 每次从当前身份快照校验真实管理员，只列可用的普通业务责任人。 */
  async demoActors(real: Actor) {
    requireDemoAdmin(real)
    const state = await this.repository.state()
    requireDemoAdmin(currentActor(state, real))
    return state.users
      .map((user) => actorFrom(state, user))
      .filter(demoCandidate)
      .map(({ profile }) => ({
        id: profile.id,
        name: profile.name,
        positionCode: profile.positionCode,
        orgName: profile.orgName,
      }))
  }

  /** 验证实际登录人和代办目标，不使用目标登录凭证，不授予目标额外权限。 */
  async delegate(real: Actor, id: number, method: string, path: string) {
    requireDemoAdmin(real)
    return this.repository.recordDelegation(real.user.id, id, method, path, (state) => {
      const current = currentActor(state, real)
      requireDemoAdmin(current)
      const user = state.users.find((u) => u.id === id)
      if (!user) throw AppError.forbidden("代办人员不存在或不可用")
      const target = actorFrom(state, user)
      if (!demoCandidate(target)) throw AppError.forbidden("代办人员已停用或不具备代办资格")
      return withDemoProfile(target, current)
    })
  }

  /** 返回当前范围内的组织平面列表，修整不可见父节点，供前端组装树。 */
  async orgs(actor: Actor) {
    const state = await this.repository.state()
    const visible =
      actor.profile.dataScope === "ALL"
        ? state.orgs
        : state.orgs.filter(
            (item) => actor.orgIds.includes(item.id) || item.id === actor.user.orgId,
          )
    // 上级可能被数据范围裁掉，将可见子树的首节点作为根，避免暴露不可见上级关系。
    return visible
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      .map((org) => ({
        ...org,
        parentId: visible.some((item) => item.id === org.parentId) ? org.parentId : null,
      }))
  }
  /** 校验人员查询或注册审核权限，再由仓储按数据范围分页过滤。 */
  listUsers(actor: Actor, query: ListQuery, registrations = false) {
    if (registrations) requireAdmin(actor, "system:registration:view")
    else requirePermission(actor, "system:user:view")
    return this.repository.listUsers(actor, query, registrations)
  }
  /** 校验单个人员的查询范围，并补充角色和附加权限等详情字段。 */
  async user(actor: Actor, id: number, registration = false) {
    if (registration) requireAdmin(actor, "system:registration:view")
    else requirePermission(actor, "system:user:view")
    const user = await this.repository.findUser(id)
    if (!user) throw AppError.notFound()
    if (!canSee(actor, user)) throw AppError.forbidden()
    const state = await this.repository.state()
    return {
      ...safeUser(user),
      ...actorFrom(state, user).profile,
      roleIds: state.userRoles.filter((item) => item.userId === id).map((item) => item.roleId),
      extraPermissions: state.extras
        .filter((item) => item.userId === id)
        .map((item) => item.permissionCode),
      managedOrgIds: state.managed.filter((item) => item.userId === id).map((item) => item.orgId),
    }
  }
  /** 批准待审核账号并设置任职及授权；相同授权的重复批准按幂等请求处理。 */
  approve(actor: Actor, id: number, input: AuthorizationInput & Placement & { version: number }) {
    requireAdmin(actor, "system:registration:approve")
    return this.repository.changeUser(
      id,
      actor.user.id,
      "approve-registration",
      (state, target) => {
        const currentActor = fresh(state, actor, "system:registration:approve")
        if (!canSee(currentActor, target)) throw AppError.forbidden()
        // 批准请求可能因重试或并发再次到达；已启用且授权完全一致时视为同一次成功。
        if (target.status === "ACTIVE") {
          if (!sameApproval(state, target, input)) throw AppError.conflict("已审核，授权内容已变化")
          return { patch: {} }
        }
        // 首次批准才校验申请版本；确认管理员看到的申请资料没有被员工再次修改。
        assertVersion(target.version, input.version)
        if (target.status !== "PENDING") throw AppError.conflict("仅待审核账号可批准")
        validateAuthorization(state, input)
        validatePlacement(state, target, input)
        return {
          patch: {
            orgId: input.orgId,
            positionCode: input.positionCode,
            isSupervisor: input.isSupervisor ?? false,
            supervisorId: input.supervisorId,
            dataScope: input.dataScope,
            status: "ACTIVE",
            reviewComment: null,
            reviewedBy: actor.user.id,
            reviewedAt: new Date(),
            // 批准后撤销旧的受限凭证，员工重新登录获取正式业务身份。
            authVersion: target.authVersion + 1,
          },
          authorization: input,
        }
      },
    )
  }
  /** 将待审核申请驳回并保留审核人、时间和必填意见，供员工修改后重提。 */
  reject(actor: Actor, id: number, input: { version: number; comment: string }) {
    requireAdmin(actor, "system:registration:approve")
    return this.repository.changeUser(id, actor.user.id, "reject-registration", (state, target) => {
      const currentActor = fresh(state, actor, "system:registration:approve")
      if (!canSee(currentActor, target)) throw AppError.forbidden()
      assertVersion(target.version, input.version)
      if (target.status !== "PENDING") throw AppError.conflict("仅待审核账号可驳回")
      if (!input.comment.trim()) throw AppError.badRequest("请填写驳回意见")
      return {
        patch: {
          status: "REJECTED",
          reviewComment: input.comment.trim(),
          reviewedBy: actor.user.id,
          reviewedAt: new Date(),
        },
      }
    })
  }
  /** 维护已完成审核人员的基本资料及任职关系，身份授权通过独立接口处理。 */
  updateUser(
    actor: Actor,
    id: number,
    input: Placement & {
      version: number
      name: string
      phone: string
      socialWorkerNo?: string | null
      serviceFieldCode?: string | null
      serviceFieldCodes?: string[]
    },
  ) {
    requireAdmin(actor, "system:user:manage")
    validateServiceFields(input.serviceFieldCodes)
    return this.repository.changeUser(id, actor.user.id, "update-user", (state, target) => {
      const currentActor = fresh(state, actor, "system:user:manage")
      if (!canSee(currentActor, target)) throw AppError.forbidden()
      assertVersion(target.version, input.version)
      if (target.status === "PENDING" || target.status === "REJECTED")
        throw AppError.conflict("请通过注册审核处理此账号")
      validatePlacement(state, target, input)
      return {
        patch: {
          name: input.name,
          phone: input.phone,
          orgId: input.orgId,
          positionCode: input.positionCode,
          supervisorId: input.supervisorId,
          isSupervisor: input.isSupervisor ?? target.isSupervisor,
          socialWorkerNo: input.socialWorkerNo,
          serviceFieldCodes: input.serviceFieldCodes,
          serviceFieldCode: input.serviceFieldCode,
        },
      }
    })
  }
  /** 切换账号启停或离职状态，检查下属及最后管理员约束，并使旧凭证失效。 */
  status(
    actor: Actor,
    id: number,
    input: { version: number; status: "ACTIVE" | "DISABLED" | "LEFT" },
  ) {
    requireAdmin(actor, "system:user:manage")
    return this.repository.changeUser(id, actor.user.id, "change-status", (state, target) => {
      const currentActor = fresh(state, actor, "system:user:manage")
      if (!canSee(currentActor, target)) throw AppError.forbidden()
      assertVersion(target.version, input.version)
      if (target.status === "PENDING" || target.status === "REJECTED")
        throw AppError.conflict("待审核账号需先完成审核")
      protectAdministrator(state, target, input.status)
      if (
        input.status !== "ACTIVE" &&
        state.users.some((user) => user.supervisorId === id && user.status === "ACTIVE")
      )
        throw AppError.conflict("请先为直属下属指定新主管")
      return { patch: { status: input.status, authVersion: target.authVersion + 1 } }
    })
  }
  /** 整体设置启用人员的角色、附加权限及数据范围，保留至少一名启用管理员。 */
  authorize(actor: Actor, id: number, input: AuthorizationInput & { version: number }) {
    requireAdmin(actor, "system:user:authorize")
    return this.repository.changeUser(id, actor.user.id, "authorize-user", (state, target) => {
      const currentActor = fresh(state, actor, "system:user:authorize")
      if (!canSee(currentActor, target)) throw AppError.forbidden()
      assertVersion(target.version, input.version)
      if (target.status !== "ACTIVE") throw AppError.conflict("仅可配置启用账号权限")
      validateAuthorization(state, input)
      protectAdministrator(state, target, target.status, input.roleIds)
      return { patch: { dataScope: input.dataScope }, authorization: input }
    })
  }
  /** 校验组织版本、父级关系和引用，新增或更新节点时禁止循环及团队嵌套。 */
  saveOrg(
    actor: Actor,
    id: number | null,
    input: {
      code: string
      name: string
      parentId: number | null
      type: "HEADQUARTERS" | "DEPARTMENT" | "TEAM"
      status: "ACTIVE" | "DISABLED"
      sortOrder: number
      version?: number
    },
  ) {
    requireAdmin(actor, "system:org:manage")
    return this.repository.changeOrg(id, actor.user.id, input, (state) => {
      fresh(state, actor, "system:org:manage")
      const existing = state.orgs.find((org) => org.id === id)
      if (id && existing) assertVersion(existing.version, input.version!)
      if (
        input.parentId !== null &&
        !state.orgs.some((org) => org.id === input.parentId && org.status === "ACTIVE")
      )
        throw AppError.badRequest("父组织不存在或已停用")
      if (id && descendants(state.orgs, [id]).includes(input.parentId ?? 0))
        throw AppError.conflict("组织关系不能形成循环")
      if (
        id &&
        existing?.type !== input.type &&
        (state.orgs.some((org) => org.parentId === id) ||
          state.users.some((user) => user.orgId === id))
      )
        throw AppError.conflict("已有引用的组织不能变更类型")
      if (
        id &&
        input.status === "DISABLED" &&
        (state.users.some((user) => user.orgId === id) ||
          state.orgs.some((org) => org.parentId === id) ||
          state.managed.some((item) => item.orgId === id))
      )
        throw AppError.conflict("组织仍被人员、下级或负责范围引用")
      // 先在内存中应用本次组织调整，再检查整棵树，覆盖移动上级后形成团队嵌套的情况。
      const simulated = state.orgs
        .filter((org) => org.id !== id)
        .concat({
          ...input,
          id: id ?? -1,
          version: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
      for (const org of simulated.filter((item) => item.type === "TEAM")) {
        if (teamFor(simulated, org.parentId)) throw AppError.conflict("团队不能嵌套在另一团队下")
      }
    })
  }
  /** 仅删除没有人员、下级和负责范围引用的组织，保留引用完整性。 */
  deleteOrg(actor: Actor, id: number, version: number) {
    requireAdmin(actor, "system:org:manage")
    return this.repository.changeOrg(id, actor.user.id, null, (state) => {
      fresh(state, actor, "system:org:manage")
      const target = state.orgs.find((org) => org.id === id)
      if (!target) throw AppError.notFound()
      assertVersion(target.version, version)
      if (
        state.users.some((user) => user.orgId === id) ||
        state.orgs.some((org) => org.parentId === id) ||
        state.managed.some((row) => row.orgId === id)
      )
        throw AppError.conflict("组织仍被引用，请先调整关联")
    })
  }
  /** 查询角色及各角色已分配的权限编码，供管理员维护表单使用。 */
  async roleList(actor: Actor) {
    requireAdmin(actor, "system:role:manage")
    const state = await this.repository.state()
    return state.roles.map((role) => ({
      ...role,
      permissionCodes: state.rolePermissions
        .filter((row) => row.roleId === role.id)
        .map((row) => row.permissionCode),
    }))
  }
  /** 返回可分配的权限目录，供管理员选择角色或个人附加权限。 */
  async permissionList(actor: Actor) {
    requireAdmin(actor, "system:role:manage")
    return (await this.repository.state()).permissions
  }
  /** 新增或更新角色资料，保护内建编码及管理员角色的启用状态。 */
  saveRole(
    actor: Actor,
    id: number | null,
    input: {
      code: string
      name: string
      description: string
      status: "ACTIVE" | "DISABLED"
      version?: number
    },
  ) {
    requireAdmin(actor, "system:role:manage")
    return this.repository.changeRole(id, actor.user.id, input, undefined, (state) => {
      fresh(state, actor, "system:role:manage")
      const target = state.roles.find((role) => role.id === id)
      if (target) {
        assertVersion(target.version, input.version!)
        if (target.builtIn && target.code !== input.code)
          throw AppError.conflict("内建角色编码不可修改")
        if (target.code === "admin" && input.status !== "ACTIVE")
          throw AppError.conflict("管理员角色必须保持启用")
      }
    })
  }
  /** 替换角色的完整权限集合，校验编码及版本，并保护内建管理员权限。 */
  rolePermissions(actor: Actor, id: number, codes: string[], version: number) {
    requireAdmin(actor, "system:role:manage")
    return this.repository.changeRole(id, actor.user.id, null, codes, (state) => {
      fresh(state, actor, "system:role:manage")
      const target = state.roles.find((role) => role.id === id)
      if (!target) throw AppError.notFound()
      assertVersion(target.version, version)
      if (target.code === "admin") throw AppError.conflict("内建管理员权限不可删减")
      if (
        new Set(codes).size !== codes.length ||
        codes.some((code) => !state.permissions.some((item) => item.code === code))
      )
        throw AppError.badRequest("权限编码不存在或重复")
    })
  }
  /** 删除未分配的自定义角色，内建角色及已有人员引用的角色保留。 */
  deleteRole(actor: Actor, id: number, version: number) {
    requireAdmin(actor, "system:role:manage")
    return this.repository.changeRole(id, actor.user.id, null, undefined, (state) => {
      fresh(state, actor, "system:role:manage")
      const target = state.roles.find((role) => role.id === id)
      if (!target) throw AppError.notFound()
      assertVersion(target.version, version)
      if (target.builtIn || state.userRoles.some((item) => item.roleId === id))
        throw AppError.conflict("内建或已分配角色不可删除")
    })
  }
}
export const identityService = new IdentityService()
