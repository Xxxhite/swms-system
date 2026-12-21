<script setup lang="ts">
import { ref, watch } from 'vue'
import {
    headquartersApi,
    type HeadquartersMetric,
    type HeadquartersMetrics,
} from '@/api/modules/headquarters'

const props = defineProps<{ id: number | undefined }>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ changed: [] }>()
const data = ref<HeadquartersMetrics>()
const draft = ref<HeadquartersMetric>()
const busy = ref(false)

async function load(id: number) {
    const result = await headquartersApi.metrics(id)
    if (props.id === id && visible.value) data.value = result
}

watch([visible, () => props.id], ([open, id]) => {
    data.value = undefined
    draft.value = undefined
    if (open && id)
        void load(id).catch(() => {
            /* 请求层已提示 */
        })
})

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
    <el-dialog v-model="visible" title="项目指标与统计口径" width="min(760px, 94vw)">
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
                <el-button v-if="data.canEdit" link type="primary" @click="draft = { ...row }">
                    编辑指标
                </el-button>
            </div>
            <el-button
                v-if="data.canEdit"
                @click="draft = { id: null, name: '', unit: '', definition: '', standardId: null }"
            >
                新增指标
            </el-button>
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
    </el-dialog>
</template>
