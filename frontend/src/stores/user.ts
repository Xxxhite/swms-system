import { defineStore } from 'pinia'
import { computed, nextTick, ref } from 'vue'

import { authApi } from '@/api/modules/auth'
import type { CurrentUser, DataScope, LoginPayload } from '@/api/types'
import { clearLayout, installLayout } from '@/router'
import { filterMenuTree, menuTree } from '@/router/routes'
import {
    getToken,
    getDemoActor,
    setDemoActor,
    setActorTransitioning,
    removeToken,
    setToken,
} from '@/utils/auth'

/** 数据范围编码对应的界面展示文本 */
const dataScopeLabels: Record<DataScope, string> = {
    ALL: '全部数据',
    TEAM: '本团队数据',
    SUBTREE: '负责组织及下级数据',
    SELF: '仅本人数据',
}

export const useUserStore = defineStore('user', () => {
    const token = ref(getToken())
    const profile = ref<CurrentUser | null>(null)
    /** 用户资料加载标志；路由守卫据此决定是否恢复资料与权限路由 */
    const loaded = ref(false)
    const changingActor = ref(false)
    let profileLoad: Promise<void> | undefined

    // 账号能登录不一定已获业务访问资格，待审核和被驳回账号统一进入审核状态页。
    const restricted = computed(() => profile.value !== null && profile.value.status !== 'ACTIVE')
    const homePath = computed(() => (restricted.value ? '/account-status' : '/dashboard'))
    // 即使受限身份响应误带权限，前端也保持菜单和业务入口为空。
    const permissions = computed(() => (restricted.value ? [] : (profile.value?.permissions ?? [])))
    // 侧栏与工作台共用过滤后的菜单，保持功能入口与动态路由权限一致。
    const menus = computed(() => filterMenuTree(menuTree, permissions.value))
    const dataScopeText = computed(() => {
        const scope = profile.value?.dataScope
        if (!scope) return ''
        return scope === 'TEAM'
            ? `${dataScopeLabels[scope]}（${profile.value?.teamName ?? ''}）`
            : dataScopeLabels[scope]
    })

    /** 控制前端按钮展示；实际操作还需通过后端的动作权限和数据范围校验。 */
    function hasPermission(code?: string): boolean {
        return !code || permissions.value.includes(code)
    }

    /** 应用用户资料时同步安装权限路由，避免资料与可访问页面不一致。 */
    function applyProfile(user: CurrentUser): void {
        const previous = profile.value
        const changed =
            !previous ||
            previous.id !== user.id ||
            previous.status !== user.status ||
            [...previous.permissions].sort().join('|') !== [...user.permissions].sort().join('|')
        profile.value = user
        loaded.value = true
        if (!changed) return
        // 资料刷新也可能使账号转为受限状态，此时需移除上一份身份安装的业务路由。
        if (user.status === 'ACTIVE') installLayout(user.permissions)
        else clearLayout()
    }

    /** 登录成功后先保存凭证，再应用身份资料并装配对应权限路由。 */
    async function login(payload: LoginPayload): Promise<void> {
        const result = await authApi.login(payload)
        setDemoActor(null)
        setToken(result.token)
        token.value = result.token
        applyProfile(result.user)
    }

    /** 刷新页面后用本地 token 恢复登录态 */
    async function loadProfile(): Promise<void> {
        if (profileLoad) return profileLoad
        const currentToken = token.value
        const currentActor = getDemoActor()
        const load = (async () => {
            const user = await authApi.profile()
            if (!token.value || token.value !== currentToken || getDemoActor() !== currentActor)
                throw new Error('登录状态已变更')
            applyProfile(user)
        })()
        profileLoad = load
        try {
            await load
        } finally {
            if (profileLoad === load) profileLoad = undefined
        }
    }

    /** 仅服务端允许的测试超管可切换；不签发他人凭证，始终以当前登录票据请求。 */
    async function switchDemoActor(
        id: number | null,
        afterProfile?: () => Promise<unknown>,
    ): Promise<void> {
        if (!profile.value?.demo?.enabled || changingActor.value) return
        changingActor.value = true
        setActorTransitioning(true)
        // 卸载旧责任人的页面，使身份更新过程不能发出旧页面业务请求。
        await nextTick()
        const previous = getDemoActor()
        try {
            if (profileLoad) await profileLoad
            setDemoActor(id)
            await loadProfile()
        } catch (error) {
            if (token.value) setDemoActor(previous)
            setActorTransitioning(false)
            changingActor.value = false
            throw error
        }
        try {
            await afterProfile?.()
        } finally {
            setActorTransitioning(false)
            changingActor.value = false
        }
    }

    /** 清理本地凭证、用户资料与动态路由，供会话失效和主动退出共用。 */
    function resetSession(): void {
        removeToken()
        token.value = ''
        profileLoad = undefined
        profile.value = null
        loaded.value = false
        clearLayout()
    }

    /** 记录退出并确保清理本地会话，接口失败也完成退出。 */
    async function logout(): Promise<void> {
        try {
            await authApi.logout()
        } finally {
            // 登出接口失败时仍清理本地会话。
            resetSession()
        }
    }

    return {
        token,
        profile,
        restricted,
        homePath,
        loaded,
        permissions,
        menus,
        dataScopeText,
        hasPermission,
        login,
        loadProfile,
        changingActor,
        switchDemoActor,
        resetSession,
        logout,
    }
})
