<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { headquartersApi, type HeadquartersOutcomes } from '@/api/modules/headquarters'

const props = defineProps<{ id: number | undefined }>()
const visible = defineModel<boolean>({ default: false })
const data = ref<HeadquartersOutcomes>()
const form = ref({
    metricId: undefined as number | undefined,
    serviceDate: '',
    sourceDescription: '',
    quantity: '',
    description: '',
})
const requestKey = ref('')
const busy = ref(false)
const selected = computed(() => data.value?.options.find((item) => item.id === form.value.metricId))
function reset() {
    form.value = {
        metricId: undefined,
        serviceDate: '',
        sourceDescription: '',
        quantity: '',
        description: '',
    }
    requestKey.value = crypto.randomUUID()
}
async function load(id: number) {
    const result = await headquartersApi.outcomes(id)
    if (visible.value && props.id === id) data.value = result
}
watch([visible, () => props.id], ([open, id]) => {
    data.value = undefined
    reset()
    if (open && id)
        void load(id).catch(() => {
            /* 请求层已提示 */
        })
})
async function save() {
    const id = props.id
    if (!id || !selected.value || busy.value) return
    const { serviceDate, sourceDescription, quantity, description } = form.value
    if (!serviceDate || !sourceDescription.trim()) return
    const value =
        selected.value.kind === 'QUANTITATIVE'
            ? { quantity: quantity.trim() }
            : { description: description.trim() }
    busy.value = true
    try {
        await headquartersApi.createOutcome(id, {
            metricId: selected.value.id,
            serviceDate,
            sourceDescription: sourceDescription.trim(),
            requestKey: requestKey.value,
            ...value,
        })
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
    <el-dialog v-model="visible" title="项目成果登记" width="min(780px, 94vw)">
        <template v-if="data">
            <el-form v-if="data.canCreate" label-position="top" @submit.prevent="save">
                <el-form-item label="原项目指标">
                    <el-select v-model="form.metricId" placeholder="选择原项目指标">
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
                    native-type="submit"
                    :loading="busy"
                    :disabled="!selected || !form.serviceDate || !form.sourceDescription.trim()"
                >
                    保存成果草稿
                </el-button>
            </el-form>
            <h3>我登记的成果（最近 100 条）</h3>
            <el-empty v-if="!data.rows.length" description="暂无本人登记记录" />
            <ul v-else>
                <li v-for="row in data.rows" :key="row.id">
                    <strong>{{ row.metricName }}</strong>
                    · {{ row.serviceDate }} · {{ row.status === 'DRAFT' ? '草稿' : row.status }}
                    <p>{{ row.sourceDescription }}</p>
                    <p>
                        {{
                            row.quantity === null ? row.description : row.quantity + ' ' + row.unit
                        }}
                    </p>
                </li>
            </ul>
        </template>
    </el-dialog>
</template>
