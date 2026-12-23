<script setup lang="ts">
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'
import {
    headquartersApi,
    type HeadquartersPlanDetails,
    type HeadquartersMilestone,
} from '@/api/modules/headquarters/projects'
import { formatDateTime } from '@/utils/dateTime'

const props = defineProps<{ inline?: boolean; id: number | undefined }>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ changed: [] }>()
const detail = ref<HeadquartersPlanDetails>()
const summary = ref('')
const milestones = ref<HeadquartersMilestone[]>([])
const loading = ref(false)
const busy = ref(false)
const dirty = computed(
    () =>
        summary.value !== (detail.value?.plan?.summary ?? '') ||
        JSON.stringify(milestones.value) !== JSON.stringify(detail.value?.plan?.milestones ?? []),
)

async function load(id: number) {
    loading.value = true
    try {
        const result = await headquartersApi.plan(id)
        if (visible.value && props.id === id) {
            detail.value = result
            summary.value = result.plan?.summary ?? ''
            milestones.value = (result.plan?.milestones ?? []).map((item) => ({ ...item }))
        }
    } catch {
        /* 请求层已提示 */
    } finally {
        if (props.id === id) loading.value = false
    }
}

watch(
    [visible, () => props.id],
    ([open, id]) => {
        if (!open || !id) return
        detail.value = undefined
        void load(id)
    },
    { immediate: true },
)

async function save() {
    if (!detail.value?.canEdit || busy.value) return
    const { id, version } = detail.value
    if (milestones.value.some((item) => !item.title.trim() || !item.dueDate)) {
        ElMessage.warning('请填写每个里程碑的名称与日期')
        return
    }
    busy.value = true
    try {
        await headquartersApi.savePlan(id, {
            version,
            summary: summary.value,
            milestones: milestones.value,
        })
        await load(id)
        emit('changed')
        ElMessage.closeAll()
        ElMessage.success('实施计划草稿已保存')
    } catch {
        /* 保留未保存内容 */
    } finally {
        busy.value = false
    }
}

async function confirm() {
    if (!detail.value?.canEdit || dirty.value || busy.value) return
    const { id, version } = detail.value
    try {
        await ElMessageBox.confirm(
            '确认后将冻结实施方案与里程碑，项目仍处于筹备中。',
            '确认计划基线',
            {
                confirmButtonText: '确认基线',
                cancelButtonText: '取消',
                type: 'warning',
            },
        )
    } catch {
        return
    }
    busy.value = true
    try {
        await headquartersApi.confirmPlan(id, version)
        await load(id)
        emit('changed')
        ElMessage.success('计划基线已确认')
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
    }
}
async function startProject() {
    if (!detail.value?.canStart || busy.value) return
    const { id, version } = detail.value
    try {
        await ElMessageBox.confirm(
            '开始执行后将锁定筹备设置，请核对已确认计划和全部指标目标。',
            '开始执行',
            { type: 'warning' },
        )
    } catch {
        return
    }
    busy.value = true
    try {
        await headquartersApi.start(id, version)
        await load(id)
        emit('changed')
        ElMessage.success('项目已开始执行')
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        title="实施计划"
        width="min(660px, calc(100vw - 32px))"
        :close-on-click-modal="!busy"
    >
        <div v-loading="loading" class="plan-dialog">
            <template v-if="detail">
                <p>
                    {{ detail.name }} · {{ detail.startDate ?? '—' }} 至 {{ detail.endDate ?? '—' }}
                </p>
                <el-form
                    v-if="detail.canEdit"
                    label-position="top"
                    :disabled="busy"
                    @submit.prevent
                >
                    <el-form-item label="实施方案">
                        <el-input v-model="summary" type="textarea" maxlength="4000" />
                    </el-form-item>
                    <div v-for="(item, index) in milestones" :key="index" class="milestone-row">
                        <el-form-item :label="'里程碑名称 ' + (index + 1)">
                            <el-input v-model="item.title" maxlength="150" />
                        </el-form-item>
                        <el-form-item :label="'里程碑日期 ' + (index + 1)">
                            <el-input
                                v-model="item.dueDate"
                                type="date"
                                :min="detail.startDate ?? undefined"
                                :max="detail.endDate ?? undefined"
                            />
                        </el-form-item>
                        <el-button link @click="milestones.splice(index, 1)">移除</el-button>
                    </div>
                    <div class="plan-actions">
                        <el-button
                            :disabled="milestones.length >= 30"
                            @click="milestones.push({ title: '', dueDate: '' })"
                        >
                            添加里程碑
                        </el-button>
                        <el-button @click="save" :loading="busy">保存计划</el-button>
                        <el-button
                            :disabled="
                                dirty || !detail.plan?.summary || !detail.plan?.milestones?.length
                            "
                            type="primary"
                            :loading="busy"
                            @click="confirm"
                        >
                            确认计划基线
                        </el-button>
                    </div>
                </el-form>
                <el-descriptions v-else-if="detail.plan" title="已确认基线" :column="1" border>
                    <el-descriptions-item label="确认信息">
                        {{ detail.plan.confirmedByName ?? '—' }} ·
                        {{ formatDateTime(detail.plan.confirmedAt) }}
                    </el-descriptions-item>
                    <el-descriptions-item label="实施方案">
                        {{ detail.plan.summary }}
                    </el-descriptions-item>
                    <el-descriptions-item label="里程碑">
                        <ul>
                            <li v-for="(item, index) in detail.plan.milestones" :key="index">
                                {{ item.dueDate }} · {{ item.title }}
                            </li>
                        </ul>
                    </el-descriptions-item>
                </el-descriptions>
                <el-empty v-else description="暂无已确认的实施计划" />
                <el-button
                    v-if="detail.canStart"
                    type="primary"
                    :loading="busy"
                    @click="startProject"
                >
                    开始执行
                </el-button>
            </template>
        </div>
    </HeadquartersSurface>
</template>

<style scoped>
.plan-dialog {
    min-height: 80px;
}
.milestone-row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
}
.plan-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}
</style>
