<script setup lang="ts">
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { computed, ref, watch } from 'vue'
import {
    headquartersApi,
    type HeadquartersOutcomes,
    type OutcomeReviewState,
} from '@/api/modules/headquarters/projects'

const props = defineProps<{ inline?: boolean; id: number | undefined }>()
const visible = defineModel<boolean>({ default: false })
const data = ref<HeadquartersOutcomes>()
const form = ref({
    metricId: undefined as number | undefined,
    serviceDate: '',
    sourceDescription: '',
    sourceKey: '',
    quantity: '',
    description: '',
})

const statuses: Record<string, string> = {
    DRAFT: '草稿',
    PENDING: '待确认',
    CONFIRMED: '已确认',
    SUPERSEDED: '已被替代',
    RETURNED: '已退回',
}
const currentReview = ref<OutcomeReviewState>()
const reviewOutcomeId = ref<number>()
const reviewerId = ref<number>()
const editing = ref<{ id: number; version: number }>()
async function inspect(outcomeId: number) {
    if (!props.id || busy.value) return
    reviewOutcomeId.value = outcomeId
    currentReview.value = undefined
    reviewerId.value = undefined
    const state = await headquartersApi.outcomeReview(props.id, outcomeId).catch(() => undefined)
    if (reviewOutcomeId.value === outcomeId) currentReview.value = state
}
function editOutcome(row: HeadquartersOutcomes['rows'][number]) {
    editing.value = { id: row.id, version: row.version }
    currentReview.value = undefined
    reviewOutcomeId.value = undefined
    form.value = {
        metricId: row.metricId,
        serviceDate: row.serviceDate,
        sourceDescription: row.sourceDescription,
        sourceKey: row.sourceKey ?? '',
        quantity: row.quantity ?? '',
        description: row.description ?? '',
    }
}
async function submit() {
    const id = props.id
    const outcomeId = reviewOutcomeId.value
    if (!id || !outcomeId || !currentReview.value?.canSubmit || !reviewerId.value || busy.value)
        return
    busy.value = true
    let submitted = false
    try {
        await headquartersApi.submitOutcome(
            id,
            outcomeId,
            currentReview.value.version,
            reviewerId.value,
        )
        submitted = true
        await load(id)
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
    }
    if (submitted) await inspect(outcomeId)
}

const correction = ref<{ id: number; version: number }>()
const correctionReason = ref('')
function openCorrection(row: HeadquartersOutcomes['rows'][number]) {
    correction.value = { id: row.id, version: row.version }
    correctionReason.value = ''
}
async function createCorrection() {
    const id = props.id
    const target = correction.value
    if (!id || !target || busy.value) return
    if (!correctionReason.value.trim()) return ElMessage.warning('请填写成果更正原因')
    busy.value = true
    try {
        const result = await headquartersApi.correctOutcome(
            id,
            target.id,
            target.version,
            correctionReason.value.trim(),
        )
        correction.value = undefined
        await load(id)
        const row = data.value?.rows.find((item) => item.id === result.id)
        if (row) editOutcome(row)
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
    }
}

