import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'

import { createApiClient, createHttp } from '@/api/client'
import { apiBaseUrl, useMock } from '@/api/config'
import { mockAdapter } from '@/mock'
import {
    getToken,
    getDemoActor,
    getRequestEpoch,
    isActorTransitioning,
    removeToken,
} from '@/utils/auth'

let unauthorizedHandler: ((message?: string, code?: number) => boolean | void) | undefined
let forbiddenHandler: (() => void) | undefined

/** 在应用入口注入状态清理与导航，避免请求层反向依赖 store/router。 */
export function setupRequestAuth(
    handler: (message?: string, code?: number) => boolean | void,
    forbidden?: () => void,
): void {
    unauthorizedHandler = handler
    forbiddenHandler = forbidden
}

const instance = createApiClient({
    baseURL: apiBaseUrl,
    ...(useMock ? { adapter: mockAdapter } : {}),
    getToken,
    getDemoActor,
    getRequestEpoch,
    isActorTransitioning,
    onUnauthorized: (message, code) => {
        removeToken()
        return unauthorizedHandler?.(message, code)
    },
    onForbidden: () => forbiddenHandler?.(),
    onError: (message) => {
        ElMessage.error({ message, grouping: true })
    },
})

export const http = createHttp(instance)
export default instance
