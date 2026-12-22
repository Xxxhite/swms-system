<script setup lang="ts">
import { statusTag } from '@/utils/statusTag'
import PageHeader from '@/components/PageHeader.vue'
import { useViewport } from '@/composables/useViewport'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import ResponsivePagination from '@/components/ResponsivePagination.vue'
import FilterPanel from '@/components/FilterPanel.vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { PERM } from '@/api/permissions'
import { useMock } from '@/api/config'
import { taskApi } from '@/api/modules/service/tasks'
import {
    taskForms,
    taskStatusLabel,
    emptyCandidates,
    businessDay,
    type Task,
} from '@/api/modules/service/task-types'
import { formatDateTime } from '@/utils/dateTime'
import AssignedTasks from '@/views/service/tasks/components/MyFieldTasks.vue'
import TaskDialog from './components/TaskDialog.vue'
const { isMobile } = useViewport()
const store = useUserStore(),
    route = useRoute(),
    router = useRouter()
const canBrowse = store.hasPermission(PERM.ACTIVITY)
const canRegister = [
    PERM.EXECUTION_VIEW,
    PERM.EXECUTION_MANAGE,
    PERM.MONTHLY_CREATE,
    PERM.MONTHLY_UPDATE,
].every((permission) => store.hasPermission(permission))
const defaultView =
    store.profile?.teamId &&
    store.profile.positionCode !== 'position-4' &&
    !store.profile.isDevSuperadmin
        ? 'mine'
        : 'all'
const view = computed({
    get() {
        const requested = route.query.view
        if (requested === 'all' || requested === 'mine' || requested === 'calendar')
            return requested
        if (requested === 'pending' && canRegister) return requested
        return defaultView
    },
    set(value: string) {
        void router.replace({ query: { ...route.query, view: value } })
    },
})
const rows = ref<Task[]>([]),
    total = ref(0),
    loading = ref(false),
    month = ref(
        route.query.day &&
            /^\d{4}-\d{2}-\d{2}$/.test(String(route.query.day)) &&
            Number.isFinite(Date.parse(String(route.query.day)))
            ? new Date(String(route.query.day) + 'T00:00:00')
            : new Date(),
    ),
    candidates = ref(emptyCandidates()),
    dialog = ref(false)
