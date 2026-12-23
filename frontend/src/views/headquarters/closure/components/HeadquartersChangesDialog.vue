<script setup lang="ts">
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { computed, ref, watch } from 'vue'
import {
    headquartersApi,
    type HeadquartersChanges,
    type HeadquartersChangeRow,
    type HeadquartersChangeValue,
    type HeadquartersMetrics,
} from '@/api/modules/headquarters/projects'

const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ inline?: boolean; id?: number; reviewing?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const data = ref<HeadquartersChanges>()
const rows = ref<HeadquartersChangeRow[]>([])
const metricOptions = ref<HeadquartersMetrics['rows']>([])
const kind = ref<'TARGET' | 'PERIOD' | 'AMOUNT'>('TARGET')
const amount = ref('')
const allocation = ref<{ id: number; name: string; amount: string }[]>([])
const candidates = computed(() =>
    kind.value === 'AMOUNT'
        ? (data.value?.financialCandidates ?? [])
        : (data.value?.candidates ?? []),
)
watch(kind, () => {
    reviewerId.value = undefined
})
const metricId = ref<number>()
const metric = computed(() => metricOptions.value.find((row) => row.id === metricId.value))
const reviewerId = ref<number>()
const reason = ref('')
const quantity = ref('')
const criterion = ref('')
const startDate = ref('')
const endDate = ref('')
const returning = ref<number>()
const reviewReason = ref('')
const busy = ref(false)
const labels = { PENDING: '待审批', APPROVED: '已批准', RETURNED: '已退回' }

