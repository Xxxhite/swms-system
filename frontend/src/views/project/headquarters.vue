<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'
import { useMock } from '@/api/config'
import {
    headquartersApi,
    type HeadquartersDraft,
    type HeadquartersDimensionOptions,
    type HeadquartersQuery,
    type HeadquartersRow,
} from '@/api/modules/headquarters'
import { formatDateTime } from '@/utils/dateTime'
import HeadquartersReceiptReviewInbox from './components/HeadquartersReceiptReviewInbox.vue'
import HeadquartersInstallmentsDialog from './components/HeadquartersInstallmentsDialog.vue'
import HeadquartersDispositionDialog from './components/HeadquartersDispositionDialog.vue'
import HeadquartersClosureDialog from './components/HeadquartersClosureDialog.vue'
import HeadquartersAssessmentDialog from './components/HeadquartersAssessmentDialog.vue'
import HeadquartersMaterialsDialog from './components/HeadquartersMaterialsDialog.vue'
import HeadquartersChangesDialog from './components/HeadquartersChangesDialog.vue'
import HeadquartersOutcomeReviewInbox from './components/HeadquartersOutcomeReviewInbox.vue'
import HeadquartersOutcomesDialog from './components/HeadquartersOutcomesDialog.vue'
import HeadquartersMetricsDialog from './components/HeadquartersMetricsDialog.vue'
import HeadquartersPlanDialog from './components/HeadquartersPlanDialog.vue'
import HeadquartersDimensionsDialog from './components/HeadquartersDimensionsDialog.vue'
import HeadquartersMembersDialog from './components/HeadquartersMembersDialog.vue'
import HeadquartersApprovalInbox from './components/HeadquartersApprovalInbox.vue'
import { headquartersApprovalApi, type InitiationHistory } from '@/api/modules/headquartersApproval'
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
const isLedger = computed(() => route.path === '/project')
const isApprovals = computed(() => route.path === '/headquarters/approvals')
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
        if (!isApprovals.value) void load()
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
function backToLedger() {
    void router.push({ path: '/project', query: ledgerQuery() })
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
    const resolved = router.resolve({ path: '/project', query: target })
    if (resolved.fullPath === route.fullPath) void load()
    else void router.push({ path: '/project', query: target })
}

const canView = computed(() => store.hasPermission('headquarters:project:view'))
let generation = 0

