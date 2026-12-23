import { AppError } from "@/utils/errors"

/** 代办只访问业务入口与只读基础资料；系统账号维护必须恢复真实管理员。 */
export function parseDemoRequest(request: Request, route: string, header: string) {
  const id = Number(header)
  if (!/^[1-9]\d*$/.test(header) || !Number.isSafeInteger(id))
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
  const requestPath = new URL(request.url).pathname.replace(/^\/api(?=\/)/, "").replace(/\/+$/, "")
  const requestParts = requestPath.split("/")
  const routeParts = routePath.split("/")
  const path = routeParts
    .map((part, index) => {
      if (!part.startsWith(":")) return part
      const value = requestParts[index]
      return value && /^[0-9]+$/.test(value) ? value : part
    })
    .join("/")
  return { id, path }
}
