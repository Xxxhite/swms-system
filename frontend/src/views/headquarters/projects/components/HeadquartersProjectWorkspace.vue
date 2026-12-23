<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'

import {
    headquartersApi,
    type HeadquartersDimensionOptions,
    type HeadquartersQuery,
    type HeadquartersRow,
} from '@/api/modules/headquarters/projects'
import HeadquartersInstallmentsDialog from '../../finance/components/HeadquartersInstallmentsDialog.vue'
import HeadquartersDispositionDialog from '../../closure/components/HeadquartersDispositionDialog.vue'
import HeadquartersClosureDialog from '../../closure/components/HeadquartersClosureDialog.vue'
import HeadquartersAssessmentDialog from '../../closure/components/HeadquartersAssessmentDialog.vue'
import HeadquartersMaterialsDialog from '../../closure/components/HeadquartersMaterialsDialog.vue'
import HeadquartersChangesDialog from '../../closure/components/HeadquartersChangesDialog.vue'
import HeadquartersOutcomesDialog from '../../delivery/components/HeadquartersOutcomesDialog.vue'
import HeadquartersMetricsDialog from '../../delivery/components/HeadquartersMetricsDialog.vue'
import HeadquartersPlanDialog from '../../delivery/components/HeadquartersPlanDialog.vue'
import HeadquartersDimensionsDialog from './HeadquartersDimensionsDialog.vue'
import HeadquartersMembersDialog from './HeadquartersMembersDialog.vue'
import HeadquartersDraftDialog from './HeadquartersDraftDialog.vue'
import HeadquartersInitiationDialogs from './HeadquartersInitiationDialogs.vue'
import { useUserStore } from '@/stores/user'
import PageHeader from '@/components/PageHeader.vue'
import FilterPanel from '@/components/FilterPanel.vue'
import RegionSelect from '@/components/RegionSelect.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import ResponsivePagination from '@/components/ResponsivePagination.vue'

defineOptions({ name: 'HeadquartersProjects' })

