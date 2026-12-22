<script setup lang="ts">
import SidebarItem from './SidebarItem.vue'
import { useUserStore } from '@/stores/user'
defineProps<{ active: string; closable?: boolean }>()
const emit = defineEmits<{ navigate: [] }>(),
    store = useUserStore()
</script>
<template>
    <nav class="navigation-menu" aria-label="业务导航">
        <div class="navigation-menu__brand">
            <router-link to="/dashboard" title="返回工作台" @click="emit('navigate')">
                <span class="navigation-menu__brand-mark" aria-hidden="true">温</span>
                <span class="navigation-menu__brand-copy">
                    <strong>温馨社工</strong>
                    <small>服务管理系统</small>
                </span>
            </router-link>
            <el-button v-if="closable" text aria-label="关闭导航菜单" @click="emit('navigate')">
                关闭
            </el-button>
        </div>
        <el-scrollbar class="navigation-menu__scroll">
            <el-menu :default-active="active" router @select="emit('navigate')">
                <el-menu-item
                    index="/dashboard"
                    tabindex="0"
                    @keydown.enter.space.self.prevent="
                        ($event.currentTarget as HTMLElement).click()
                    "
                >
                    <el-icon><HomeFilled /></el-icon>
                    工作台
                </el-menu-item>
                <SidebarItem v-for="item in store.menus" :key="item.path" :node="item" />
            </el-menu>
        </el-scrollbar>
    </nav>
</template>
<style scoped>
.navigation-menu {
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    background: var(--swms-sidebar-bg);
}
.navigation-menu__brand {
    flex-shrink: 0;
    min-height: 60px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 16px;
}
.navigation-menu__brand a {
    color: var(--el-color-white);
    text-decoration: none;
    font-weight: 600;
    font-size: 14px;
    flex: 1;
}
.navigation-menu__brand .el-button {
    color: var(--swms-sidebar-text);
    min-height: 44px;
}
.navigation-menu__scroll {
    flex: 1 1 0;
    min-height: 0;
}
.navigation-menu__scroll :deep(.el-scrollbar__wrap) {
    overscroll-behavior: contain;
}
.navigation-menu__scroll :deep(.el-scrollbar__view) {
    padding-bottom: max(12px, env(safe-area-inset-bottom));
}
.el-menu {
    --el-menu-bg-color: var(--swms-sidebar-bg);
    --el-menu-text-color: var(--swms-sidebar-text);
    --el-menu-hover-text-color: var(--swms-sidebar-active);
    --el-menu-active-color: var(--swms-sidebar-active);
    --el-menu-hover-bg-color: var(--swms-sidebar-hover);
    border-right: none;
}

.navigation-menu__brand a {
    display: flex;
    align-items: center;
    gap: 8px;
}
.navigation-menu__brand .navigation-menu__brand-mark {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    background: var(--swms-sidebar-active);
    color: var(--swms-sidebar-bg);
    border-radius: var(--swms-radius-md);
}
.navigation-menu :deep(.el-menu-item),
.navigation-menu :deep(.el-sub-menu__title) {
    height: 42px;
    line-height: 42px;
    margin: 4px 12px;
    border-radius: var(--swms-sidebar-radius);
    --el-menu-base-level-padding: 12px;
    --el-menu-level-padding: 16px;
}
.navigation-menu :deep(.el-sub-menu__title) {
    margin-top: 12px;
    font-size: var(--swms-font-size-caption);
}
.navigation-menu {
    padding-top: 9px;
    border-right: 1px solid rgba(255, 255, 255, 0.09);
}
.navigation-menu__brand {
    padding: 0 16px;
    gap: 8px;
    margin-bottom: 8px;
}
.navigation-menu__brand a {
    min-width: 0;
    min-height: 48px;
    gap: 9px;
}
.navigation-menu__brand-mark {
    flex: 0 0 33px;
    height: 33px;
    display: grid;
    place-items: center;
    border-radius: 9px;
    background: var(--swms-sidebar-active);
    color: var(--swms-sidebar-bg);
    font-size: 17px;
    font-weight: 750;
}
.navigation-menu__brand-copy {
    min-width: 0;
    display: grid;
    gap: 0;
}
.navigation-menu__brand-copy strong {
    font-size: 13px;
    letter-spacing: 0.02em;
}
.navigation-menu__brand-copy small {
    font-size: 11px;
    color: var(--swms-sidebar-text);
}
.navigation-menu :deep(.el-menu-item),
.navigation-menu :deep(.el-sub-menu__title) {
    min-height: 44px;
    line-height: 44px;
    height: auto;
    margin: 2px 10px;
    font-size: 13px;
    font-weight: 520;
}
.navigation-menu :deep(.el-menu-item > .el-icon),
.navigation-menu :deep(.el-sub-menu__title > .el-icon:not(.el-sub-menu__icon-arrow)) {
    width: 19px;
    height: 19px;
    flex: 0 0 19px;
    font-size: 17px;
    margin-right: 9px;
}
.navigation-menu :deep(.el-sub-menu__title) {
    margin-top: 9px;
    color: var(--swms-sidebar-text);
}
.navigation-menu :deep(.el-sub-menu .el-menu-item) {
    padding-left: 30px !important;
}
.navigation-menu :deep(.el-menu-item.is-active) {
    position: relative;
    background: var(--swms-sidebar-selected);
    color: var(--swms-sidebar-active);
    font-weight: 680;
}
.navigation-menu :deep(.el-menu-item.is-active::before) {
    content: '';
    position: absolute;
    inset-block: 8px;
    inset-inline-start: 3px;
    width: 3px;
    border-radius: 3px;
    background: var(--swms-sidebar-active);
    pointer-events: none;
}
.navigation-menu__brand a:focus-visible,
.navigation-menu__brand button:focus-visible,
.navigation-menu :deep(.el-menu-item:focus-visible),
.navigation-menu :deep(.el-sub-menu__title:focus-visible),
.navigation-menu :deep(.el-sub-menu:focus-visible > .el-sub-menu__title) {
    outline: 2px solid var(--swms-sidebar-active);
    outline-offset: -2px;
}
.navigation-menu :deep(.el-sub-menu:focus-visible) {
    outline: none;
}
</style>
