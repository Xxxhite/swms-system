<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { outcomeApi } from '@/api/modules/service/outcome'
import {
    calculationLabels,
    type CalculationMode,
    type CalculationRule,
} from '@/api/modules/service/outcome-types'
import { businessDay } from '@/api/modules/service/service-task-types'
const emit = defineEmits<{ saved: [] }>()
const open = defineModel<boolean>({ required: true }),
    props = defineProps<{ indicator?: { id: number; name: string; unit: string } }>()
const rows = ref<CalculationRule[]>([]),
    mode = ref<CalculationMode>('MANUAL'),
    date = ref(businessDay(new Date())),
    reason = ref(''),
    busy = ref(false),
    loading = ref(false),
    loadedIndicator = ref<number>(),
    loadFailed = ref(false)
let generation = 0
function isCurrent(version: number, id: number) {
    return generation === version && open.value && props.indicator?.id === id
}
async function load() {
    const version = ++generation,
        id = props.indicator?.id
    rows.value = []
    mode.value = 'MANUAL'
    date.value = businessDay(new Date())
    reason.value = ''
    loadedIndicator.value = undefined
    loadFailed.value = false
    busy.value = false
    loading.value = open.value && id !== undefined
    if (!open.value || id === undefined) return
    try {
        const result = await outcomeApi.rules(id)
        if (!isCurrent(version, id)) return
        rows.value = result
        mode.value = result[0]?.mode ?? 'MANUAL'
        loadedIndicator.value = id
    } catch {
        if (isCurrent(version, id)) loadFailed.value = true
    } finally {
        if (isCurrent(version, id)) loading.value = false
    }
}
watch([open, () => props.indicator?.id], load, { immediate: true })
const canEdit = computed(
    () =>
        open.value &&
        props.indicator !== undefined &&
        loadedIndicator.value === props.indicator.id &&
        !loading.value &&
        !busy.value,
)
async function save() {
    const id = props.indicator?.id,
        version = generation
    if (!canEdit.value || id === undefined) return
    if (!reason.value.trim()) {
        ElMessage.warning('请填写口径设置原因')
        return
    }
    busy.value = true
    try {
        await outcomeApi.saveRule(id, {
            mode: mode.value,
            effectiveDate: date.value,
            revision: rows.value[0]?.revision ?? 0,
            reason: reason.value,
        })
        emit('saved')
        ElMessage.success('计算口径已保存')
        if (isCurrent(version, id)) open.value = false
    } catch {
        /* 请求层提示 */
    } finally {
        if (isCurrent(version, id)) busy.value = false
    }
}
</script>
<template>
    <el-dialog
        v-model="open"
        title="成果计算口径"
        width="min(680px, 94vw)"
        :close-on-click-modal="false"
    >
        <p>{{ indicator?.name }}（{{ indicator?.unit }}）</p>
        <el-alert
            title="旧指标默认人工口径。无身份或时间明细的旧档案不能直接切换为人数去重或工作人员小时。新规则保留版本与生效日期。"
            :closable="false"
            type="info"
        />
        <el-alert v-if="loading" title="正在加载计算口径，请稍候" type="info" :closable="false" />
        <el-alert
            v-else-if="loadFailed"
            title="计算口径加载失败，请重试后再编辑"
            type="error"
            :closable="false"
        >
            <el-button link type="primary" @click="load">重新加载</el-button>
        </el-alert>
        <el-form label-position="top" :disabled="!canEdit">
            <el-form-item label="计算方式" required>
                <el-select v-model="mode">
                    <el-option
                        v-for="(label, key) in calculationLabels"
                        :key="key"
                        :label="label"
                        :value="key"
                    />
                </el-select>
            </el-form-item>
            <el-form-item label="启用日期" required>
                <el-date-picker v-model="date" value-format="YYYY-MM-DD" :clearable="false" />
            </el-form-item>
            <el-form-item label="设置原因" required>
                <el-input v-model="reason" type="textarea" maxlength="1000" />
            </el-form-item>
        </el-form>
        <p>
            人数按同项目同指标去重，合同与自然月分别计算；工作人员小时按人合并实际重叠时段，汇总后保留两位小数。
        </p>
        <p v-for="row in rows" :key="row.id">
            第{{ row.revision }}版 · {{ calculationLabels[row.mode] }} ·
            {{ row.effectiveDate }}起：{{ row.reason }}
        </p>
        <template #footer>
            <el-button @click="open = false">关闭</el-button>
            <el-button type="primary" :loading="busy" :disabled="!canEdit" @click="save">
                保存新版本
            </el-button>
        </template>
    </el-dialog>
</template>
