<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import { fieldRule, textIssue, decimalIssue, validateForm } from '@/utils/businessValidation'
import { contractPackageApi } from '@/api/modules/service/contract-package'
import type { Project, Indicator } from '@/api/modules/service/contract-package-types'
import { useUserStore } from '@/stores/user'
import IndicatorPanel from './IndicatorPanel.vue'
import CalculationRuleDialog from './CalculationRuleDialog.vue'

const props = defineProps<{ project: Project; refresh: () => Promise<void> }>()
const busy = defineModel<boolean>('busy', { required: true })
const store = useUserStore()
const has = (permission: string) => props.project.canManage && store.hasPermission(permission)
const ruleOpen = ref(false),
    ruleIndicator = ref<{ id: number; name: string; unit: string }>()
function openCalculationRule(row: { id: number; name: string; unit: string }) {
    ruleIndicator.value = row
    ruleOpen.value = true
}
const categories = computed(() =>
    Array.from(
        new Set(props.project.indicators.flatMap((row) => (row.category ? [row.category] : []))),
    ).sort((a, b) => a.localeCompare(b, 'zh-CN')),
)
function suggestCategories(keyword: string, done: (items: { value: string }[]) => void) {
    const term = keyword.trim().toLowerCase()
    done(
        categories.value
            .filter(
                (name) =>
                    !['全部指标', '未分类'].includes(name) && name.toLowerCase().includes(term),
            )
            .map((value) => ({ value })),
    )
}
const indicatorDialog = ref(false),
    allocationDialog = ref(false),
    selected = ref<Indicator>()
const indicator = reactive({
    category: '',
    name: '',
    unit: '人次',
    definition: '',
    targetValue: '0.00',
})
const allocations = ref<
    Array<{ teamId: number; teamName: string; targetValue: string; selected: boolean }>
>([])
const targetPlan = reactive({ targetValue: '0.00', reason: '' })
const indicatorRef = ref<FormInstance>(),
    allocationRef = ref<FormInstance>()