const requestKey = ref('')
const busy = ref(false)
const selected = computed(() => data.value?.options.find((item) => item.id === form.value.metricId))
function reset() {
    form.value = {
        metricId: undefined,
        serviceDate: '',
        sourceDescription: '',
        sourceKey: '',
        quantity: '',
        description: '',
    }
    requestKey.value = crypto.randomUUID()
}
function cancelEdit() {
    editing.value = undefined
    reset()
}
async function load(id: number) {
    const result = await headquartersApi.outcomes(id)
    if (visible.value && props.id === id) data.value = result
}
watch(
    [visible, () => props.id],
    ([open, id]) => {
        data.value = undefined
        editing.value = undefined
        correction.value = undefined
        currentReview.value = undefined
        reviewOutcomeId.value = undefined
        reset()
        if (open && id)
            void load(id).catch(() => {
                /* 请求层已提示 */
            })
    },
    { immediate: true },
)
async function save() {
    const id = props.id
    if (!id || busy.value) return
    if (!selected.value) return ElMessage.warning('请选择成果指标')
    const { serviceDate, sourceDescription, sourceKey, quantity, description } = form.value
    if (!serviceDate || !sourceDescription.trim())
        return ElMessage.warning('请填写服务日期与实际成果来源')
    const value =
        selected.value.kind === 'QUANTITATIVE'
            ? { quantity: quantity.trim() }
            : { description: description.trim() }
    busy.value = true
    try {
        if (editing.value)
            await headquartersApi.updateOutcome(id, editing.value.id, {
                version: editing.value.version,
                serviceDate,
                sourceDescription,
                ...value,
            })
        else
            await headquartersApi.createOutcome(id, {
                metricId: selected.value.id,
                serviceDate,
                sourceDescription: sourceDescription.trim(),
                requestKey: requestKey.value,
                sourceKey: sourceKey.trim(),
                ...value,
            })
        editing.value = undefined
        reset()
        await load(id)
    } catch {
        /* 保留失败请求的内容与请求标识 */
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        title="项目成果登记"
        width="min(780px, 94vw)"
    >
        <template v-if="data">
            <el-form v-if="data.canCreate" label-position="top" @submit.prevent>
                <el-form-item label="原项目指标">
                    <el-select
                        v-model="form.metricId"
                        :disabled="Boolean(editing)"
                        placeholder="选择原项目指标"
                    >
                        <el-option
                            v-for="option in data.options"
                            :key="option.id"
                            :value="option.id"
                            :label="option.name + '（' + option.unit + ' · #' + option.id + '）'"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item label="服务日期">
                    <el-input
                        v-model="form.serviceDate"
                        type="date"
                        :min="data.startDate ?? undefined"
                        :max="data.endDate ?? undefined"
                    />
                </el-form-item>
                <el-form-item v-if="!editing" label="稳定来源标识">
                    <el-input
                        v-model="form.sourceKey"
                        maxlength="64"
                        placeholder="同一来源始终使用同一编号，如 activity-20260305-a"
                    />
                </el-form-item>
                <el-form-item label="来源依据">
                    <el-input
                        v-model="form.sourceDescription"
                        maxlength="500"
                        type="textarea"
                        placeholder="填写活动或服务依据，不填写不必要的个人身份信息"
                    />
                </el-form-item>
                <el-form-item
                    v-if="selected?.kind === 'QUANTITATIVE'"
                    :label="'数量（' + selected.unit + '）'"
                >
                    <el-input v-model="form.quantity" inputmode="decimal" maxlength="13" />
                </el-form-item>
                <el-form-item v-if="selected?.kind === 'QUALITATIVE'" label="成果事实描述">
                    <el-input v-model="form.description" maxlength="4000" type="textarea" />
                </el-form-item>
                <el-button
                    type="primary"
                    @click="save"
                    :loading="busy"
                    :disabled="
                        !selected ||
                        !form.serviceDate ||
                        !form.sourceDescription.trim() ||
                        (!editing && !form.sourceKey.trim())
                    "
                >
                    {{ editing ? '保存修改' : '保存成果草稿' }}
                </el-button>
            </el-form>
            <el-button v-if="editing" @click="cancelEdit">取消编辑</el-button>
            <h3>我登记的成果（最近 100 条）</h3>
            <el-empty v-if="!data.rows.length" description="暂无本人登记记录" />
            <ul v-else>
                <li v-for="row in data.rows" :key="row.id">
                    <strong>{{ row.metricName }}</strong>
                    · {{ row.serviceDate }} · {{ statuses[row.status] ?? row.status }}
                    <el-button link type="primary" @click="inspect(row.id)">确认记录</el-button>
                    <el-button
                        v-if="data.canCreate && ['DRAFT', 'RETURNED'].includes(row.status)"
                        link
                        @click="editOutcome(row)"
                    >
                        编辑成果
                    </el-button>
                    <el-button
                        v-if="data.canCreate && row.status === 'CONFIRMED'"
                        link
                        @click="openCorrection(row)"
                    >
                        发起更正
                    </el-button>
                    <p v-if="row.replacesId">
                        替代成果 #{{ row.replacesId }} · {{ row.correctionReason }}
                    </p>
                    <p v-if="row.sourceKey">来源标识：{{ row.sourceKey }}</p>
                    <p>{{ row.sourceDescription }}</p>
                    <p>
                        {{
                            row.quantity === null ? row.description : row.quantity + ' ' + row.unit
                        }}
                    </p>
                </li>
            </ul>

            <el-form v-if="correction" label-position="top" @submit.prevent>
                <el-form-item :label="'更正原成果 #' + correction.id + ' 的原因'">
                    <el-input v-model="correctionReason" type="textarea" maxlength="500" />
                </el-form-item>
                <el-button
                    type="primary"
                    @click="createCorrection"
                    :loading="busy"
                    :disabled="!correctionReason.trim()"
                >
                    创建更正草稿
                </el-button>
            </el-form>
            <section v-if="currentReview">
                <h3>成果确认记录</h3>
                <p v-if="!currentReview.history.length">尚未提交</p>
                <ul v-else>
                    <li v-for="round in currentReview.history" :key="round.round">
                        第 {{ round.round }} 轮 · {{ statuses[round.status] }} ·
                        {{ round.reviewerName }}
                        <p v-if="round.reason">退回原因：{{ round.reason }}</p>
                        <p>
                            {{ round.snapshot.serviceDate }} ·
                            {{ round.snapshot.sourceDescription }}
                        </p>
                        <p>{{ round.snapshot.quantity ?? round.snapshot.description }}</p>
                    </li>
                </ul>
                <template v-if="currentReview.canSubmit">
                    <p v-if="!currentReview.candidates.length">
                        暂无具备权限的确认人，请核对项目职责及授权。
                    </p>
                    <el-select v-else v-model="reviewerId" placeholder="选择确认人">
                        <el-option
                            v-for="item in currentReview.candidates"
                            :key="item.id"
                            :value="item.id"
                            :label="item.name"
                        />
                    </el-select>
                    <el-button
                        type="primary"
                        :loading="busy"
                        :disabled="!reviewerId"
                        @click="submit"
                    >
                        提交成果确认
                    </el-button>
                </template>
            </section>
        </template>
    </HeadquartersSurface>
</template>
