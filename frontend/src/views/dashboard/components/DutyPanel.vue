<script setup lang="ts">
import { ref, onMounted, onActivated } from 'vue'
import { useRouter } from 'vue-router'
import { dashboardApi } from '@/api/modules/dashboard'
import type { DashboardOverview } from '@/api/modules/service/management-report-types'
import { businessDay } from '@/api/modules/service/service-task-types'
import { formatDateTime } from '@/utils/dateTime'
const router = useRouter(),
    data = ref<DashboardOverview>(),
    loading = ref(false),
    failed = ref(false)
let generation = 0
async function load() {
    const request = ++generation
    loading.value = true
    failed.value = false
    try {
        const result = await dashboardApi.overview()
        if (request === generation) data.value = result
    } catch {
        if (request === generation) {
            failed.value = true
            data.value = undefined
        }
    } finally {
        if (request === generation) loading.value = false
    }
}
onMounted(load)
onActivated(() => {
    if (data.value) void load()
})
</script>
<template>
    <section v-loading="loading" aria-label="职责待办">
        <div class="page-header">
            <h2>我的待办与进度</h2>
            <el-button :loading="loading" @click="load">刷新</el-button>
        </div>
        <el-alert v-if="failed" title="待办读取失败，请刷新重试" type="error" :closable="false" />
        <template v-if="data">
            <div class="duties">
                <el-card
                    v-for="g in data.groups"
                    :key="g.key"
                    shadow="never"
                    :class="{ 'duty-empty': !g.error && !g.list.length }"
                >
                    <template #header>
                        <strong>{{ g.title }}</strong>
                        <span class="count" v-if="!g.error">{{ g.total }}</span>
                    </template>
                    <el-alert v-if="g.error" :title="g.error" type="error" :closable="false" />
                    <small v-else-if="!g.list.length">暂无事项</small>
                    <ul v-else>
                        <li v-for="item in g.list" :key="item.key">
                            <el-button
                                v-if="item.href"
                                link
                                type="primary"
                                @click="router.push(item.href)"
                            >
                                {{ item.title }}
                            </el-button>
                            <strong v-else>{{ item.title }}</strong>
                            <p>{{ item.detail }}</p>
                            <small
                                v-if="item.dueDate"
                                :class="{ overdue: item.dueDate < businessDay() }"
                            >
                                计划日期：{{ item.dueDate }}
                            </small>
                        </li>
                    </ul>
                    <small v-if="g.total > g.list.length">
                        显示前{{ g.list.length }}条，进入相应业务可查看全部。
                    </small>
                </el-card>
            </div>
            <el-empty v-if="!data.groups.length" description="暂无可用职责待办" :image-size="48" />
            <el-card v-if="data.events.length" shadow="never">
                <template #header>最近业务动态</template>
                <ul>
                    <li v-for="e in data.events" :key="e.key">
                        <el-button link type="primary" @click="router.push(e.href)">
                            {{ e.title }}
                        </el-button>
                        <small>{{ formatDateTime(e.createdAt) }}</small>
                    </li>
                </ul>
            </el-card>
            <p class="duties-time">更新：{{ formatDateTime(data.generatedAt) }}</p>
        </template>
    </section>
</template>
<style scoped>
h2 {
    margin: 0;
    font-size: var(--swms-font-size-section);
    font-weight: 600;
}
.page-header {
    margin-bottom: 12px;
}
.count {
    display: inline-block;
    margin-left: 8px;
    padding: 0 8px;
    font-size: var(--swms-font-size-caption);
    border-radius: var(--swms-radius-lg);
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
}
.overdue {
    color: var(--swms-danger-text);
}
li p {
    color: var(--el-text-color-regular);
}

.duties {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
    align-items: start;
    gap: 16px;
    margin-bottom: 16px;
}

.duty-empty {
    flex-direction: row;
    min-height: 54px;
    order: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
}
.duty-empty :deep(.el-card__header) {
    padding: 10px 14px;
    border: 0;
}
.duty-empty :deep(.el-card__body) {
    padding: 10px 14px;
    color: var(--el-text-color-secondary);
    flex-shrink: 0;
}
.duties .el-card:not(.duty-empty) {
    border-top: 3px solid var(--el-color-primary);
}
.duties > .el-card:nth-child(1 of :not(.duty-empty)):nth-last-child(1 of :not(.duty-empty)) {
    grid-column: 1/-1;
}
.duties ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    column-gap: 24px;
}
ul {
    list-style: none;
    padding: 0;
    margin: 0;
}
li {
    padding: 10px 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
    overflow-wrap: anywhere;
}
li:last-child {
    border: 0;
}
li .el-button {
    max-width: 100%;
    height: auto;
    line-height: 1.5;
    white-space: normal;
    text-align: left;
}
p {
    margin: 6px 0;
}
small,
.duties-time {
    display: block;
    color: var(--el-text-color-secondary);
    font-size: var(--swms-font-size-caption);
}
@media (max-width: 767px) {
    .duties {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