const query = reactive({
    page: Number(route.query.page) || 1,
    pageSize: Number(route.query.pageSize) || 20,
    projectId: Number(route.query.projectId) || undefined,
    teamId: Number(route.query.teamId) || undefined,
    leaderId: view.value === 'pending' ? undefined : Number(route.query.leaderId) || undefined,
    keyword: String(route.query.keyword ?? ''),
    form: String(route.query.form ?? ''),
    status: view.value === 'pending' ? '' : String(route.query.status ?? ''),
    from: String(route.query.from ?? ''),
    to: String(route.query.to ?? ''),
})
function taskLink(id: number) {
    const filters = Object.fromEntries(
        Object.entries(query).filter(([, v]) => v !== '' && v != null),
    )
    return {
        path: `/activity/${id}`,
        query: {
            ...filters,
            view: view.value,
            day: view.value === 'calendar' ? businessDay(month.value) : undefined,
        },
    }
}
let generation = 0
function calendarRange() {
    const y = month.value.getFullYear(),
        m = month.value.getMonth()
    return {
        from: `${y}-${String(m + 1).padStart(2, '0')}-01`,
        to: new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10),
    }
}
async function load() {
    const seq = ++generation
    if (useMock || !canBrowse) return
    loading.value = true
    try {
        const q = Object.fromEntries(
            Object.entries({
                ...query,
                mine: view.value === 'mine' ? 'true' : undefined,
                pendingRegistration: view.value === 'pending' ? 'true' : undefined,
                ...(view.value === 'calendar' ? calendarRange() : {}),
            }).filter(([, v]) => v !== '' && v !== undefined),
        )
        const result = view.value === 'calendar' ? await taskApi.calendar(q) : await taskApi.list(q)
        if (seq === generation) {
            rows.value = result.list
            total.value = result.total
        }
    } catch {
        /* 请求层提示 */
    } finally {
        if (seq === generation) loading.value = false
    }
}
function search() {
    query.page = 1
    void load()
}
function reset() {
    Object.assign(query, {
        page: 1,
        projectId: undefined,
        teamId: undefined,
        leaderId: undefined,
        keyword: '',
        form: '',
        status: '',
        from: '',
        to: '',
    })
    month.value = new Date()
    search()
}
function daily(day: string) {
    return rows.value.filter(
        (t) =>
            businessDay(new Date(t.startAt)) <= day &&
            businessDay(new Date(Date.parse(t.endAt) - 1)) >= day,
    )
}
const teams = computed(() =>
    candidates.value.teams.filter((t) => !query.projectId || t.projectId === query.projectId),
)
const leaders = computed(() => candidates.value.leaders)
watch(view, () => {
    rows.value = []
    total.value = 0
    query.leaderId = undefined
    query.status = ''
    search()
})
watch(month, search)
watch(
    () => route.query.projectId,
    (value) => {
        query.projectId = Number(value) || undefined
        search()
    },
)
onMounted(async () => {
    void load()
    if (!useMock && canBrowse)
        try {
            candidates.value = await taskApi.candidates()
        } catch {
            /* 请求层提示 */
        }
})
</script>
<template>
    <section class="task-page">
        <PageHeader title="服务任务">
            <template #actions>
                <el-button
                    v-if="
                        store.hasPermission(PERM.EXECUTION_VIEW) &&
                        store.hasPermission(PERM.EXCEPTION_VIEW)
                    "
                    @click="router.push('/activity/exceptions')"
                >
                    异常与核验
                </el-button>
                <el-button
                    v-if="canBrowse && store.hasPermission(PERM.TASK_CREATE)"
                    type="primary"
                    :disabled="useMock"
                    @click="dialog = true"
                >
                    新增服务任务
                </el-button>
            </template>
        </PageHeader>
        <el-card>
            <AssignedTasks v-if="!canBrowse" />
            <template v-else>
                <el-radio-group v-model="view" class="task-page__views" aria-label="任务视图">
                    <el-radio-button value="all">全部任务</el-radio-button>
                    <el-radio-button value="mine">我的任务</el-radio-button>
                    <el-radio-button v-if="canRegister" value="pending">待我登记</el-radio-button>
                    <el-radio-button value="calendar">任务日历</el-radio-button>
                </el-radio-group>
                <el-alert
                    v-if="useMock"
                    title="演示模式仅展示任务入口，任务数据需连接业务系统。"
                    type="info"
                    :closable="false"
                />
                <FilterPanel :inline="true" class="filter-form" @submit.prevent="search">
                    <el-form-item label="任务标题">
                        <el-input v-model="query.keyword" clearable />
                    </el-form-item>
                    <el-form-item label="合同包">
                        <el-select
                            v-model="query.projectId"
                            clearable
                            @change="query.teamId = undefined"
                        >
                            <el-option
                                v-for="p in candidates.projects"
                                :key="p.id"
                                :label="p.name"
                                :value="p.id"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="团队">
                        <el-select v-model="query.teamId" clearable>
                            <el-option
                                v-for="t in teams"
                                :key="`${t.projectId}-${t.teamId}`"
                                :label="t.name"
                                :value="t.teamId"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item v-if="view !== 'pending'" label="负责人">
                        <el-select v-model="query.leaderId" clearable>
                            <el-option
                                v-for="u in leaders"
                                :key="u.id"
                                :label="u.name"
                                :value="u.id"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="服务形式">
                        <el-select v-model="query.form" clearable>
                            <el-option
                                v-for="(label, key) in taskForms"
                                :key="key"
                                :label="label"
                                :value="key"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item v-if="view !== 'pending'" label="安排状态">
                        <el-select v-model="query.status" clearable>
                            <el-option label="待开展" value="SCHEDULED" />
                            <el-option label="已取消" value="CANCELED" />
                        </el-select>
                    </el-form-item>
                    <template v-if="view !== 'calendar'">
                        <el-form-item label="开始日期">
                            <el-date-picker v-model="query.from" value-format="YYYY-MM-DD" />
                        </el-form-item>
                        <el-form-item label="结束日期">
                            <el-date-picker v-model="query.to" value-format="YYYY-MM-DD" />
                        </el-form-item>
                    </template>
                    <el-form-item>
                        <el-button type="primary" native-type="submit">查询</el-button>
                        <el-button @click="reset">重置</el-button>
                    </el-form-item>
                </FilterPanel>
                <div v-loading="loading">
                    <ResponsiveTable v-if="view !== 'calendar'" :data="rows" stripe>
                        <el-table-column label="任务标题" min-width="210">
                            <template #default="{ row }">
                                <RouterLink class="task-title" :to="taskLink(row.id)">
                                    {{ row.title }}
                                </RouterLink>
                                <div>
                                    <el-tag
                                        class="task-state"
                                        :type="statusTag(taskStatusLabel(row as Task))"
                                    >
                                        {{ taskStatusLabel(row as Task) }}
                                    </el-tag>
                                    <el-tag v-if="row.needsRearrangement" type="danger">
                                        需重新安排
                                    </el-tag>
                                    <el-tag v-else-if="row.overdue" type="warning">已逾期</el-tag>
                                </div>
                            </template>
                        </el-table-column>
                        <el-table-column prop="projectName" label="合同包" min-width="170" />
                        <el-table-column prop="teamName" label="团队" min-width="130" />
                        <el-table-column label="形式" width="100">
                            <template #default="{ row }">{{ taskForms[row.form] }}</template>
                        </el-table-column>
                        <el-table-column prop="leaderName" label="负责人" width="110" />
                        <el-table-column label="开始时间" width="170">
                            <template #default="{ row }">
                                {{ formatDateTime(row.startAt) }}
                            </template>
                        </el-table-column>
                        <el-table-column label="结束时间" width="170">
                            <template #default="{ row }">{{ formatDateTime(row.endAt) }}</template>
                        </el-table-column>
                    </ResponsiveTable>
                    <template v-else>
                        <div v-if="isMobile" class="task-page__mobile-calendar">
                            <label>
                                任务日期
                                <el-date-picker
                                    v-model="month"
                                    :clearable="false"
                                    aria-label="任务日期"
                                />
                            </label>
                            <p>
                                {{ businessDay(month) }} ·
                                {{ daily(businessDay(month)).length }}项任务
                            </p>
                            <el-card
                                v-for="t in daily(businessDay(month))"
                                :key="t.id"
                                shadow="never"
                            >
                                <h3>
                                    <RouterLink class="task-title" :to="taskLink(t.id)">
                                        {{ t.title }}
                                    </RouterLink>
                                </h3>
                                <p>
                                    {{ formatDateTime(t.startAt) }} 至 {{ formatDateTime(t.endAt) }}
                                </p>
                                <p>{{ t.projectName }} · {{ t.location }}</p>
                                <el-tag :type="statusTag(taskStatusLabel(t))">
                                    {{ taskStatusLabel(t) }}
                                </el-tag>
                            </el-card>
                            <el-empty
                                v-if="!daily(businessDay(month)).length"
                                description="当天暂无任务"
                            />
                        </div>
                        <el-calendar v-else v-model="month">
                            <template #date-cell="{ data }">
                                <div v-if="data.type === 'current-month'" class="task-page__day">
                                    <span>{{ data.day.slice(-2) }}</span>
                                    <RouterLink
                                        v-for="t in daily(data.day)"
                                        :key="t.id"
                                        class="task-page__calendar-task"
                                        :class="{ 'is-canceled': t.status === 'CANCELED' }"
                                        :to="taskLink(t.id)"
                                        @click.stop
                                    >
                                        {{ t.title }} · {{ taskStatusLabel(t) }}
                                    </RouterLink>
                                </div>
                                <span v-else>{{ data.day.slice(-2) }}</span>
                            </template>
                        </el-calendar>
                    </template>
                    <ResponsivePagination
                        v-if="view !== 'calendar'"
                        v-model:current-page="query.page"
                        v-model:page-size="query.pageSize"
                        :total="total"
                        :page-sizes="[10, 20, 50, 100]"
                        layout="total, sizes, prev, pager, next"
                        @size-change="search"
                        @current-change="load"
                    />
                </div>
                <TaskDialog v-model="dialog" :project-id="query.projectId" @saved="load" />
            </template>
        </el-card>
    </section>