function show(value: HeadquartersChangeValue) {
    if (value.kind === 'AMOUNT')
        return (
            value.amount +
            '（' +
            value.rows.map((row) => '#' + row.id + '：' + row.amount).join('、') +
            '）'
        )
    return value.kind === 'PERIOD'
        ? value.startDate + ' 至 ' + value.endDate
        : value.metricName + ' · ' + (value.quantity ?? value.criterion ?? '')
}
async function load() {
    if (props.reviewing) {
        rows.value = await headquartersApi.changeReviews()
    } else if (props.id) {
        const id = props.id
        const result = await headquartersApi.changes(id)
        if (!visible.value || props.id !== id) return
        data.value = result
        amount.value = result.effectiveAmount ?? ''
        allocation.value = result.installments.map(({ id, name, amount }) => ({ id, name, amount }))
        rows.value = result.rows
        startDate.value = result.startDate ?? ''
        endDate.value = result.endDate ?? ''
        if (result.canSubmit) {
            const metrics = await headquartersApi.metrics(id)
            if (visible.value && props.id === id)
                metricOptions.value = metrics.rows.filter((row) => row.target)
        }
    }
}
watch(
    [visible, () => props.id],
    ([open]) => {
        if (open) {
            data.value = undefined
            rows.value = []
            kind.value = 'TARGET'
            metricOptions.value = []
            metricId.value = undefined
            reviewerId.value = undefined
            reason.value = ''
            returning.value = undefined
            void load().catch(() => {
                /* 请求层已提示 */
            })
        }
    },
    { immediate: true },
)
async function request() {
    const id = props.id
    if (!id || !data.value?.canSubmit || !reviewerId.value || !reason.value.trim() || busy.value)
        return
    const basic = {
        version: data.value.version,
        reviewerId: reviewerId.value,
        reason: reason.value.trim(),
    }
    const m = metric.value
    busy.value = true
    try {
        if (kind.value === 'AMOUNT') {
            if (!amount.value.trim() || !allocation.value.length) return
            await headquartersApi.requestChange(id, {
                ...basic,
                kind: 'AMOUNT',
                amount: amount.value.trim(),
                allocation: allocation.value.map(({ id, amount }) => ({
                    id,
                    amount: amount.trim(),
                })),
            })
        } else if (kind.value === 'PERIOD') {
            if (!startDate.value || !endDate.value) return
            await headquartersApi.requestChange(id, {
                ...basic,
                kind: 'PERIOD',
                startDate: startDate.value,
                endDate: endDate.value,
            })
        } else if (m?.target?.kind === 'QUANTITATIVE') {
            await headquartersApi.requestChange(id, {
                ...basic,
                kind: 'TARGET',
                metricId: m.id,
                quantity: quantity.value.trim(),
            })
        } else if (m?.target?.kind === 'QUALITATIVE') {
            await headquartersApi.requestChange(id, {
                ...basic,
                kind: 'TARGET',
                metricId: m.id,
                criterion: criterion.value.trim(),
            })
        }
        await load()
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
    }
}
function openReturn(id: number) {
    returning.value = id
    reviewReason.value = ''
}
async function decide(id: number, decision: 'APPROVED' | 'RETURNED') {
    if (busy.value || (decision === 'RETURNED' && !reviewReason.value.trim())) return
    busy.value = true
    try {
        await headquartersApi.decideChange(
            id,
            decision,
            decision === 'RETURNED' ? reviewReason.value.trim() : undefined,
        )
        returning.value = undefined
        await load()
        emit('changed')
    } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 409) {
            rows.value = rows.value.filter((row) => row.id !== id)
            returning.value = undefined
            reviewReason.value = ''
            await load().catch(() => {})
        }
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        :title="reviewing ? '待审批项目变更' : '项目变更与版本'"
        width="min(760px, 94vw)"
    >
        <el-form
            v-if="!reviewing && data?.canSubmit"
            label-position="top"
            @submit.prevent="request"
        >
            <el-form-item label="变更类型">
                <el-radio-group v-model="kind">
                    <el-radio value="TARGET">原指标目标</el-radio>
                    <el-radio value="PERIOD">服务周期</el-radio>
                    <el-radio v-if="data.installments.length" value="AMOUNT">应收及分期</el-radio>
                </el-radio-group>
            </el-form-item>
            <template v-if="kind === 'TARGET'">
                <el-form-item label="原指标">
                    <el-select v-model="metricId" placeholder="选择原指标">
                        <el-option
                            v-for="item in metricOptions"
                            :key="item.id"
                            :value="item.id"
                            :label="item.name + '（#' + item.id + '）'"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item v-if="metric?.target?.kind === 'QUANTITATIVE'" label="拟定定量目标">
                    <el-input v-model="quantity" inputmode="decimal" maxlength="13" />
                </el-form-item>
                <el-form-item
                    v-else-if="metric?.target?.kind === 'QUALITATIVE'"
                    label="拟定定性标准"
                >
                    <el-input v-model="criterion" type="textarea" maxlength="4000" />
                </el-form-item>
            </template>
            <template v-else-if="kind === 'AMOUNT'">
                <el-form-item label="调整后应收">
                    <el-input v-model="amount" inputmode="decimal" maxlength="15" />
                </el-form-item>
                <el-form-item
                    v-for="row in allocation"
                    :key="row.id"
                    :label="'调整期次：' + row.name"
                >
                    <el-input v-model="row.amount" inputmode="decimal" maxlength="15" />
                </el-form-item>
            </template>
            <template v-else>
                <el-form-item label="拟定开始日期">
                    <el-input v-model="startDate" type="date" />
                </el-form-item>
                <el-form-item label="拟定结束日期">
                    <el-input v-model="endDate" type="date" />
                </el-form-item>
            </template>
            <el-form-item label="变更原因">
                <el-input v-model="reason" type="textarea" maxlength="500" />
            </el-form-item>
            <el-form-item label="独立审批人">
                <el-select
                    v-model="reviewerId"
                    :placeholder="candidates.length ? '选择审批人' : '暂无具备权限的审批人'"
                >
                    <el-option
                        v-for="item in candidates"
                        :key="item.id"
                        :value="item.id"
                        :label="item.name"
                    />
                </el-select>
            </el-form-item>
            <el-button
                type="primary"
                native-type="submit"
                :disabled="!reviewerId || !reason.trim()"
                :loading="busy"
            >
                提交变更申请
            </el-button>
        </el-form>
        <el-empty
            v-if="!rows.length"
            :description="reviewing ? '暂无待审批的项目变更' : '暂无变更记录'"
        />
        <section v-for="row in rows" :key="row.id">
            <h3>{{ row.projectName ?? '变更 #' + row.id }} · {{ labels[row.status] }}</h3>
            <p>
                当前申请基线：v{{ row.baseVersion }}
                <template v-if="row.resultingVersion">
                    · 批准后 v{{ row.resultingVersion }}
                </template>
            </p>
            <p>原值：{{ show(row.before) }}</p>
            <p>拟定值：{{ show(row.after) }}</p>
            <p>原因：{{ row.reason }}</p>
            <p v-if="row.reviewReason">审批意见：{{ row.reviewReason }}</p>
            <template v-if="reviewing">
                <el-button type="primary" :loading="busy" @click="decide(row.id, 'APPROVED')">
                    批准变更
                </el-button>
                <el-button :disabled="busy" @click="openReturn(row.id)">退回变更</el-button>
                <el-form
                    v-if="returning === row.id"
                    label-position="top"
                    @submit.prevent="decide(row.id, 'RETURNED')"
                >
                    <el-form-item label="退回原因">
                        <el-input v-model="reviewReason" maxlength="500" type="textarea" />
                    </el-form-item>
                    <el-button
                        type="primary"
                        native-type="submit"
                        :loading="busy"
                        :disabled="!reviewReason.trim()"
                    >
                        提交退回
                    </el-button>
                </el-form>
            </template>
        </section>
    </HeadquartersSurface>
</template>