const categories = { HEADQUARTERS: '总部', FUND: '基金' }
const statuses: Record<string, string> = {
    DRAFT: '草稿',
    PENDING: '待立项审批',
    PREPARING: '筹备中',
    EXECUTING: '执行中',
    CLOSURE_PENDING: '待结项验收',
    ARCHIVED: '已归档',
    TERMINATION_PENDING: '待审批终止',
    TERMINATED: '已终止',
    RETURNED: '已退回',
    UNFILLED: '待补录',
}
const initialFilters = () => ({
    keyword: '',
    category: undefined,
    owner: '',
    serviceFieldCode: undefined,
    objectCode: undefined,
    brandCode: undefined,
    regionCode: undefined,
    status: undefined,
    dateFrom: undefined,
    dateTo: undefined,
})
const query = reactive<HeadquartersQuery>({ page: 1, pageSize: 20, ...initialFilters() })
let activeFilters = { ...query }
const rows = ref<HeadquartersRow[]>([])
const total = ref(0)
const loading = ref(false)
const dateError = ref('')
const store = useUserStore()
const route = useRoute()
const router = useRouter()
const sections = [
    ['overview', '项目概况'],
    ['delivery', '计划与成果'],
    ['closure', '履约与结项'],
    ['finance', '应收与回款'],
] as const
type Section = (typeof sections)[number][0]
const section = computed(() => sections.find(([key]) => route.path.endsWith('/' + key))?.[0])
const isLedger = computed(() => route.path === '/headquarters/projects')
const projectId = computed(() => Number(route.params.id))
const detail = ref<HeadquartersRow>()
const loadError = ref(false)
const panelRevision = ref(0)
async function refreshPanel() {
    try {
        await ElMessageBox.confirm('重新加载将放弃本区未保存的内容。', '刷新当前分区', {
            type: 'warning',
        })
        panelRevision.value++
        void load()
    } catch {
        /* 用户取消 */
    }
}
const panelKey = computed(() => (typeof route.query.panel === 'string' ? route.query.panel : ''))
function ledgerQuery() {
    const { panel: _panel, ...filters } = route.query
    void _panel
    return filters
}
function navigateProject(id: number, section: Section = 'overview', panel?: string) {
    void router.push({
        path: '/headquarters/projects/' + id + '/' + section,
        query: { ...ledgerQuery(), ...(panel ? { panel } : {}) },
    })
}
function navigateApprovals(panel?: string) {
    void router.push({
        path: '/headquarters/approvals',
        query: { ...ledgerQuery(), ...(panel ? { panel } : {}) },
    })
}
const returnStage = computed(() =>
    ['delivery', 'closure', 'finance'].includes(String(route.query.from))
        ? String(route.query.from)
        : '',
)
const returnTitle = computed(() =>
    returnStage.value === 'delivery'
        ? '返回计划与成果'
        : returnStage.value === 'closure'
          ? '返回履约与结项'
          : returnStage.value === 'finance'
            ? '返回应收与回款'
            : '返回项目台账',
)
function backToLedger() {
    const { from: _from, ...filters } = ledgerQuery()
    void _from
    void router.push({
        path: returnStage.value ? '/headquarters/' + returnStage.value : '/headquarters/projects',
        query: filters,
    })
}
function parseLedger() {
    const input = route.query
    const string = (key: string) =>
        typeof input[key] === 'string' ? (input[key] as string) : undefined
    const size = Number(string('pageSize'))
    Object.assign(query, initialFilters(), {
        page: Math.max(1, Math.min(1000000, Math.floor(Number(string('page')) || 1))),
        pageSize: [10, 20, 50, 100].includes(size) ? size : 20,
        keyword: string('keyword') ?? '',
        owner: string('owner') ?? '',
        category: ['HEADQUARTERS', 'FUND'].includes(string('category') ?? '')
            ? string('category')
            : undefined,
        status: string('status'),
        regionCode: string('regionCode'),
        serviceFieldCode: string('serviceFieldCode'),
        objectCode: string('objectCode'),
        brandCode: string('brandCode'),
        dateFrom: string('dateFrom'),
        dateTo: string('dateTo'),
    })
    activeFilters = { ...query }
}
function persistLedger() {
    const target = Object.fromEntries(
        Object.entries(activeFilters)
            .filter(
                ([key, value]) =>
                    key !== 'page' && key !== 'pageSize' && value != null && value !== '',
            )
            .map(([key, value]) => [key, String(value)]),
    )
    if (query.page !== 1) target.page = String(query.page)
    if (query.pageSize !== 20) target.pageSize = String(query.pageSize)
    const resolved = router.resolve({ path: '/headquarters/projects', query: target })
    if (resolved.fullPath === route.fullPath) void load()
    else void router.push({ path: '/headquarters/projects', query: target })
}

const canView = computed(() => store.hasPermission('headquarters:project:view'))
let generation = 0

async function load() {
    if (!canView.value) return
    const request = ++generation
    loading.value = true
    loadError.value = false
    try {
        if (!isLedger.value) {
            const id = projectId.value
            if (!Number.isInteger(id) || id < 1 || id > 4294967295) {
                detail.value = undefined
                return
            }
            const result = await headquartersApi.list({ projectId: id, page: 1, pageSize: 1 })
            if (request === generation) detail.value = result.list.find((r) => r.id === id)
            return
        }
        const result = await headquartersApi.list({
            ...activeFilters,
            page: query.page,
            pageSize: query.pageSize,
        })
        if (request === generation) {
            rows.value = result.list
            total.value = result.total
        }
    } catch {
        if (request === generation) {
            loadError.value = true
            if (!isLedger.value) detail.value = undefined
        }
    } finally {
        if (request === generation) loading.value = false
    }
}
function search() {
    dateError.value =
        query.dateFrom && query.dateTo && query.dateFrom > query.dateTo
            ? '开始日期不能晚于结束日期'
            : ''
    if (dateError.value) return
    query.page = 1
    activeFilters = { ...query }
    persistLedger()
}
function reset() {
    Object.assign(query, initialFilters())
    search()
}
function changeSize() {
    query.page = 1
    persistLedger()
}

const canDraft = computed(() => canView.value && store.hasPermission('headquarters:project:draft'))
const draftEditor = ref<InstanceType<typeof HeadquartersDraftDialog>>()

