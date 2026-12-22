<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
    headquartersApi,
    type HeadquartersQuery,
    type HeadquartersRow,
} from '@/api/modules/headquarters/projects'
import { useUserStore } from '@/stores/user'
import { useMock } from '@/api/config'
import PageHeader from '@/components/PageHeader.vue'
import FilterPanel from '@/components/FilterPanel.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import ResponsivePagination from '@/components/ResponsivePagination.vue'

type Stage = 'delivery' | 'closure' | 'finance'
const props = defineProps<{ stage: Stage }>()
const router = useRouter(),
    route = useRoute(),
    store = useUserStore()
const title = computed(
    () => ({ delivery: '计划与成果', closure: '履约与结项', finance: '应收与回款' })[props.stage],
)
const descriptions = {
    delivery: '跨本人负责与参与项目跟进计划准备、指标目标和成果提交；确认仍由指定审批人负责。',
    closure: '围绕履约材料、待核对和结项状态寻找当前责任项目；资料只显示现有权限可见范围。',
    finance: '查看授权项目的有效应收、已到账、未结清及逾期，按项目进入分期与实际到账明细。',
}
const statusLabels: Record<string, string> = {
    PREPARING: '筹备中',
    EXECUTING: '执行中',
    CLOSURE_PENDING: '待结项验收',
    ARCHIVED: '已归档',
    TERMINATION_PENDING: '待审批终止',
    TERMINATED: '已终止',
}
const workFilters = {
    delivery: [
        ['PLAN_PENDING', '待确认计划'],
        ['OUTCOME_DRAFT', '本人待提交成果'],
        ['OUTCOME_RETURNED', '本人退回成果'],
        ['OUTCOME_PENDING', '本人待确认成果'],
    ],
    closure: [
        ['MATERIAL_MISSING', '必需材料未上传'],
        ['MATERIAL_UNCHECKED', '材料待核对'],
        ['MATERIAL_RETURNED', '材料已退回'],
        ['CLOSURE_PENDING', '待结项验收'],
    ],
    finance: [
        ['OVERDUE', '有逾期分期'],
        ['UNSETTLED', '应收尚未结清'],
        ['NO_SCHEDULE', '尚无有效分期'],
    ],
} as const
const statuses = computed(() =>
    Object.entries(statusLabels).filter(
        ([status]) => props.stage !== 'closure' || status !== 'PREPARING',
    ),
)
const permitted = (code: string) => store.hasPermission('headquarters:project:' + code)
const authorized = computed(
    () =>
        permitted('view') &&
        (props.stage !== 'finance' || (permitted('amount') && permitted('receivable-view'))),
)
const filters = reactive({
    keyword: '',
    owner: '',
    materialOwner: '',
    status: '',
    workState: '',
    page: 1,
    pageSize: 10,
})
const rows = ref<HeadquartersRow[]>([]),
    total = ref(0),
    loading = ref(false),
    error = ref(false)
