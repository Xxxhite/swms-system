import * as ElementPlusIconsVue from '@element-plus/icons-vue'
import { createPinia } from 'pinia'
import { createApp } from 'vue'

import { setupRequestAuth } from '@/api/request'
import router from '@/router'
import { setupRouterGuard } from '@/router/guard'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/stores/user'

import App from './App.vue'

import '@/style.css'
import '@/styles/theme.css'
import '@/styles/workspace.css'

const app = createApp(App)

const pinia = createPinia()

app.use(pinia)
let refreshingPermissions = false
let lastFocusRefresh = 0
let lastForbiddenRefresh = 0
setupRequestAuth(
    (message, code) => {
        const current = router.currentRoute.value
        const userStore = useUserStore(pinia)
        const hadProfile = userStore.loaded
        userStore.resetSession()
        // 首次恢复资料失败由守卫处理，保留正在进入的目标地址。
        if (hadProfile && current.path !== '/login') {
            void router.replace({
                path: '/login',
                query: {
                    redirect: current.fullPath,
                    ...(code === 2004 || code === 2005
                        ? { reason: message }
                        : current.path === '/account-status'
                          ? { reason: '审核状态可能已变化，请重新登录查看最新结果。' }
                          : {}),
                },
            })
            // 审核或账号变化已由登录页持久提示承载，不重复弹出可能跨登录残留的提示。
            if ((code === 2004 || code === 2005) && message) return true
        }
        return false
    },
    () => refreshPermissions(true),
)
function refreshPermissions(fromForbidden = false) {
    const userStore = useUserStore(pinia)
    if (
        !userStore.token ||
        !userStore.loaded ||
        refreshingPermissions ||
        userStore.changingActor ||
        Date.now() - (fromForbidden ? lastForbiddenRefresh : lastFocusRefresh) < 1500
    )
        return
    refreshingPermissions = true
    if (fromForbidden) lastForbiddenRefresh = Date.now()
    else lastFocusRefresh = Date.now()
    void userStore
        .loadProfile()
        .then(async () => {
            const current = router.currentRoute.value
            if (userStore.restricted) await router.replace('/account-status')
            else if (
                router.resolve(current.fullPath).name === 'NotFound' &&
                current.name !== 'NotFound'
            ) {
                ElMessage.warning('当前权限已变化，已返回工作台')
                await router.replace('/dashboard')
            }
        })
        .catch(async (error) => {
            // 测试代办失效（责任人被停用或开关关闭）：以真实账号恢复同一登录。
            if (
                userStore.profile?.demo?.effectiveActorId != null &&
                (error as { response?: { status?: number } }).response?.status === 403
            ) {
                try {
                    await userStore.switchDemoActor(null, () => router.replace('/dashboard'))
                    ElMessage.warning('演示代办已失效，已恢复真实管理员身份')
                } catch {
                    /* 仍保留请求层错误，不将普通网络失败当作退出登录 */
                }
            }
        })
        .finally(() => {
            refreshingPermissions = false
        })
}
// 切回窗口获取最新授权，无需实时连接或持续轮询。
window.addEventListener('focus', () => refreshPermissions())
setupRouterGuard()
app.use(router)

for (const [name, component] of Object.entries(ElementPlusIconsVue)) {
    app.component(name, component)
}

app.mount('#app')