const canSubmit = computed(
    () => canDraft.value && store.hasPermission('headquarters:project:submit'),
)
const canApprove = computed(() => store.hasPermission('headquarters:project:approve'))
const canManageMembers = computed(
    () => canView.value && store.hasPermission('headquarters:project:members'),
)
const canRegisterOutcome = computed(
    () => canView.value && store.hasPermission('headquarters:project:outcome'),
)
const canReviewOutcomes = computed(
    () => canView.value && store.hasPermission('headquarters:project:outcome-review'),
)
const canRequestChange = computed(
    () => canView.value && store.hasPermission('headquarters:project:change'),
)
const canReviewChanges = computed(
    () => canView.value && store.hasPermission('headquarters:project:change-review'),
)
const canAccessMaterialAdministration = computed(
    () =>
        canView.value &&
        (store.hasPermission('headquarters:project:material-manage') ||
            store.hasPermission('headquarters:project:material-check')),
)
const canAssess = computed(
    () => canView.value && store.hasPermission('headquarters:project:assessment'),
)
const canSubmitClosure = computed(
    () =>
        canView.value &&
        store.hasPermission('headquarters:project:closure') &&
        store.hasPermission('headquarters:project:amount'),
)
const canTerminate = computed(
    () => canView.value && store.hasPermission('headquarters:project:terminate'),
)
const canReviewClosure = computed(
    () =>
        canView.value &&
        store.hasPermission('headquarters:project:closure-review') &&
        store.hasPermission('headquarters:project:amount'),
)
const canReviewTermination = computed(
    () => canView.value && store.hasPermission('headquarters:project:terminate-review'),
)
const canViewReceivables = computed(
    () =>
        canView.value &&
        store.hasPermission('headquarters:project:amount') &&
        store.hasPermission('headquarters:project:receivable-view'),
)
const canReviewReceipts = computed(
    () => canView.value && store.hasPermission('headquarters:project:receipt-review'),
)
const historyStates = [
    'EXECUTING',
    'CLOSURE_PENDING',
    'ARCHIVED',
    'TERMINATION_PENDING',
    'TERMINATED',
]
const initiationEditor = ref<InstanceType<typeof HeadquartersInitiationDialogs>>()

const canManageDimensions = computed(
    () => canView.value && store.hasPermission('headquarters:project:dimensions'),
)
const dimensionOptions = ref<HeadquartersDimensionOptions>({
    serviceFields: [],
    objectTypes: [],
    brands: [],
})
const approvalOptions = computed(() =>
    [
        { key: 'initiation', label: '立项审批', allowed: canApprove.value },
        { key: 'outcomes', label: '成果确认', allowed: canReviewOutcomes.value },
        { key: 'changes', label: '项目变更', allowed: canReviewChanges.value },
        { key: 'closure', label: '结项验收', allowed: canReviewClosure.value },
        { key: 'termination', label: '终止审批', allowed: canReviewTermination.value },
        { key: 'receipts', label: '到账更正', allowed: canReviewReceipts.value },
    ].filter((item) => item.allowed),
)
const visibleSections = computed(() =>
    sections.filter(([key]) => key !== 'finance' || canViewReceivables.value),
)
const workOptions = computed(() => {
    const row = detail.value
    if (!row) return []
    const status = row.status ?? ''
    const editable = ['DRAFT', 'RETURNED', 'PREPARING'].includes(status)
    const plan =
        (row.ownProject || row.memberProject) && ['PREPARING', ...historyStates].includes(status)
    const historical = historyStates.includes(status)
    const options = {
        overview: [
            { key: 'summary', label: '基本资料', allowed: true },
            {
                key: 'members',
                label: '成员分工',
                allowed: canManageMembers.value && row.ownProject && editable,
            },
            {
                key: 'dimensions',
                label: '地区维度',
                allowed: canManageDimensions.value && row.ownProject && editable,
            },
        ],
        delivery: [
            { key: 'plan', label: '实施计划', allowed: plan },
            { key: 'metrics', label: '指标口径', allowed: plan },
            {
                key: 'outcomes',
                label: '成果登记',
                allowed:
                    canRegisterOutcome.value &&
                    (row.managerProject || row.memberProject) &&
                    historical,
            },
        ],
        closure: [
            {
                key: 'changes',
                label: '项目变更',
                allowed: canRequestChange.value && row.ownProject && historical,
            },
            {
                key: 'materials',
                label: '内部材料',
                allowed:
                    (row.ownProject ||
                        row.memberProject ||
                        canAccessMaterialAdministration.value) &&
                    historical,
            },
            { key: 'assessment', label: '可选评估', allowed: canAssess.value && historical },
            {
                key: 'closure',
                label: '结项说明',
                allowed: canSubmitClosure.value && row.managerProject && historical,
            },
            {
                key: 'termination',
                label: '项目终止',
                allowed: canTerminate.value && row.ownProject && historical,
            },
        ],
        finance: [
            {
                key: 'installments',
                label: '应收分期与到账',
                allowed:
                    canViewReceivables.value && ['PREPARING', ...historyStates].includes(status),
            },
        ],
    }
    return options[section.value ?? 'overview'].filter((item) => item.allowed)
})
const workPanel = computed(
    () => workOptions.value.find((p) => p.key === panelKey.value)?.key ?? workOptions.value[0]?.key,
)
function selectWork(panel: string) {
    if (detail.value && section.value) navigateProject(detail.value.id, section.value, panel)
}
function finishOverviewEdit() {
    selectWork('summary')
    void load()
}
watch(
    () => route.fullPath,
    (_next, previous) => {
        if (isLedger.value) {
            parseLedger()
            void load()
        } else if (
            !detail.value ||
            detail.value.id !== projectId.value ||
            ['/headquarters/projects', '/headquarters/approvals'].includes(
                previous.split('?')[0] ?? '',
            )
        ) {
            detail.value = undefined
            void load()
        }
    },
)
onMounted(() => {
    if (isLedger.value) parseLedger()
    void load()
    if (canView.value)
        void headquartersApi
            .dimensionOptions()
            .then((options) => {
                dimensionOptions.value = options
            })
            .catch(() => {
                /* 请求层已提示 */
            })
})
</script>