type Summary = {
    state: 'loading' | 'ready' | 'restricted' | 'error'
    lines: string[]
    panel?: string
    action?: string
}
const summaries = ref<Record<number, Summary>>({})
let generation = 0
function queryFromRoute() {
    const str = (k: string) =>
        typeof route.query[k] === 'string' ? (route.query[k] as string) : ''
    const size = Number(str('pageSize'))
    Object.assign(filters, {
        keyword: str('keyword'),
        owner: str('owner'),
        materialOwner: props.stage === 'closure' ? str('materialOwner') : '',
        status: statuses.value.some(([k]) => k === str('status')) ? str('status') : '',
        workState: workFilters[props.stage].some(([k]) => k === str('workState'))
            ? str('workState')
            : '',
        page: Math.max(1, Math.min(1000000, Math.floor(Number(str('page')) || 1))),
        pageSize: [10, 20].includes(size) ? size : 10,
    })
}
function persist(resetPage = false) {
    if (resetPage) filters.page = 1
    const query = Object.fromEntries(
        Object.entries(filters)
            .filter(
                ([k, v]) =>
                    v !== '' && !(k === 'page' && v === 1) && !(k === 'pageSize' && v === 10),
            )
            .map(([k, v]) => [k, String(v)]),
    )
    const target = { path: '/headquarters/' + props.stage, query }
    if (router.resolve(target).fullPath === route.fullPath) void load()
    else void router.push(target)
}
function reset() {
    Object.assign(filters, {
        keyword: '',
        owner: '',
        materialOwner: '',
        status: '',
        workState: '',
        page: 1,
        pageSize: 10,
    })
    persist()
}
function detailLink(row: HeadquartersRow, panel?: string) {
    return {
        path:
            '/headquarters/projects/' +
            row.id +
            '/' +
            (summaries.value[row.id]?.state === 'restricted' ? 'overview' : props.stage),
        query: { ...route.query, from: props.stage, ...(panel ? { panel } : {}) },
    }
}
function setSummary(row: HeadquartersRow, request: number, summary: Summary) {
    if (request === generation) summaries.value = { ...summaries.value, [row.id]: summary }
}
function money(value: string | null) {
    return value === null ? '待配置' : value + ' 元'
}
async function summarize(row: HeadquartersRow, request: number, stage: Stage) {
    try {
        if (stage === 'delivery') {
            const related = row.ownProject || row.memberProject
            if (!related) {
                setSummary(row, request, {
                    state: 'restricted',
                    lines: ['未分配项目参与职责，不显示计划及成果明细。'],
                })
                return
            }
            const plan = await headquartersApi.plan(row.id)
            const metrics = await headquartersApi.metrics(row.id)
            const targeted = metrics.rows.filter((m) => m.target !== null).length
            const lines = [
                plan.plan?.confirmedAt
                    ? '计划基线已确认'
                    : plan.plan
                      ? '计划草稿待确认'
                      : '暂无可见计划',
                '已设目标 ' + targeted + ' / ' + metrics.rows.length + ' 项',
            ]
            let panel =
                row.status === 'PREPARING'
                    ? plan.plan?.confirmedAt && targeted < metrics.rows.length
                        ? 'metrics'
                        : 'plan'
                    : 'metrics'
            let action = row.status === 'PREPARING' ? '进入计划与目标' : '查看执行指标'
            if (
                (row.managerProject || row.memberProject) &&
                permitted('outcome') &&
                row.status !== 'PREPARING'
            ) {
                const outcomes = await headquartersApi.outcomes(row.id)
                const counts = (status: string) =>
                    outcomes.rows.filter((o) => o.status === status).length
                lines.push(
                    '本人最近100条成果：待提交 ' +
                        counts('DRAFT') +
                        ' · 退回 ' +
                        counts('RETURNED') +
                        ' · 待确认 ' +
                        counts('PENDING'),
                )
                if (
                    ['OUTCOME_DRAFT', 'OUTCOME_RETURNED', 'OUTCOME_PENDING'].includes(
                        filters.workState,
                    ) ||
                    row.status === 'EXECUTING'
                ) {
                    panel = 'outcomes'
                    action = '进入成果登记'
                }
            }
            setSummary(row, request, { state: 'ready', lines, panel, action })
        } else if (stage === 'closure') {
            const managed = store.profile?.managedOrgIds.includes(row.ownerOrgId)
            const materialManager =
                (permitted('material-manage') || permitted('material-check')) &&
                (row.managerProject || managed)
            if (!(row.ownProject || row.memberProject || materialManager)) {
                setSummary(row, request, {
                    state: 'restricted',
                    lines: ['暂无材料职责或管理范围。'],
                })
                return
            }
            const materials = await headquartersApi.materials(row.id)
            const required = materials.rows.filter((m) => m.required)
            const missing = required.filter((m) => !m.file).length
            const unchecked = materials.rows.filter(
                (m) => m.file && m.file.reviewStatus === null,
            ).length
            const returned = materials.rows.filter(
                (m) => m.file?.reviewStatus === 'RETURNED',
            ).length
            const lines = [
                '可见必需材料 ' + required.length + ' 项 · 未上传 ' + missing,
                '待核对 ' + unchecked + ' 项 · 已退回 ' + returned,
            ]
            const panel =
                row.managerProject &&
                permitted('closure') &&
                permitted('amount') &&
                row.status === 'CLOSURE_PENDING'
                    ? 'closure'
                    : 'materials'
            setSummary(row, request, {
                state: 'ready',
                lines,
                panel,
                action: panel === 'closure' ? '查看结项说明' : '进入履约材料',
            })
        } else {
            // Server already enforces all amount/receivable and managed-org/assigned gates.
            const result = await headquartersApi.installments(row.id)
            const lines = [
                '有效应收 ' + money(result.receivable),
                '已到账 ' + money(result.paid) + ' · 未结清 ' + money(result.balance),
                '逾期 ' + money(result.overdue) + ' · ' + result.rows.length + ' 个现行期次',
            ]
            setSummary(row, request, {
                state: 'ready',
                lines,
                panel: 'installments',
                action: '查看分期与到账',
            })
        }
    } catch {
        setSummary(row, request, {
            state: 'error',
            lines: ['工作详情未能读取，可重试或进入原项目检查。'],
        })
    }
}
async function load() {
    if (useMock || !authorized.value) return
    const request = ++generation,
        stage = props.stage
    loading.value = true
    error.value = false
    summaries.value = {}
    try {
        const query: HeadquartersQuery = {
            workstage: stage,
            page: filters.page,
            pageSize: filters.pageSize,
            keyword: filters.keyword || undefined,
            owner: filters.owner || undefined,
            status: filters.status || undefined,
            workState: filters.workState || undefined,
            materialOwner: filters.materialOwner || undefined,
        }
        const response = await headquartersApi.list(query)
        if (request !== generation) return
        rows.value = response.list
        total.value = response.total
        summaries.value = Object.fromEntries(
            rows.value.map((r) => [
                r.id,
                { state: 'loading', lines: ['正在读取工作详情…'] } satisfies Summary,
            ]),
        )
        loading.value = false
        let next = 0
        // Bounded concurrency; every detail read retains its existing server permission.
        const current = [...rows.value]
        await Promise.all(
            Array.from({ length: Math.min(3, current.length) }, async () => {
                while (request === generation && next < current.length) {
                    const row = current[next++]!
                    await summarize(row, request, stage)
                }
            }),
        )
    } catch {
        if (request === generation) {
            rows.value = []
            total.value = 0
            error.value = true
        }
    } finally {
        if (request === generation) loading.value = false
    }
}
watch(
    () => route.fullPath,
    () => {
        queryFromRoute()
        void load()
    },
    { immediate: true },
)
</script>
<template>
    <section class="hq-queue">
        <PageHeader :title="title">
            <template #actions><el-button @click="load">刷新</el-button></template>
        </PageHeader>
        <p class="queue-description">{{ descriptions[stage] }}</p>
        <el-alert
            v-if="useMock"
            type="info"
            :closable="false"
            title="总部工作区请切换真实接口模式使用。"
        />
        <el-alert
            v-else-if="!authorized"
            type="warning"
            :closable="false"
            title="当前账号没有本工作区所需授权。"
        />
        <el-card v-else>
            <FilterPanel @submit.prevent="persist(true)">
                <el-form-item label="项目名称／编码">
                    <el-input v-model="filters.keyword" clearable maxlength="150" />
                </el-form-item>
                <el-form-item label="项目负责人／经理">
                    <el-input v-model="filters.owner" clearable maxlength="50" />
                </el-form-item>
                <el-form-item v-if="stage === 'closure'" label="材料责任人">
                    <el-input v-model="filters.materialOwner" clearable maxlength="50" />
                </el-form-item>
                <el-form-item label="项目状态">
                    <el-select v-model="filters.status" clearable placeholder="全部">
                        <el-option
                            v-for="[key, label] in statuses"
                            :key="key"
                            :value="key"
                            :label="label"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item label="处理状态">
                    <el-select v-model="filters.workState" clearable placeholder="全部">
                        <el-option
                            v-for="[key, label] in workFilters[stage]"
                            :key="key"
                            :value="key"
                            :label="label"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item class="filter-form__actions">
                    <el-button type="primary" native-type="submit">查询</el-button>
                    <el-button @click="reset">重置</el-button>
                </el-form-item>
            </FilterPanel>
            <div class="queue-summary" role="status">
                <strong>当前匹配 {{ total }} 个项目</strong>
                <span>筛选匹配全部授权数据；详情摘要按当前分页读取。</span>
            </div>
            <el-alert
                v-if="error"
                type="error"
                title="工作项目加载失败，请重试。"
                :closable="false"
            >
                <el-button link type="primary" @click="load">重新加载</el-button>
            </el-alert>
            <ResponsiveTable v-loading="loading" :data="rows" row-key="id">
                <!-- @vue-generic {HeadquartersRow} -->
                <el-table-column label="项目名称／编码" min-width="190">
                    <template #default="{ row }">
                        <router-link
                            class="queue-project-link"
                            :to="detailLink(row, summaries[row.id]?.panel)"
                        >
                            {{ row.name }}
                        </router-link>
                        <small>{{ row.code }}</small>
                    </template>
                </el-table-column>
                <el-table-column
                    label="项目经理"
                    prop="managerName"
                    min-width="100"
                    show-overflow-tooltip
                />
                <!-- @vue-generic {HeadquartersRow} -->
                <el-table-column label="项目状态" width="110">
                    <template #default="{ row }">
                        <el-tag
                            effect="light"
                            :type="row.status === 'EXECUTING' ? 'success' : 'info'"
                        >
                            {{ statusLabels[row.status ?? ''] ?? '待补录' }}
                        </el-tag>
                    </template>
                </el-table-column>
                <!-- @vue-generic {HeadquartersRow} -->
                <el-table-column
                    :label="
                        stage === 'delivery'
                            ? '计划／成果进展'
                            : stage === 'closure'
                              ? '可见履约材料'
                              : '应收与到账摘要'
                    "
                    min-width="250"
                >
                    <template #default="{ row }">
                        <ul class="queue-lines">
                            <li v-for="line in summaries[row.id]?.lines" :key="line">{{ line }}</li>
                        </ul>
                    </template>
                </el-table-column>
                <!-- @vue-generic {HeadquartersRow} -->
                <el-table-column label="操作" width="132" fixed="right">
                    <template #default="{ row }">
                        <router-link
                            class="queue-project-link"
                            :to="detailLink(row, summaries[row.id]?.panel)"
                        >
                            {{
                                summaries[row.id]?.action ??
                                (summaries[row.id]?.state === 'restricted'
                                    ? '查看概况'
                                    : '查看项目')
                            }}
                        </router-link>
                    </template>
                </el-table-column>
            </ResponsiveTable>
            <ResponsivePagination
                v-model:current-page="filters.page"
                v-model:page-size="filters.pageSize"
                class="table-pagination"
                :total="total"
                :page-sizes="[10, 20]"
                layout="total,sizes,prev,pager,next"
                @size-change="persist(true)"
                @current-change="persist()"
            />
        </el-card>
    </section>
</template>
<style scoped>
.queue-description {
    color: var(--el-text-color-secondary);
    margin: 0 0 16px;
    line-height: 1.6;
}
.queue-summary {
    display: flex;
    gap: 12px;
    align-items: baseline;
    flex-wrap: wrap;
    margin: 8px 0 12px;
}
.queue-summary span,
.queue-project-link + small {
    color: var(--el-text-color-secondary);
    font-size: 12px;
}
.queue-project-link {
    color: var(--el-color-primary);
    font-weight: 600;
    text-decoration: none;
    overflow-wrap: anywhere;
}
.queue-project-link:hover {
    text-decoration: underline;
}
.queue-project-link:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
}
.queue-project-link + small {
    display: block;
    overflow-wrap: anywhere;
    margin-top: 4px;
}
.queue-lines {
    list-style: none;
    padding: 0;
    margin: 0;
    line-height: 1.6;
}
.queue-lines li {
    overflow-wrap: anywhere;
}
</style>
