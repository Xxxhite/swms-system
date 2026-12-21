<script setup lang="ts">
import { ref, watch } from 'vue'
import {
    headquartersAnalysisApi,
    type HeadquartersReportQuery,
    type HeadquartersOutcomeReport,
} from '@/api/modules/headquarters-analysis'
const props = defineProps<{ base: HeadquartersReportQuery }>()
const dates = ref({ serviceFrom: '', serviceTo: '', managerId: '' })
const report = ref<HeadquartersOutcomeReport>()
const busy = ref(false)
let version = 0
async function refresh() {
    const current = ++version
    busy.value = true
    try {
        const result = await headquartersAnalysisApi.outcomeDeviation({
            ...props.base,
            serviceFrom: dates.value.serviceFrom || undefined,
            serviceTo: dates.value.serviceTo || undefined,
            managerId: dates.value.managerId.trim() ? Number(dates.value.managerId) : undefined,
        })
        if (current === version) report.value = result
    } catch {
        /* 请求层提示 */
    } finally {
        if (current === version) busy.value = false
    }
}
watch(
    () => props.base,
    () => void refresh(),
    { immediate: true },
)
</script>
<template>
    <section v-loading="busy">
        <h3>成果偏差</h3>
        <p>
            采用当前生效的项目原指标目标。服务日期只筛选已确认事实，不按筛选天数折算目标；未达目标不等同于逾期。
        </p>
        <el-form inline label-position="top" @submit.prevent="refresh">
            <el-form-item label="服务日期从">
                <el-input v-model="dates.serviceFrom" type="date" />
            </el-form-item>
            <el-form-item label="服务日期到">
                <el-input v-model="dates.serviceTo" type="date" />
            </el-form-item>
            <el-form-item label="项目经理编号">
                <el-input v-model="dates.managerId" inputmode="numeric" />
            </el-form-item>
            <el-button native-type="submit" type="primary">筛选成果</el-button>
        </el-form>
        <template v-if="report">
            <el-table :data="report.quantitative" empty-text="无定量原指标">
                <el-table-column prop="projectName" label="项目" />
                <el-table-column prop="name" label="原指标" />
                <el-table-column prop="unit" label="单位" />
                <el-table-column prop="target" label="当前目标" />
                <el-table-column prop="completed" label="有效完成" />
                <el-table-column prop="shortfall" label="尚差" />
                <el-table-column prop="rate" label="完成率 (%)" />
            </el-table>
            <h4>定性标准与已确认事实</h4>
            <el-table :data="report.qualitative" empty-text="无定性原指标">
                <el-table-column prop="projectName" label="项目" />
                <el-table-column prop="name" label="原指标" />
                <el-table-column prop="criterion" label="达成标准" />
                <el-table-column prop="facts" label="已确认事实数" />
            </el-table>
            <p v-if="report.unconfigured.length">
                尚未配置目标：{{ report.unconfigured.length }} 个。未映射原指标保持各自口径。
            </p>
        </template>
    </section>
</template>
