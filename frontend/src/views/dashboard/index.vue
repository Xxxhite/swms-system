<script setup lang="ts">
import { computed } from 'vue'
import { positionLabel } from '@/constants/personnel'
import { useMock } from '@/api/config'
import PageHeader from '@/components/PageHeader.vue'
import HeadquartersFollowups from '../analysis/components/HeadquartersFollowups.vue'
import DutyPanel from './components/DutyPanel.vue'
import { useUserStore } from '@/stores/user'
import ShortcutItem from './components/ShortcutItem.vue'

const userStore = useUserStore()
const displayName = computed(() => userStore.profile?.name?.trim() || '用户')
const teamName = computed(
    () => userStore.profile?.teamName?.trim() || userStore.profile?.orgName || '未设置',
)
const roleNames = computed(
    () =>
        positionLabel(userStore.profile?.positionCode) ||
        userStore.profile?.roleNames.join('、') ||
        '未设置',
)
</script>

<template>
    <div class="dashboard">
        <PageHeader
            :title="`${displayName}，你好`"
            :description="`${teamName} · ${roleNames} · ${userStore.dataScopeText || '未设置'}`"
        />

        <DutyPanel />
        <HeadquartersFollowups
            v-if="
                [
                    'analysis:view',
                    'analysis:report:view',
                    'headquarters:project:view',
                    'headquarters:project:followup-view',
                ].every((p) => userStore.hasPermission(p))
            "
            overview
        />
        <section aria-labelledby="shortcuts-title">
            <h2 id="shortcuts-title" class="dashboard__section-title">常用功能</h2>
            <div v-if="userStore.menus.length" class="dashboard__shortcuts">
                <section
                    v-for="menu in userStore.menus"
                    :key="menu.path"
                    class="dashboard__module"
                    :class="{ 'dashboard__module--group': menu.children?.length }"
                    :aria-label="menu.title"
                >
                    <template v-if="menu.children?.length">
                        <h3>{{ menu.title }}</h3>
                        <div class="dashboard__module-items">
                            <shortcut-item
                                v-for="child in menu.children"
                                :key="child.path"
                                :node="child"
                            />
                        </div>
                    </template>
                    <shortcut-item v-else :node="menu" />
                </section>
            </div>
            <el-empty v-else description="暂无可用功能，请联系管理员配置权限。" />
        </section>

        <el-alert
            v-if="useMock"
            type="info"
            show-icon
            :closable="false"
            title="当前为演示环境，数据为模拟数据。"
        />
    </div>
</template>

<style scoped>
.dashboard {
    display: grid;
    gap: 24px;
    grid-template-columns: minmax(0, 1fr);
}
.dashboard > .page-header {
    margin-bottom: 0;
}
.dashboard__section-title {
    margin: 0 0 14px;
    font-size: var(--swms-font-size-section);
    color: var(--el-text-color-primary);
}
.dashboard__shortcuts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 16px;
}
.dashboard__module {
    padding: 16px;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--swms-radius-md);
    box-shadow: var(--swms-shadow-card);
    background: var(--el-bg-color);
}
.dashboard__module--group {
    grid-column: 1 / -1;
}
.dashboard__module h3 {
    margin: 0 0 14px;
    font-size: var(--swms-font-size-card);
    color: var(--el-text-color-primary);
}
.dashboard__module-items {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 14px;
}
@media (max-width: 767px) {
    .dashboard__shortcuts,
    .dashboard__module-items {
        grid-template-columns: minmax(0, 1fr);
    }
}
.dashboard > .page-header {
    padding: 20px;
    border: 1px solid #d7e8de;
    border-left: 4px solid #1f7a6e;
    border-radius: 12px;
    background: linear-gradient(112deg, #e6f2eb 0%, #f7faf3 85%);
}
.dashboard__module {
    border-radius: 12px;
}
</style>