const allocationModel = computed(() => ({ ...targetPlan, allocations: allocations.value }))
const indicatorRules: FormRules = {
    category: [
        fieldRule((value) => {
            const category = String(value ?? '').trim()
            if (category.length > 50) return '指标分类最多 50 个字符'
            if (category !== selected.value?.category && ['全部指标', '未分类'].includes(category))
                return '该名称为系统分组，请更换分类名称或留空'
        }),
    ],
    name: [fieldRule((value) => textIssue(value, '指标名称', 150))],
    unit: [fieldRule((value) => textIssue(value, '单位', 20))],
    definition: [fieldRule((value) => textIssue(value, '统计口径', 5000))],
    targetValue: [fieldRule((value) => decimalIssue(value, '合同目标', true))],
}
const allocationRules: FormRules = {
    targetValue: [fieldRule((value) => decimalIssue(value, '合同目标', true))],
    reason: [
        fieldRule((value) =>
            selected.value?.status === 'ACTIVE' ? textIssue(value, '调整原因', 1000) : undefined,
        ),
    ],
}
/** 阻止重复写入，成功后重读全部版本并给出统一反馈。 */
async function operate(work: () => Promise<unknown>, validate?: () => Promise<boolean>) {
    if (busy.value) return
    busy.value = true
    try {
        if (validate && !(await validate())) return
        await work()
        indicatorDialog.value = false
        allocationDialog.value = false
        await props.refresh()
        ElMessage.success('已保存')
    } catch {
        /* 请求层提示 */
    } finally {
        busy.value = false
    }
}
/** 打开指标资料副本；修改目标的完整分配在独立操作中提交。 */
function editIndicator(row?: Indicator, category = '') {
    selected.value = row
    Object.assign(
        indicator,
        row
            ? {
                  category: row.category ?? '',
                  name: row.name,
                  unit: row.unit,
                  definition: row.definition,
                  targetValue: row.targetValue ?? '0.00',
              }
            : { category, name: '', unit: '人次', definition: '', targetValue: '0.00' },
    )
    indicatorDialog.value = true
}
/** 分配表可选择实际承担指标的部分团队，完整方案在一次请求中保存。 */
function editAllocations(row: Indicator) {
    selected.value = row
    targetPlan.targetValue = row.targetValue ?? '0.00'
    targetPlan.reason = ''
    allocations.value = props.project.teams.map((t) => ({
        teamId: t.teamId,
        teamName: t.teamName,
        targetValue: row.allocations.find((a) => a.teamId === t.teamId)?.targetValue ?? '0.00',
        selected: row.allocations.some((a) => a.teamId === t.teamId),
    }))
    allocationDialog.value = true
}
/** 提交整个分配方案；已启用指标同时传入最新合同目标和调整原因。 */
function saveAllocations() {
    const row = selected.value!
    void operate(
        () =>
            contractPackageApi.allocations(
                props.project.id,
                row,
                allocations.value
                    .filter((a) => a.selected)
                    .map((a) => ({ teamId: a.teamId, targetValue: a.targetValue })),
                targetPlan.targetValue,
                targetPlan.reason,
            ),
        () => validateForm(allocationRef.value),
    )
}
function saveIndicator() {
    void operate(
        () =>
            contractPackageApi.indicator(
                props.project.id,
                { ...indicator, category: indicator.category?.trim() || null },
                selected.value,
            ),
        () => validateForm(indicatorRef.value),
    )
}
function activateIndicator(row: Indicator) {
    void operate(() => contractPackageApi.activateIndicator(props.project.id, row))
}
function removeIndicator(row: Indicator) {
    void operate(() => contractPackageApi.removeIndicator(props.project.id, row))
}
</script>
<template>
    <IndicatorPanel
        :project="project"
        :categories="categories"
        :can-manage="has('service:indicator:manage')"
        :can-allocate="has('service:indicator:allocate')"
        :busy="busy"
        @create="editIndicator(undefined, $event)"
        @edit="editIndicator"
        @allocate="editAllocations"
        @rules="openCalculationRule"
        @activate="activateIndicator"
        @remove="removeIndicator"
    />
    <CalculationRuleDialog @saved="props.refresh" v-model="ruleOpen" :indicator="ruleIndicator" />
    <el-dialog
        v-model="indicatorDialog"
        :title="selected ? '编辑指标' : '新增指标'"
        width="min(580px, 94vw)"
        destroy-on-close
    >
        <el-form
            ref="indicatorRef"
            class="business-form"
            :model="indicator"
            :rules="indicatorRules"
            label-width="100px"
            scroll-to-error
        >
            <el-form-item label="名称" prop="name" required>
                <el-input v-model="indicator.name" maxlength="150" />
            </el-form-item>
            <el-form-item label="指标分类" prop="category">
                <el-autocomplete
                    v-model="indicator.category"
                    :fetch-suggestions="suggestCategories"
                    clearable
                    maxlength="50"
                    placeholder="选择或输入分类，留空归入未分类"
                />
            </el-form-item>
            <el-form-item label="单位" prop="unit" required>
                <el-input v-model="indicator.unit" maxlength="20" />
            </el-form-item>
            <el-form-item label="统计口径" prop="definition" required>
                <el-input v-model="indicator.definition" type="textarea" maxlength="5000" />
            </el-form-item>
            <el-form-item label="合同目标" prop="targetValue" required>
                <el-input
                    v-model="indicator.targetValue"
                    :disabled="selected?.status === 'ACTIVE'"
                />
            </el-form-item>
        </el-form>
        <template #footer>
            <el-button @click="indicatorDialog = false">取消</el-button>
            <el-button type="primary" :loading="busy" @click="saveIndicator()">保存</el-button>
        </template>
    </el-dialog>
    <el-dialog
        v-model="allocationDialog"
        destroy-on-close
        :title="selected ? selected.name + ' · 团队目标分配' : '团队目标分配'"
        width="min(620px, 94vw)"
    >
        <el-alert
            title="启用时团队目标总和须等于合同目标；已有月报的团队不可取消分配。"
            type="info"
            :closable="false"
            class="notice"
        />
        <el-form
            ref="allocationRef"
            class="business-form"
            :model="allocationModel"
            :rules="allocationRules"
            label-width="100px"
            scroll-to-error
        >
            <el-form-item label="合同目标" prop="targetValue" required>
                <el-input
                    v-model="targetPlan.targetValue"
                    :disabled="selected?.status !== 'ACTIVE'"
                />
            </el-form-item>
            <el-form-item
                v-if="selected?.status === 'ACTIVE'"
                label="调整原因"
                prop="reason"
                required
            >
                <el-input v-model="targetPlan.reason" type="textarea" maxlength="1000" />
            </el-form-item>
            <el-form-item
                v-for="(a, index) in allocations"
                :key="a.teamId"
                :prop="`allocations.${index}.targetValue`"
                :rules="[
                    fieldRule((value) =>
                        a.selected ? decimalIssue(value, '团队目标', true) : undefined,
                    ),
                ]"
            >
                <el-checkbox
                    v-model="a.selected"
                    @change="allocationRef?.clearValidate(`allocations.${index}.targetValue`)"
                >
                    {{ a.teamName }}
                </el-checkbox>
                <el-input v-model="a.targetValue" :disabled="!a.selected" placeholder="团队目标" />
            </el-form-item>
        </el-form>
        <template #footer>
            <el-button @click="allocationDialog = false">取消</el-button>
            <el-button type="primary" :loading="busy" @click="saveAllocations">
                保存完整方案
            </el-button>
        </template>
    </el-dialog>
</template>
<style scoped>
.notice {
    margin-bottom: 20px;
}
.el-form {
    max-width: 760px;
}
</style>
