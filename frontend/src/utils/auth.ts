/**
 * 登录凭证的本地存取。
 * token 存储在 localStorage，用于刷新页面后恢复会话。
 * src/api/client.ts 的请求拦截器读取 token，并附加 Authorization: Bearer 请求头。
 */
const TOKEN_KEY = 'swms_token'
// 代办身份只属于当前标签页；真实登录凭证仍保持不变。
let demoActorId: number | null = null
let transitioning = false
let requestEpoch = 0
export const getRequestEpoch = () => requestEpoch
export const isActorTransitioning = () => transitioning
export function setActorTransitioning(value: boolean) {
    transitioning = value
}
export const getDemoActor = () => demoActorId
export function setDemoActor(id: number | null) {
    if (demoActorId !== id) requestEpoch++
    demoActorId = id
}

/** 读取本地登录凭证，无记录时返回空字符串。 */
export function getToken(): string {
    return localStorage.getItem(TOKEN_KEY) ?? ''
}

/** 保存登录凭证，供后续请求及刷新恢复使用。 */
export function setToken(token: string): void {
    requestEpoch++
    localStorage.setItem(TOKEN_KEY, token)
}

/** 移除本地凭证；用户资料与动态路由另由 store 清理。 */
export function removeToken(): void {
    requestEpoch++
    localStorage.removeItem(TOKEN_KEY)
    setActorTransitioning(false)
    setDemoActor(null)
}