async function load() {
    if (useMock || !canView.value || isApprovals.value) return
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
const canAmount = computed(() => store.hasPermission('headquarters:project:amount'))
const canChoosePartner = computed(() => store.hasPermission('resource:view'))
const partnerOptions = ref<{ id: number; name: string; region: string }[]>([])
const partnerLinked = ref(false)
const partnerId = ref<number>()
const partnerChange = ref<number | null>()
let partnerRequest = 0
async function loadPartners(keyword?: string) {
    if (!canChoosePartner.value) return
    const id = ++partnerRequest
    try {
        const list = await headquartersApi.partnerOptions(keyword)
        if (id === partnerRequest && dialog.value) partnerOptions.value = list
    } catch {
        /* 请求层提示 */
    }
}
function choosePartner(id: number) {
    const selected = partnerOptions.value.find((o) => o.id === id)
    if (!selected) return
    partnerChange.value = selected.id
    partnerId.value = selected.id
    partnerLinked.value = true
    draft.value.partnerNameSnapshot = selected.name
}
function detachPartner() {
    partnerId.value = undefined
    partnerLinked.value = false
    partnerChange.value = null
}
const blankDraft = (): HeadquartersDraft => ({
    name: '',
    category: 'HEADQUARTERS',
    signingEntity: '',
    partnerNameSnapshot: '',
    districtCode: null,
    startDate: null,
    endDate: null,
    purpose: '',
})
const draft = ref<HeadquartersDraft>(blankDraft())
const editing = ref<{ id: number; version: number }>()
const dialog = ref(false)
const saving = ref(false)
const opening = ref(false)
const draftError = ref('')

function newDraft() {
    editing.value = undefined
    draft.value = blankDraft()
    partnerLinked.value = false
    partnerId.value = undefined
    partnerChange.value = undefined
    partnerOptions.value = []
    partnerRequest++
    draftError.value = ''
    dialog.value = true
}

async function openDraft(id: number) {
    if (opening.value) return
    opening.value = true
    try {
        const {
            version,
            code: _code,
            id: projectId,
            partnerId: savedPartner,
            partnerLinked: linked,
            ...data
        } = await headquartersApi.draft(id)
        partnerLinked.value = linked
        partnerId.value = savedPartner ?? undefined
        partnerOptions.value =
            savedPartner && data.partnerNameSnapshot
                ? [{ id: savedPartner, name: data.partnerNameSnapshot, region: '' }]
                : []
        partnerChange.value = undefined
        partnerRequest++
        void _code
        editing.value = { id: projectId, version }
        draft.value = data
        draftError.value = ''
        dialog.value = true
    } catch {
        /* 请求层已提示 */
    } finally {
        opening.value = false
    }
}

async function saveDraft() {
    if (saving.value) return
    const { contractAmount, ...values } = draft.value
    const name = values.name.trim()
    if (!name) {
        draftError.value = '请输入项目名称'
        return
    }
    if (values.startDate && values.endDate && values.startDate > values.endDate) {
        draftError.value = '开始日期不能晚于结束日期'
        return
    }
    if (
        canAmount.value &&
        contractAmount &&
        !/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(contractAmount)
    ) {
        draftError.value = '合同金额最多 12 位整数、2 位小数'
        return
    }
    const data: HeadquartersDraft = {
        ...values,
        name,
        ...(partnerChange.value === undefined ? {} : { partnerId: partnerChange.value }),
        districtCode: values.districtCode || null,
        startDate: values.startDate || null,
        endDate: values.endDate || null,
        ...(canAmount.value ? { contractAmount: contractAmount || null } : {}),
    }
    draftError.value = ''
    saving.value = true
    try {
        if (editing.value) {
            await headquartersApi.updateDraft(editing.value.id, {
                ...data,
                version: editing.value.version,
            })
            dialog.value = false
            void load()
        } else {
            await headquartersApi.createDraft(data)
            dialog.value = false
            reset()
        }
        ElMessage.success('草稿已保存')
    } catch {
        /* 保存失败时保留原表单，错误由请求层提示 */
    } finally {
        saving.value = false
    }
}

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
const submission = ref<{ id: number; name: string; version: number }>()
const submitOpen = ref(false)
const approvalCandidates = ref<{ id: number; name: string }[]>([])
const approverId = ref<number>()
const approving = ref(false)
const historyOpen = ref(false)
const historyRows = ref<InitiationHistory[]>([])
const historyLabels = { IN_REVIEW: '待立项审批', APPROVED: '已通过', REJECTED: '已退回' }

async function openSubmission(row: HeadquartersRow) {
    if (approving.value) return
    approving.value = true
    try {
        const candidates = await headquartersApprovalApi.candidates(row.id)
        submission.value = { id: row.id, name: row.name, version: candidates.version }
        approvalCandidates.value = candidates.list
        approverId.value = undefined
        submitOpen.value = true
    } catch {
        /* 请求层提示 */
    } finally {
        approving.value = false
    }
}
async function submitInitiation() {
    if (!submission.value || !approverId.value || approving.value) return
    approving.value = true
    try {
        await headquartersApprovalApi.submit(
            submission.value.id,
            approverId.value,
            submission.value.version,
        )
        submitOpen.value = false
        ElMessage.success('已提交立项审批')
        void load()
    } catch {
        /* 请求层提示 */
    } finally {
        approving.value = false
    }
}
async function openHistory(id: number) {
    try {
        historyRows.value = await headquartersApprovalApi.history(id)
        historyOpen.value = true
    } catch {
        /* 请求层提示 */
    }
}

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
const approvalPanel = computed(
    () =>
        approvalOptions.value.find((p) => p.key === panelKey.value)?.key ??
        approvalOptions.value[0]?.key,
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
            !isApprovals.value &&
            (!detail.value ||
                detail.value.id !== projectId.value ||
                ['/project', '/headquarters/approvals'].includes(previous.split('?')[0] ?? ''))
        ) {
            detail.value = undefined
            void load()
        } else if (isApprovals.value) {
            generation++
            loading.value = false
        }
    },
)
onMounted(() => {
    if (isLedger.value) parseLedger()
    void load()
    if (!useMock && canView.value)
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
        <PageHeader
            :title="
                isLedger
                    ? '总部项目管理'
                    : isApprovals
                      ? '总部审批中心'
                      : (detail?.name ?? '总部项目详情')
            "
        >
            <template #actions>
                <el-button v-if="!isLedger" @click="backToLedger">返回项目台账</el-button>
                <el-button
                    v-if="(isApprovals && approvalOptions.length) || (!isLedger && detail)"
                    @click="refreshPanel"
                >
                    刷新本区
                </el-button>

                <el-button v-if="isLedger && !useMock && canDraft" type="primary" @click="newDraft">
                    新建草稿
                </el-button>
                <el-button
                    v-if="!isApprovals && !useMock && approvalOptions.length"
                    @click="navigateApprovals()"
                >
                    审批中心
                </el-button>
            </template>
        </PageHeader>
        <el-card v-if="isLedger">
            <el-alert
                v-if="useMock"
                title="总部项目台账请切换真实接口模式使用。"
                type="info"
                :closable="false"
            />
            <el-alert
                v-else-if="!canView"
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
        <template v-else-if="isApprovals">
            <el-alert
                v-if="!approvalOptions.length"
                title="当前账号没有总部审批权限。"
                type="warning"
                :closable="false"
            />
            <template v-else>
                <p class="hq-section-caption">
                    按照实际分派处理申请；历史审批与项目业务资料独立保存。
                </p>
                <nav class="hq-work-nav" aria-label="审批类型">
                    <router-link
                        v-for="item in approvalOptions"
                        :key="item.key"
                        :class="{ selected: approvalPanel === item.key }"
                        :aria-current="approvalPanel === item.key ? 'page' : undefined"
                        :to="{
                            path: '/headquarters/approvals',
                            query: { ...ledgerQuery(), panel: item.key },
                        }"
                    >
                        {{ item.label }}
                    </router-link>
                </nav>
                <div :key="panelRevision">
                    <HeadquartersApprovalInbox
                        v-if="approvalPanel === 'initiation'"
                        :model-value="true"
                        inline
                    />
                    <HeadquartersOutcomeReviewInbox
                        v-else-if="approvalPanel === 'outcomes'"
                        :model-value="true"
                        inline
                    />
                    <HeadquartersChangesDialog
                        v-else-if="approvalPanel === 'changes'"
                        :model-value="true"
                        inline
                        reviewing
                    />
                    <HeadquartersDispositionDialog
                        v-else-if="approvalPanel === 'closure'"
                        :model-value="true"
                        inline
                        reviewing="CLOSURE"
                    />
                    <HeadquartersDispositionDialog
                        v-else-if="approvalPanel === 'termination'"
                        :model-value="true"
                        inline
                        reviewing="TERMINATION"
                    />
                    <HeadquartersReceiptReviewInbox
                        v-else-if="approvalPanel === 'receipts'"
                        :model-value="true"
                        inline
                    />
                </div>
            </template>
        </template>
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
                <el-button @click="backToLedger">返回项目台账</el-button>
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
                            v-for="[key, label] in sections"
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
                                        :disabled="opening"
                                        @click="openDraft(detail.id)"
                                    >
                                        编辑草稿
                                    </el-button>
                                    <el-button
                                        v-if="detail.editable && canSubmit"
                                        type="primary"
                                        :disabled="approving"
                                        @click="openSubmission(detail)"
                                    >
                                        提交立项
                                    </el-button>
                                    <el-button
                                        v-if="detail.ownProject"
                                        @click="openHistory(detail.id)"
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
        <el-dialog
            v-model="dialog"
            :title="editing ? '编辑草稿' : '新建草稿'"
            width="min(560px, calc(100vw - 32px))"
            :close-on-click-modal="!saving"
            :close-on-press-escape="!saving"
            :show-close="!saving"
        >
            <el-form label-position="top" :disabled="saving" @submit.prevent="saveDraft">
                <el-alert
                    v-if="draftError"
                    :title="draftError"
                    type="error"
                    :closable="false"
                    class="draft-error"
                />
                <el-form-item label="项目名称" required>
                    <el-input v-model="draft.name" maxlength="150" />
                </el-form-item>
                <el-form-item label="分类" required>
                    <el-select v-model="draft.category">
                        <el-option
                            v-for="(label, value) in categories"
                            :key="value"
                            :label="label"
                            :value="value"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item label="签约主体">
                    <el-input v-model="draft.signingEntity" maxlength="150" />
                </el-form-item>
                <el-form-item v-if="canChoosePartner" label="从单位资源选择合作方">
                    <el-select
                        :model-value="partnerId"
                        filterable
                        remote
                        :remote-method="loadPartners"
                        @visible-change="
                            (open) => {
                                if (open) void loadPartners()
                            }
                        "
                        @change="choosePartner"
                        placeholder="可选：搜索已授权单位"
                    >
                        <el-option
                            v-for="item in partnerOptions"
                            :key="item.id"
                            :value="item.id"
                            :label="item.region ? item.name + ' · ' + item.region : item.name"
                        />
                    </el-select>
                    <el-button v-if="partnerLinked" link @click="detachPartner">改为手填</el-button>
                </el-form-item>
                <el-form-item :label="partnerLinked ? '合作方名称快照' : '合作方名称'">
                    <el-input
                        v-model="draft.partnerNameSnapshot"
                        maxlength="150"
                        :readonly="partnerLinked"
                    />
                </el-form-item>
                <el-form-item label="服务区县">
                    <RegionSelect v-model="draft.districtCode" terminal :disabled="saving" />
                </el-form-item>
                <el-form-item label="服务开始日期">
                    <el-date-picker v-model="draft.startDate" value-format="YYYY-MM-DD" />
                </el-form-item>
                <el-form-item label="服务结束日期">
                    <el-date-picker v-model="draft.endDate" value-format="YYYY-MM-DD" />
                </el-form-item>
                <el-form-item v-if="canAmount" label="合同金额（元）">
                    <el-input v-model="draft.contractAmount" inputmode="decimal" maxlength="15" />
                </el-form-item>
                <el-form-item label="需求与目标">
                    <el-input v-model="draft.purpose" type="textarea" maxlength="4000" />
                </el-form-item>
                <div class="draft-actions">
                    <el-button :disabled="saving" @click="dialog = false">取消</el-button>
                    <el-button type="primary" native-type="submit" :loading="saving">
                        保存草稿
                    </el-button>
                </div>
            </el-form>
        </el-dialog>
        <el-dialog
            v-model="submitOpen"
            title="提交立项"
            width="min(480px, calc(100vw - 32px))"
            :close-on-click-modal="!approving"
        >
            <el-form label-position="top" @submit.prevent="submitInitiation">
                <el-form-item label="项目">{{ submission?.name }}</el-form-item>
                <el-form-item label="指定审批人" required>
                    <el-select
                        v-model="approverId"
                        filterable
                        :disabled="approving"
                        placeholder="请选择独立审批人"
                    >
                        <el-option
                            v-for="item in approvalCandidates"
                            :key="item.id"
                            :value="item.id"
                            :label="item.name"
                        />
                    </el-select>
                </el-form-item>
                <el-alert
                    v-if="!approvalCandidates.length"
                    title="当前没有独立授权审批人，请补充所需职责和组织范围。"
                    type="warning"
                    :closable="false"
                    class="draft-error"
                />
                <div class="draft-actions">
                    <el-button :disabled="approving" @click="submitOpen = false">取消</el-button>
                    <el-button
                        type="primary"
                        native-type="submit"
                        :loading="approving"
                        :disabled="!approverId"
                    >
                        提交审批
                    </el-button>
                </div>
            </el-form>
        </el-dialog>
        <el-dialog
            v-model="historyOpen"
            title="立项审批记录"
            width="min(700px, calc(100vw - 32px))"
        >
            <el-empty v-if="!historyRows.length" description="暂无立项审批记录" />
            <el-timeline v-else>
                <el-timeline-item
                    v-for="item in historyRows"
                    :key="item.round"
                    :timestamp="formatDateTime(item.submittedAt)"
                >
                    <strong>第 {{ item.round }} 轮 · {{ historyLabels[item.status] }}</strong>
                    <div>申请人：{{ item.applicantName }}；审批人：{{ item.approverName }}</div>
                    <div v-if="item.decidedAt">审批时间：{{ formatDateTime(item.decidedAt) }}</div>
                    <div v-if="item.comment">意见：{{ item.comment }}</div>
                    <div v-if="item.snapshot.purpose">申请目标：{{ item.snapshot.purpose }}</div>
                </el-timeline-item>
            </el-timeline>
        </el-dialog>
    </section>
</template>

<style scoped>
.draft-error {
    margin-bottom: 12px;
}

.draft-actions {
    display: flex;
    justify-content: flex-end;
}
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