<template>
    <section>
        <PageHeader :title="isLedger ? '总部项目台账' : (detail?.name ?? '总部项目详情')">
            <template #actions>
                <el-button v-if="!isLedger" @click="backToLedger">{{ returnTitle }}</el-button>
                <el-button v-if="!isLedger && detail" @click="refreshPanel">刷新本区</el-button>

                <el-button
                    v-if="isLedger && canDraft"
                    type="primary"
                    @click="draftEditor?.newDraft()"
                >
                    新建草稿
                </el-button>
                <el-button v-if="approvalOptions.length" @click="navigateApprovals()">
                    审批中心
                </el-button>
            </template>
        </PageHeader>
        <el-card v-if="isLedger">
            <el-alert
                v-if="!canView"
                title="当前账号没有总部项目台账权限。"
                type="warning"
                :closable="false"
            />
            <template v-else>
                <FilterPanel regional @submit.prevent="search">
                    <el-form-item label="项目名称／编码">
                        <el-input v-model="query.keyword" maxlength="150" clearable />
                    </el-form-item>
                    <el-form-item label="分类">
                        <el-select v-model="query.category" clearable placeholder="全部">
                            <el-option
                                v-for="(label, value) in categories"
                                :key="value"
                                :label="label"
                                :value="value"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="负责人／经理">
                        <el-input v-model="query.owner" maxlength="50" clearable />
                    </el-form-item>
                    <el-form-item label="区域" class="filter-form__region">
                        <RegionSelect v-model="query.regionCode" />
                    </el-form-item>
                    <el-form-item label="状态">
                        <el-select v-model="query.status" clearable placeholder="全部">
                            <el-option
                                v-for="(label, value) in statuses"
                                :key="value"
                                :label="label"
                                :value="value"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="项目区间起">
                        <el-date-picker v-model="query.dateFrom" value-format="YYYY-MM-DD" />
                    </el-form-item>
                    <el-form-item label="项目区间止" :error="dateError">
                        <el-date-picker v-model="query.dateTo" value-format="YYYY-MM-DD" />
                    </el-form-item>
                    <el-form-item label="服务领域">
                        <el-select
                            v-model="query.serviceFieldCode"
                            clearable
                            filterable
                            placeholder="全部"
                        >
                            <el-option
                                v-for="item in dimensionOptions.serviceFields"
                                :key="item.code"
                                :label="item.name"
                                :value="item.code"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="服务对象">
                        <el-select
                            v-model="query.objectCode"
                            clearable
                            filterable
                            placeholder="全部"
                        >
                            <el-option
                                v-for="item in dimensionOptions.objectTypes"
                                :key="item.code"
                                :label="item.name"
                                :value="item.code"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="品牌">
                        <el-select
                            v-model="query.brandCode"
                            clearable
                            filterable
                            placeholder="全部"
                        >
                            <el-option
                                v-for="item in dimensionOptions.brands"
                                :key="item.code"
                                :label="item.name"
                                :value="item.code"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item class="filter-form__actions">
                        <el-button type="primary" native-type="submit">查询</el-button>
                        <el-button @click="reset">重置</el-button>
                    </el-form-item>
                </FilterPanel>
                <el-alert
                    v-if="loadError"
                    title="项目加载失败，请重试。"
                    type="error"
                    :closable="false"
                >
                    <el-button link type="primary" @click="load">重新加载</el-button>
                </el-alert>
                <ResponsiveTable v-loading="loading" :data="rows" row-key="id">
                    <el-table-column label="项目名称／编码" min-width="220">
                        <template #default="{ row }">
                            <router-link
                                class="hq-project-link"
                                :to="{
                                    path: '/headquarters/projects/' + row.id + '/overview',
                                    query: ledgerQuery(),
                                }"
                            >
                                {{ row.name }}
                            </router-link>
                            <small class="hq-muted">{{ row.code }}</small>
                        </template>
                    </el-table-column>
                    <el-table-column label="分类" width="80">
                        <template #default="{ row }">
                            {{ categories[row.category as keyof typeof categories] }}
                        </template>
                    </el-table-column>
                    <el-table-column
                        prop="orgName"
                        label="负责组织"
                        min-width="120"
                        show-overflow-tooltip
                    />
                    <el-table-column
                        prop="managerName"
                        label="项目经理"
                        min-width="105"
                        show-overflow-tooltip
                    />
                    <el-table-column label="状态" width="112">
                        <template #default="{ row }">
                            <el-tag
                                effect="light"
                                :type="
                                    row.status === 'EXECUTING'
                                        ? 'success'
                                        : row.status === 'RETURNED'
                                          ? 'danger'
                                          : 'info'
                                "
                            >
                                {{ statuses[row.status ?? 'UNFILLED'] ?? row.status }}
                            </el-tag>
                        </template>
                    </el-table-column>
                    <el-table-column label="操作" width="112" fixed="right">
                        <template #default="{ row }">
                            <el-button type="primary" link @click="navigateProject(row.id)">
                                进入详情
                            </el-button>
                        </template>
                    </el-table-column>
                </ResponsiveTable>
                <ResponsivePagination
                    v-model:current-page="query.page"
                    v-model:page-size="query.pageSize"
                    class="table-pagination"
                    :total="total"
                    :page-sizes="[10, 20, 50, 100]"
                    layout="total, sizes, prev, pager, next"
                    @size-change="changeSize"
                    @current-change="persistLedger"
                />
            </template>
        </el-card>
        <template v-else>
            <el-alert
                v-if="!canView"
                title="当前账号没有总部项目台账权限。"
                type="warning"
                :closable="false"
            />
            <p v-else-if="loading && !detail" role="status">正在加载项目…</p>
            <el-alert
                v-else-if="loadError"
                title="项目加载失败，请重试。"
                type="error"
                :closable="false"
            >
                <el-button link type="primary" @click="load">重新加载</el-button>
            </el-alert>
            <el-empty v-else-if="!detail" description="项目不存在或不在当前账号授权范围内">
                <el-button @click="backToLedger">{{ returnTitle }}</el-button>
            </el-empty>
            <template v-else>
                <el-card class="hq-project-context">
                    <div class="hq-context-line">
                        <span>{{ detail.code }}</span>
                        <el-tag effect="light">
                            {{ statuses[detail.status ?? 'UNFILLED'] ?? detail.status }}
                        </el-tag>
                        <span>{{ detail.orgName ?? '—' }}</span>
                        <span>项目经理：{{ detail.managerName ?? '待配置' }}</span>
                    </div>
                    <nav class="hq-section-nav" aria-label="项目管理分区">
                        <router-link
                            v-for="[key, label] in visibleSections"
                            :key="key"
                            :class="{ selected: section === key }"
                            :aria-current="section === key ? 'page' : undefined"
                            :to="{
                                path: '/headquarters/projects/' + detail.id + '/' + key,
                                query: ledgerQuery(),
                            }"
                        >
                            {{ label }}
                        </router-link>
                    </nav>
                </el-card>
                <div class="hq-section-heading">
                    <h2>{{ sections.find(([key]) => key === section)?.[1] }}</h2>
                    <p>
                        {{
                            section === 'overview'
                                ? '查看基础资料、立项记录及职责配置。'
                                : section === 'delivery'
                                  ? '维护实施方案、指标与执行成果。'
                                  : section === 'closure'
                                    ? '管理履约变化、材料核对、评估与结项。'
                                    : '查看应收、分期与到账记录。'
                        }}
                    </p>
                </div>
                <nav v-if="workOptions.length > 1" class="hq-work-nav" aria-label="当前分区业务">
                    <router-link
                        v-for="item in workOptions"
                        :key="item.key"
                        :class="{ selected: workPanel === item.key }"
                        :aria-current="workPanel === item.key ? 'page' : undefined"
                        :to="{ path: route.path, query: { ...ledgerQuery(), panel: item.key } }"
                    >
                        {{ item.label }}
                    </router-link>
                </nav>
                <div :key="panelRevision">
                    <el-card v-if="workPanel === 'summary'">
                        <template #header>
                            <div class="hq-summary-header">
                                <h3>基本资料</h3>
                                <div class="hq-detail-actions">
                                    <el-button
                                        v-if="detail.editable"
                                        :disabled="draftEditor?.opening"
                                        @click="draftEditor?.openDraft(detail.id)"
                                    >
                                        编辑草稿
                                    </el-button>
                                    <el-button
                                        v-if="detail.editable && canSubmit"
                                        type="primary"
                                        :disabled="initiationEditor?.approving"
                                        @click="initiationEditor?.openSubmission(detail)"
                                    >
                                        提交立项
                                    </el-button>
                                    <el-button
                                        v-if="detail.ownProject"
                                        @click="initiationEditor?.openHistory(detail.id)"
                                    >
                                        审批记录
                                    </el-button>
                                </div>
                            </div>
                        </template>
                        <dl class="hq-details">
                            <div>
                                <dt>项目名称</dt>
                                <dd>{{ detail.name }}</dd>
                            </div>
                            <div>
                                <dt>项目分类</dt>
                                <dd>{{ categories[detail.category] }}</dd>
                            </div>
                            <div>
                                <dt>负责组织</dt>
                                <dd>{{ detail.orgName ?? '—' }}</dd>
                            </div>
                            <div>
                                <dt>原负责人</dt>
                                <dd>{{ detail.directorName ?? '待配置' }}</dd>
                            </div>
                            <div>
                                <dt>项目经理</dt>
                                <dd>{{ detail.managerName ?? '待配置' }}</dd>
                            </div>
                            <div>
                                <dt>服务地区</dt>
                                <dd>{{ detail.districtName ?? '待补录' }}</dd>
                            </div>
                            <div>
                                <dt>项目周期</dt>
                                <dd>
                                    {{ detail.startDate ?? '—' }} 至 {{ detail.endDate ?? '—' }}
                                </dd>
                            </div>
                            <div>
                                <dt>服务领域</dt>
                                <dd>{{ detail.serviceFieldCode ?? '—' }}</dd>
                            </div>
                            <div>
                                <dt>服务对象</dt>
                                <dd>{{ detail.objectCodes.join('、') || '—' }}</dd>
                            </div>
                            <div>
                                <dt>品牌</dt>
                                <dd>{{ detail.brandCodes.join('、') || '—' }}</dd>
                            </div>
                        </dl>
                    </el-card>
                    <HeadquartersMembersDialog
                        v-else-if="workPanel === 'members'"
                        :key="detail.id + '-members'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                        @saved="finishOverviewEdit"
                    />
                    <HeadquartersDimensionsDialog
                        v-else-if="workPanel === 'dimensions'"
                        :key="detail.id + '-dimensions'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                        :options="dimensionOptions"
                        @saved="finishOverviewEdit"
                    />
                    <HeadquartersPlanDialog
                        v-else-if="workPanel === 'plan'"
                        :key="detail.id + '-plan'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                        @changed="load"
                    />
                    <HeadquartersMetricsDialog
                        v-else-if="workPanel === 'metrics'"
                        :key="detail.id + '-metrics'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                        @changed="load"
                    />
                    <HeadquartersOutcomesDialog
                        v-else-if="workPanel === 'outcomes'"
                        :key="detail.id + '-outcomes'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                    />
                    <HeadquartersChangesDialog
                        v-else-if="workPanel === 'changes'"
                        :key="detail.id + '-changes'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                        @changed="load"
                    />
                    <HeadquartersMaterialsDialog
                        v-else-if="workPanel === 'materials'"
                        :key="detail.id + '-materials'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                    />
                    <HeadquartersAssessmentDialog
                        v-else-if="workPanel === 'assessment'"
                        :key="detail.id + '-assessment'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                    />
                    <HeadquartersClosureDialog
                        v-else-if="workPanel === 'closure'"
                        :key="detail.id + '-closure'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                        @changed="load"
                    />
                    <HeadquartersDispositionDialog
                        v-else-if="workPanel === 'termination'"
                        :key="detail.id + '-termination'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                        @changed="load"
                    />
                    <HeadquartersInstallmentsDialog
                        v-else-if="workPanel === 'installments'"
                        :key="detail.id + '-installments'"
                        :model-value="true"
                        inline
                        :id="detail.id"
                        @changed="load"
                    />
                    <el-card v-else>
                        <el-empty description="当前项目状态或账号职责没有此分区可用操作。">
                            <el-button @click="navigateProject(detail.id)">查看项目概况</el-button>
                        </el-empty>
                    </el-card>
                </div>
            </template>
        </template>
        <HeadquartersDraftDialog ref="draftEditor" @created="reset" @updated="load" />
        <HeadquartersInitiationDialogs ref="initiationEditor" @submitted="load" />
    </section>
