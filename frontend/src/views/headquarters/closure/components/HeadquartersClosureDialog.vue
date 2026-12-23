<script setup lang="ts">
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { computed, ref, watch } from 'vue'
import { headquartersApi, type HeadquartersClosure } from '@/api/modules/headquarters/projects'
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ inline?: boolean; id?: number }>()
const emit = defineEmits<{ changed: [] }>()
const data = ref<HeadquartersClosure>()
const report = ref('')
const actualDate = ref('')
const actualAmount = ref('')
const allocation = ref<{ id: number; name: string; amount: string }[]>([])
const amountChanged = computed(
    () =>
        actualAmount.value.trim() !== '' &&
        (data.value?.baselineAmount == null ||
            Number(data.value.baselineAmount) !== Number(actualAmount.value)),
)
const differenceReason = ref('')
const shortfallReason = ref('')
const reviewerId = ref<number>()
const busy = ref(false)
watch(amountChanged, () => {
    reviewerId.value = undefined
})
const blockers = computed(() =>
    Boolean(
        data.value?.ready &&
        (data.value.ready.material.length ||
            data.value.ready.pendingChanges.length ||
            data.value.ready.pendingOutcomes.length),
    ),
)
const materialStatus = { MISSING: '缺件', UNCHECKED: '未核对', RETURNED: '已退回' }
const status = { PENDING: '待验收', APPROVED: '已通过', RETURNED: '已退回' }
async function load(id: number) {
    const item = await headquartersApi.closure(id)
    if (visible.value && props.id === id) {
        data.value = item
        allocation.value = item.installments.map(({ id, name, amount }) => ({ id, name, amount }))
    }
}
watch(
    [visible, () => props.id],
    ([open, id]) => {
        data.value = undefined
        report.value = ''
        actualDate.value = ''
        actualAmount.value = ''
        differenceReason.value = ''
        shortfallReason.value = ''
        reviewerId.value = undefined
        if (open && id)
            void load(id).catch(() => {
                /* 请求层已提示 */
            })
    },
    { immediate: true },
)
async function submit() {
    const id = props.id
    if (!id || !data.value?.canSubmit || blockers.value || busy.value) return
    if (
        !reviewerId.value ||
        !report.value.trim() ||
        !actualDate.value ||
        !actualAmount.value.trim()
    )
        return ElMessage.warning('请填写结项报告、实际日期、金额及验收人')
    busy.value = true
    try {
        await headquartersApi.submitClosure(id, {
            version: data.value.version,
            reviewerId: reviewerId.value,
            report: report.value.trim(),
            actualDate: actualDate.value,
            actualAmount: actualAmount.value.trim(),
            ...(amountChanged.value && allocation.value.length
                ? {
                      allocation: allocation.value.map(({ id, amount }) => ({
                          id,
                          amount: amount.trim(),
                      })),
                  }
                : {}),
            differenceReason: differenceReason.value.trim(),
            shortfallReason: shortfallReason.value.trim(),
        })
        await load(id)
        emit('changed')
        ElMessage.closeAll()
        ElMessage.success('已提交结项验收')
    } catch {
        /* 请求层已提示，保留表单 */
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        title="项目结项及差异说明"
        width="min(780px, 94vw)"
    >
        <template v-if="data">
            <p>
                当前应收基准：{{
                    data.baselineAmount ?? '未配置'
                }}。提交仅进入待验收，不改变合同金额或到账。
            </p>
            <ul v-if="data.ready && blockers">
                <li v-for="row in data.ready.material" :key="'material-' + row.id">
                    必需材料：{{ row.name }}（{{ materialStatus[row.status] }}）
                </li>
                <li v-for="row in data.ready.pendingChanges" :key="'change-' + row.id">
                    变更 #{{ row.id }} 待审批
                </li>
                <li v-for="row in data.ready.pendingOutcomes" :key="'outcome-' + row.id">
                    成果 #{{ row.id }}（{{ row.name }}）待确认
                </li>
            </ul>
            <template v-if="data.ready?.shortfalls.length">
                <h3>未达标指标（可说明后送验收）</h3>
                <ul>
                    <li v-for="metric in data.ready.shortfalls" :key="metric.metricId">
                        {{ metric.name }}：{{ metric.quantity }}/{{ metric.target }}
                        {{ metric.unit }}
                    </li>
                </ul>
            </template>
            <el-form v-if="data.canSubmit" label-position="top" @submit.prevent>
                <el-form-item label="结项报告">
                    <el-input v-model="report" type="textarea" maxlength="8000" />
                </el-form-item>
                <el-form-item label="实际结项日期">
                    <el-input v-model="actualDate" type="date" />
                </el-form-item>
                <el-form-item label="结项金额">
                    <el-input v-model="actualAmount" inputmode="decimal" maxlength="15" />
                </el-form-item>
                <template v-if="amountChanged">
                    <p v-if="!allocation.length">金额变化需要已配置期次及分期维护权限。</p>
                    <el-form-item
                        v-for="row in allocation"
                        :key="row.id"
                        :label="'调整期次：' + row.name"
                    >
                        <el-input v-model="row.amount" inputmode="decimal" maxlength="15" />
                    </el-form-item>
                </template>
                <el-form-item label="金额差异说明">
                    <el-input
                        v-model="differenceReason"
                        type="textarea"
                        maxlength="1000"
                        placeholder="金额有差异或基准未知时必填"
                    />
                </el-form-item>
                <el-form-item v-if="data.ready?.shortfalls.length" label="未达标说明">
                    <el-input v-model="shortfallReason" type="textarea" maxlength="1000" />
                </el-form-item>
                <el-form-item label="独立验收人">
                    <el-select v-model="reviewerId" placeholder="选择有权限的验收人">
                        <el-option
                            v-for="candidate in amountChanged
                                ? data.financialCandidates
                                : data.candidates"
                            :key="candidate.id"
                            :value="candidate.id"
                            :label="candidate.name"
                        />
                    </el-select>
                    <el-alert
                        v-if="!(amountChanged ? data.financialCandidates : data.candidates).length"
                        title="暂无符合资格的独立验收人，请核对责任人、验收和金额相关权限"
                        type="warning"
                        :closable="false"
                    />
                </el-form-item>
                <el-button
                    type="primary"
                    @click="submit"
                    :loading="busy"
                    :disabled="
                        blockers ||
                        !reviewerId ||
                        !report.trim() ||
                        !actualDate ||
                        !actualAmount.trim() ||
                        (amountChanged && !allocation.length)
                    "
                >
                    提交结项验收
                </el-button>
            </el-form>
            <section v-for="row in data.rows" :key="row.id">
                <h3>结项申请 #{{ row.id }} · {{ status[row.status] }}</h3>
                <p>{{ row.actualDate }} · 结项金额 {{ row.actualAmount }}</p>
                <p>{{ row.report }}</p>
                <p v-if="row.differenceReason">金额差异：{{ row.differenceReason }}</p>
                <p v-if="row.shortfallReason">未达标：{{ row.shortfallReason }}</p>
                <p v-if="row.reviewReason">验收意见：{{ row.reviewReason }}</p>
            </section>
        </template>
    </HeadquartersSurface>
</template>
