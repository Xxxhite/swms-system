import { jwt } from "@elysiajs/jwt"
import { Elysia, t } from "elysia"
import {
  identityService,
  withDemoProfile,
  type IdentityService,
} from "@/modules/identity/identity.service"
import { AppError } from "@/utils/errors"
import { env } from "@/utils/env"

/** 声明路由的账号要求；受限账号仅访问本人资料、申请和退出等白名单。 */
export type AuthenticationMode = "active" | "restricted"

/** 提供声明式认证及类型化 actor，保留 authenticate 供尚未迁移的路由使用。 */
export function createAuthentication(
  identities: IdentityService = identityService,
  secret = env.jwtSecret,
) {
  const tokens = jwt({
    name: "jwt",
    secret: secret || crypto.randomUUID(),
    schema: t.Object({
      authVersion: t.Integer(),
      loginStatus: t.Optional(
        t.Union([t.Literal("ACTIVE"), t.Literal("PENDING"), t.Literal("REJECTED")]),
      ),
    }),
  })
  const authenticate = async (
    authorization: string | undefined,
    request: Request,
    route: string,
    demoActorHeader: string | undefined,
    allowRestricted = false,
  ) => {
    if (!secret) throw AppError.unauthorized("请先配置后端认证密钥")
    if (!authorization?.startsWith("Bearer ")) throw AppError.unauthorized()
    const payload = await tokens.decorator.jwt.verify(authorization.slice(7))
    if (!payload || !payload.sub || !Number.isSafeInteger(Number(payload.sub)))
      throw AppError.tokenExpired()
    // 每次请求重新读取账号版本、状态和有效授权，改密、停用后旧凭证立即失效。
    const actor = await identities.actor(Number(payload.sub))
    if (actor.user.status === "DISABLED" || actor.user.status === "LEFT")
      throw AppError.accountDisabled()
    if (actor.user.authVersion !== payload.authVersion) {
      if (
        actor.user.status === "ACTIVE" &&
        (payload.loginStatus === "PENDING" || payload.loginStatus === "REJECTED")
      )
        throw AppError.authorizationChanged()
      throw AppError.tokenExpired()
    }
    if (!allowRestricted && actor.user.status !== "ACTIVE")
      throw AppError.forbidden("账号尚未通过审核")
    if (demoActorHeader === undefined) return withDemoProfile(actor)

    const id = Number(demoActorHeader)
    if (!/^[1-9]\d*$/.test(demoActorHeader) || !Number.isSafeInteger(id))
      throw AppError.badRequest("代办人员标识无效")
    // 以 Elysia 已匹配的路由模板限制代办入口；不因原始地址编码或新路由而默认放行。
    const routePath = route.replace(/^\/api(?=\/)/, "").replace(/\/+$/, "")
    const read = request.method === "GET" || request.method === "HEAD"
    const businessRoute =
      /^\/(analysis|approvals|dashboard|execution|files|headquarters|knowledge|management-followups|projects|resources|service)(\/|$)/.test(
        routePath,
      )
    const identityRead =
      read &&
      /^\/(dictionaries|orgs|permissions|regions|registrations|roles|system|users)(\/|$)/.test(
        routePath,
      )
    if (
      !businessRoute &&
      !identityRead &&
      !(routePath === "/auth/profile" && request.method === "GET")
    )
      throw AppError.forbidden("请先恢复管理员身份再执行账号或系统管理操作")
    // 只留匹配模板及数字业务标识，拒绝把原始查询、凭证或自由输入写进日志。
    const requestPath = new URL(request.url).pathname
      .replace(/^\/api(?=\/)/, "")
      .replace(/\/+$/, "")
    const routeParts = routePath.split("/")
    const path = routeParts
      .map((part, index) => {
        if (!part.startsWith(":")) return part
        const value = requestPath.split("/")[index]
        return value && /^[0-9]+$/.test(value) ? value : part
      })
      .join("/")
    return identities.delegate(actor, id, request.method, path)
  }

  return new Elysia({ name: "authentication" })
    .use(tokens)
    .derive({ as: "scoped" }, ({ headers, request, route }) => ({
      // 仅本人资料、申请重提等白名单接口显式传 true，允许待审核或被驳回账号访问。
      authenticate: (allowRestricted = false) =>
        authenticate(
          headers.authorization,
          request,
          route,
          headers["x-swms-demo-actor"],
          allowRestricted,
        ),
    }))
    .macro({
      auth: (mode: AuthenticationMode) => ({
        resolve: async ({ headers, request, route }) => ({
          actor: await authenticate(
            headers.authorization,
            request,
            route,
            headers["x-swms-demo-actor"],
            mode === "restricted",
          ),
        }),
      }),
    })
}