</template>

<style scoped>
.hq-project-link {
    font-weight: 600;
    color: var(--el-color-primary);
    text-decoration: none;
    overflow-wrap: anywhere;
}
.hq-project-link:hover {
    text-decoration: underline;
}
.hq-muted {
    display: block;
    color: var(--el-text-color-secondary);
    margin-top: 4px;
    overflow-wrap: anywhere;
}
.hq-project-context {
    margin-bottom: 16px;
}
.hq-context-line {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 18px;
    align-items: center;
    color: var(--el-text-color-secondary);
    margin-bottom: 14px;
}
.hq-section-nav,
.hq-work-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}
.hq-section-nav a,
.hq-work-nav a {
    padding: 9px 14px;
    min-height: 36px;
    box-sizing: border-box;
    color: var(--el-text-color-regular);
    text-decoration: none;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-light);
    border-radius: 6px;
}
.hq-section-nav a.selected,
.hq-work-nav a.selected {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
    font-weight: 600;
}
.hq-section-nav a:focus-visible,
.hq-work-nav a:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
}
.hq-work-nav {
    margin-bottom: 12px;
}
.hq-section-heading {
    margin: 18px 0 12px;
}
.hq-section-heading h2 {
    font-size: 18px;
    margin: 0 0 4px;
}
.hq-section-heading p,
.hq-section-caption {
    color: var(--el-text-color-secondary);
    margin: 0 0 12px;
}
.hq-summary-header,
.hq-detail-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
}
.hq-summary-header {
    justify-content: space-between;
}
.hq-summary-header h3 {
    font-size: 16px;
    margin: 0;
}
.hq-detail-actions :deep(.el-button + .el-button) {
    margin-left: 0;
}
.hq-details {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    gap: 18px 24px;
    margin: 0;
}
.hq-details dt {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    margin-bottom: 6px;
}
.hq-details dd {
    margin: 0;
    overflow-wrap: anywhere;
}
@media (max-width: 600px) {
    .hq-section-nav {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .hq-section-nav a {
        text-align: center;
    }
    .hq-context-line {
        gap: 6px 12px;
    }
}
</style>
