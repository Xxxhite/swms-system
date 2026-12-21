<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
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
const canView = computed(() => store.hasPermission('headquarters:project:view'))
let generation = 0

async function load() {
    if (useMock || !canView.value) return
    const request = ++generation
    loading.value = true
    try {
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
            rows.value = []
            total.value = 0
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
    void load()
}
function reset() {
    Object.assign(query, initialFilters())
    search()
}
function changeSize() {
    query.page = 1
    void load()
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
const membersOpen = ref(false)
const membersProjectId = ref<number>()
function openMembers(id: number) {
    membersProjectId.value = id
    membersOpen.value = true
}
const canRegisterOutcome = computed(
    () => canView.value && store.hasPermission('headquarters:project:outcome'),
)
const canReviewOutcomes = computed(
    () => canView.value && store.hasPermission('headquarters:project:outcome-review'),
)
const outcomeReviewsOpen = ref(false)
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
const terminationOpen = ref(false)
const terminationId = ref<number>()
const dispositionOpen = ref(false)
const dispositionMode = ref<'CLOSURE' | 'TERMINATION'>()
function openTermination(id: number) {
    terminationId.value = id
    terminationOpen.value = true
}
function openDisposition(mode: 'CLOSURE' | 'TERMINATION') {
    dispositionMode.value = mode
    dispositionOpen.value = true
}
const canViewReceivables = computed(
    () =>
        canView.value &&
        store.hasPermission('headquarters:project:amount') &&
        store.hasPermission('headquarters:project:receivable-view'),
)
const canReviewReceipts = computed(
    () => canView.value && store.hasPermission('headquarters:project:receipt-review'),
)
const receiptReviewOpen = ref(false)
const installmentsOpen = ref(false)
const installmentsProjectId = ref<number>()
function openInstallments(id: number) {
    installmentsProjectId.value = id
    installmentsOpen.value = true
}
const historyStates = [
    'EXECUTING',
    'CLOSURE_PENDING',
    'ARCHIVED',
    'TERMINATION_PENDING',
    'TERMINATED',
]
const closureOpen = ref(false)
const closureProjectId = ref<number>()
function openClosure(id: number) {
    closureProjectId.value = id
    closureOpen.value = true
}
const assessmentOpen = ref(false)
const assessmentProjectId = ref<number>()
function openAssessment(id: number) {
    assessmentProjectId.value = id
    assessmentOpen.value = true
}
const materialsOpen = ref(false)
const materialsProjectId = ref<number>()
function openMaterials(id: number) {
    materialsProjectId.value = id
    materialsOpen.value = true
}
const changeOpen = ref(false)
const changeReviewOpen = ref(false)
const changeProjectId = ref<number>()
function openChanges(id: number) {
    changeProjectId.value = id
    changeOpen.value = true
}
const outcomesOpen = ref(false)
const outcomesProjectId = ref<number>()
function openOutcomes(id: number) {
    outcomesProjectId.value = id
    outcomesOpen.value = true
}
const metricsOpen = ref(false)
const metricsProjectId = ref<number>()
function openMetrics(id: number) {
    metricsProjectId.value = id
    metricsOpen.value = true
}
const planOpen = ref(false)
const planProjectId = ref<number>()
function openPlan(id: number) {
    planProjectId.value = id
    planOpen.value = true
}
const approvalOpen = ref(false)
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
const dimensionsOpen = ref(false)
const dimensionsProjectId = ref<number>()
const dimensionOptions = ref<HeadquartersDimensionOptions>({
    serviceFields: [],
    objectTypes: [],
    brands: [],
})
function openDimensions(id: number) {
    dimensionsProjectId.value = id
    dimensionsOpen.value = true
}
onMounted(() => {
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
        <PageHeader title="总部项目管理">
            <template v-if="!useMock && (canDraft || canApprove)" #actions>
                <el-button v-if="canDraft" type="primary" @click="newDraft">新建草稿</el-button>
                <el-button v-if="canReviewReceipts" @click="receiptReviewOpen = true">
                    待审批到账更正
                </el-button>
                <el-button v-if="canApprove" @click="approvalOpen = true">立项审批</el-button>
                <el-button v-if="canReviewOutcomes" @click="outcomeReviewsOpen = true">
                    待确认成果
                </el-button>
                <el-button v-if="canReviewChanges" @click="changeReviewOpen = true">
                    待审批变更
                </el-button>
                <el-button v-if="canReviewClosure" @click="openDisposition('CLOSURE')">
                    待结项验收
                </el-button>
                <el-button v-if="canReviewTermination" @click="openDisposition('TERMINATION')">
                    待审批终止
                </el-button>
            </template>
        </PageHeader>
        <el-card>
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
                <ResponsiveTable v-loading="loading" :data="rows" row-key="id">
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column
                        prop="code"
                        label="编码"
                        min-width="135"
                        show-overflow-tooltip
                    />
                    <el-table-column
                        prop="name"
                        label="项目名称"
                        min-width="185"
                        show-overflow-tooltip
                    />
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="分类" width="90">
                        <template #default="{ row }">{{ categories[row.category] }}</template>
                    </el-table-column>
                    <el-table-column prop="orgName" label="负责组织" min-width="115" />
                    <el-table-column prop="directorName" label="原负责人" min-width="95" />
                    <el-table-column prop="managerName" label="项目经理" min-width="95" />
                    <el-table-column prop="districtName" label="区域" min-width="95" />
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="项目周期" min-width="190">
                        <template #default="{ row }">
                            {{
                                row.startDate || row.endDate
                                    ? [row.startDate ?? '—', row.endDate ?? '—'].join(' 至 ')
                                    : '待补录'
                            }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="状态" min-width="95">
                        <template #default="{ row }">
                            {{
                                row.status === null
                                    ? '待补录'
                                    : (statuses[row.status] ?? row.status)
                            }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column prop="serviceFieldCode" label="服务领域" min-width="120" />
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="服务对象" min-width="115" show-overflow-tooltip>
                        <template #default="{ row }">
                            {{ row.objectCodes.join('、') || '—' }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="品牌" min-width="110" show-overflow-tooltip>
                        <template #default="{ row }">
                            {{ row.brandCodes.join('、') || '—' }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="操作" min-width="340">
                        <template #default="{ row }">
                            <el-button
                                v-if="row.editable"
                                link
                                type="primary"
                                :disabled="opening"
                                @click="openDraft(row.id)"
                            >
                                编辑草稿
                            </el-button>
                            <el-button
                                v-if="row.editable && canSubmit"
                                link
                                type="primary"
                                :disabled="approving"
                                @click="openSubmission(row)"
                            >
                                提交立项
                            </el-button>
                            <el-button
                                v-if="row.ownProject"
                                link
                                type="primary"
                                @click="openHistory(row.id)"
                            >
                                审批记录
                            </el-button>
                            <el-button
                                v-if="
                                    canManageMembers &&
                                    row.ownProject &&
                                    ['DRAFT', 'RETURNED', 'PREPARING'].includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openMembers(row.id)"
                            >
                                成员分工
                            </el-button>
                            <el-button
                                v-if="
                                    canManageDimensions &&
                                    row.ownProject &&
                                    ['DRAFT', 'RETURNED', 'PREPARING'].includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openDimensions(row.id)"
                            >
                                地区维度
                            </el-button>
                            <el-button
                                v-if="
                                    (row.ownProject || row.memberProject) &&
                                    ['PREPARING', ...historyStates].includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openPlan(row.id)"
                            >
                                实施计划
                            </el-button>
                            <el-button v-else-if="!row.ownProject" link disabled>—</el-button>
                            <el-button
                                v-if="
                                    (row.ownProject || row.memberProject) &&
                                    ['PREPARING', ...historyStates].includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openMetrics(row.id)"
                            >
                                指标口径
                            </el-button>
                            <el-button
                                v-if="
                                    canRegisterOutcome &&
                                    (row.managerProject || row.memberProject) &&
                                    historyStates.includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openOutcomes(row.id)"
                            >
                                成果登记
                            </el-button>
                            <el-button
                                v-if="
                                    canRequestChange &&
                                    row.ownProject &&
                                    historyStates.includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openChanges(row.id)"
                            >
                                项目变更
                            </el-button>
                            <el-button
                                v-if="
                                    (row.ownProject ||
                                        row.memberProject ||
                                        canAccessMaterialAdministration) &&
                                    historyStates.includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openMaterials(row.id)"
                            >
                                内部材料
                            </el-button>
                            <el-button
                                v-if="canAssess && historyStates.includes(row.status ?? '')"
                                link
                                type="primary"
                                @click="openAssessment(row.id)"
                            >
                                可选评估
                            </el-button>
                            <el-button
                                v-if="
                                    canSubmitClosure &&
                                    row.managerProject &&
                                    historyStates.includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openClosure(row.id)"
                            >
                                结项说明
                            </el-button>
                            <el-button
                                v-if="
                                    canTerminate &&
                                    row.ownProject &&
                                    historyStates.includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openTermination(row.id)"
                            >
                                项目终止
                            </el-button>
                            <el-button
                                v-if="
                                    canViewReceivables &&
                                    ['PREPARING', ...historyStates].includes(row.status ?? '')
                                "
                                link
                                type="primary"
                                @click="openInstallments(row.id)"
                            >
                                应收分期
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
                    @current-change="load"
                />
            </template>
        </el-card>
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
        <HeadquartersDimensionsDialog
            v-if="canManageDimensions"
            v-model="dimensionsOpen"
            :id="dimensionsProjectId"
            :options="dimensionOptions"
            @saved="load"
        />
        <HeadquartersReceiptReviewInbox v-model="receiptReviewOpen" />
        <HeadquartersInstallmentsDialog
            v-model="installmentsOpen"
            :id="installmentsProjectId"
            @changed="load"
        />
        <HeadquartersDispositionDialog
            v-model="terminationOpen"
            :id="terminationId"
            @changed="load"
        />
        <HeadquartersDispositionDialog
            v-model="dispositionOpen"
            :reviewing="dispositionMode"
            @changed="load"
        />
        <HeadquartersClosureDialog v-model="closureOpen" :id="closureProjectId" @changed="load" />
        <HeadquartersAssessmentDialog v-model="assessmentOpen" :id="assessmentProjectId" />
        <HeadquartersMaterialsDialog v-model="materialsOpen" :id="materialsProjectId" />
        <HeadquartersChangesDialog v-model="changeOpen" :id="changeProjectId" />
        <HeadquartersChangesDialog v-model="changeReviewOpen" reviewing @changed="load" />
        <HeadquartersOutcomeReviewInbox v-model="outcomeReviewsOpen" />
        <HeadquartersOutcomesDialog v-model="outcomesOpen" :id="outcomesProjectId" />
        <HeadquartersMetricsDialog v-model="metricsOpen" :id="metricsProjectId" @changed="load" />
        <HeadquartersPlanDialog v-model="planOpen" :id="planProjectId" @changed="load" />
        <HeadquartersMembersDialog
            v-if="canManageMembers"
            v-model="membersOpen"
            :id="membersProjectId"
            @saved="load"
        />
        <HeadquartersApprovalInbox v-if="canApprove" v-model="approvalOpen" @changed="load" />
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
</style>
