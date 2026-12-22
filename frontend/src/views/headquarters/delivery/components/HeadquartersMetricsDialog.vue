<script setup lang="ts">
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import {
    headquartersApi,
    type HeadquartersMetric,
    type HeadquartersMetrics,
} from '@/api/modules/headquarters/projects'

const props = defineProps<{ inline?: boolean; id: number | undefined }>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ changed: [] }>()
const data = ref<HeadquartersMetrics>()
const draft = ref<HeadquartersMetric>()
const busy = ref(false)
const targetDraft = ref<{
    metricId: number
    name: string
    unit: string
    kind: 'QUANTITATIVE' | 'QUALITATIVE'
    quantity: string
    criterion: string
}>()

function editMetric(row?: HeadquartersMetric) {
    targetDraft.value = undefined
    draft.value = row
        ? { ...row }
        : { id: null, name: '', unit: '', definition: '', standardId: null }
}

function openTarget(row: HeadquartersMetrics['rows'][number]) {
    draft.value = undefined
    targetDraft.value = {
        metricId: row.id,
        name: row.name,
        unit: row.unit,
        kind: row.target?.kind ?? 'QUANTITATIVE',
        quantity: row.target?.quantity ?? '',
        criterion: row.target?.criterion ?? '',
    }
}

async function saveTarget() {
    const id = props.id
    const target = targetDraft.value
    if (!id || !target || !data.value?.canEdit || busy.value) return
    const { version } = data.value
    const input =
        target.kind === 'QUANTITATIVE'
            ? { version, kind: target.kind, quantity: target.quantity.trim() }
            : { version, kind: target.kind, criterion: target.criterion.trim() }
    busy.value = true
    try {
        await headquartersApi.saveMetricTarget(id, target.metricId, input)
        await load(id)
        targetDraft.value = undefined
        emit('changed')
    } catch {
        /* 请求层已提示，保留录入内容 */
    } finally {
        busy.value = false
    }
}

async function load(id: number) {
    const result = await headquartersApi.metrics(id)
    if (props.id === id && visible.value) data.value = result
}

watch(
    [visible, () => props.id],
    ([open, id]) => {
        data.value = undefined
        targetDraft.value = undefined
        draft.value = undefined
        if (open && id)
            void load(id).catch(() => {
                /* 请求层已提示 */
            })
    },
    { immediate: true },
)

async function save() {
    const id = props.id
    if (!id || !data.value?.canEdit || !draft.value || busy.value) return
    busy.value = true
    try {
        const { id: metricId, name, unit, definition, standardId } = draft.value
        await headquartersApi.saveMetric(id, {
            id: metricId,
            name,
            unit,
            definition,
            standardId,
            version: data.value.version,
        })
        await load(id)
        draft.value = undefined
        emit('changed')
    } catch {
        /* 请求层已提示，保留录入内容 */
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        title="项目指标与统计口径"
        width="min(760px, 94vw)"
    >
        <template v-if="data">
            <el-empty v-if="!data.rows.length" description="尚未录入项目指标" />
            <div v-for="row in data.rows" :key="row.id">
                <p>
                    <strong>{{ row.name }}</strong>
                    （{{ row.unit }}）
                </p>
                <p>{{ row.definition }}</p>
                <p v-if="row.standardCode">
                    标准口径：{{ row.standardName }}（{{ row.standardCode }}） ·
                    {{ row.standardDefinition }}
                </p>
                <p v-else>未映射，仅列明细</p>
                <p v-if="row.target?.kind === 'QUANTITATIVE'">
                    定量目标：{{ row.target.quantity }} {{ row.unit }}
                </p>
                <p v-else-if="row.target?.kind === 'QUALITATIVE'">
                    定性达成标准：{{ row.target.criterion }}
                </p>
                <p v-else>尚未设置目标</p>
                <p v-if="row.progress?.kind === 'QUANTITATIVE'">
                    确认有效量：{{ row.progress.effectiveQuantity }} {{ row.unit }} · 完成率
                    {{ row.progress.completionRate }}%
                </p>
                <p v-else-if="row.progress?.kind === 'QUALITATIVE'">
                    已确认事实：{{ row.progress.confirmedFacts }} 条 · 未评价
                </p>
                <el-button v-if="data.canEdit" link type="primary" @click="openTarget(row)">
                    设置目标
                </el-button>

                <el-button v-if="data.canEdit" link type="primary" @click="editMetric(row)">
                    编辑指标
                </el-button>
            </div>
            <el-button v-if="data.canEdit" @click="editMetric()">新增指标</el-button>
            <el-form
                v-if="targetDraft && data.canEdit"
                label-position="top"
                @submit.prevent="saveTarget"
            >
                <h3>{{ targetDraft.name }} · 指标目标</h3>
                <el-form-item label="目标类型">
                    <el-radio-group v-model="targetDraft.kind">
                        <el-radio value="QUANTITATIVE">定量</el-radio>
                        <el-radio value="QUALITATIVE">定性</el-radio>
                    </el-radio-group>
                </el-form-item>
                <el-form-item
                    v-if="targetDraft.kind === 'QUANTITATIVE'"
                    :label="'定量目标（' + targetDraft.unit + '）'"
                >
                    <el-input
                        v-model="targetDraft.quantity"
                        maxlength="13"
                        inputmode="decimal"
                        placeholder="大于零，最多两位小数"
                    />
                </el-form-item>
                <el-form-item v-else label="定性达成标准">
                    <el-input v-model="targetDraft.criterion" type="textarea" maxlength="4000" />
                </el-form-item>
                <el-button type="primary" native-type="submit" :loading="busy">保存目标</el-button>
            </el-form>
            <el-form v-if="draft && data.canEdit" label-position="top" @submit.prevent="save">
                <el-form-item label="指标原名">
                    <el-input v-model="draft.name" maxlength="150" />
                </el-form-item>
                <el-form-item label="原统计口径">
                    <el-input v-model="draft.definition" type="textarea" maxlength="4000" />
                </el-form-item>
                <el-form-item label="单位">
                    <el-input v-model="draft.unit" maxlength="20" />
                </el-form-item>
                <el-form-item label="映射标准口径（可留空）">
                    <el-select
                        v-model="draft.standardId"
                        clearable
                        :empty-values="[null, undefined]"
                        :value-on-clear="null"
                        placeholder="不映射"
                    >
                        <el-option
                            v-for="item in data.standards"
                            :key="item.id"
                            :value="item.id"
                            :label="
                                item.code +
                                ' · ' +
                                item.name +
                                '（' +
                                item.unit +
                                '） ' +
                                item.definition
                            "
                            :disabled="item.unit !== draft.unit.trim()"
                        />
                    </el-select>
                </el-form-item>
                <el-button type="primary" native-type="submit" :loading="busy">保存指标</el-button>
            </el-form>
        </template>
    </HeadquartersSurface>
</template>