</template>
<style scoped>
.task-title {
    color: var(--el-color-primary);
    text-decoration: none;
    overflow-wrap: anywhere;
}
.task-title:hover,
.task-title:focus-visible {
    text-decoration: underline;
}
.task-state {
    margin-right: 8px;
}

.task-page__views {
    margin: 0 0 12px;
    max-width: 100%;
    flex-wrap: nowrap;
    overflow-x: auto;
}

.task-page__calendar-task {
    display: block;
    width: 100%;
    text-align: left;
    background: var(--el-color-primary-light-9);
    color: var(--el-text-color-primary);
    border: 1px solid var(--el-color-primary-light-5);
    border-radius: 4px;
    padding: 4px;
    margin-top: 4px;
    cursor: pointer;
    font: inherit;
    white-space: normal;
}
.is-canceled {
    opacity: 0.65;
    text-decoration: line-through;
}
.task-page :deep(.el-calendar-day) {
    height: auto;
    min-height: 110px;
}
.task-page :deep(.el-radio-group) {
    margin-bottom: 16px;
}
.task-page__mobile-calendar {
    margin: 16px 0;
}
.task-page__mobile-calendar .el-card {
    margin-bottom: 12px;
}
.task-page__mobile-calendar label {
    display: block;
}
.task-page__mobile-calendar .el-date-editor {
    width: 100%;
}
</style>
