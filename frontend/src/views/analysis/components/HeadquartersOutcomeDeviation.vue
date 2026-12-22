<script setup lang="ts">
import { ref, watch } from 'vue'
import { useUserStore } from '@/stores/user'
import { downloadHeadquarters } from './headquarters-download'
import HeadquartersFollowupForm from './HeadquartersFollowupForm.vue'
const store = useUserStore()
const followupOpen = ref(false)
const source = ref<{ projectId: number; id: number; kind: 'OUTCOME'; name: string }>()
import {
    headquartersAnalysisApi,
    type HeadquartersReportQuery,
    type HeadquartersOutcomeReport,
} from '@/api/modules/headquarters/analysis'
const props = defineProps<{ base: HeadquartersReportQuery }>()
const dates = ref({ serviceFrom: '', serviceTo: '', managerId: '' })
const report = ref<HeadquartersOutcomeReport>()
const busy = ref(false)
const currentQuery = ref<Record<string, unknown>>({})
let version = 0
async function refresh() {
    const current = ++version
    busy.value = true
    try {
        const q = {
            ...props.base,
            serviceFrom: dates.value.serviceFrom || undefined,
            serviceTo: dates.value.serviceTo || undefined,
            managerId: dates.value.managerId.trim() ? Number(dates.value.managerId) : undefined,
        }
        const result = await headquartersAnalysisApi.outcomeDeviation(q)
        if (current === version) {
            report.value = result
            currentQuery.value = q
        }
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
function openFollowup(projectId: number, id: number, name: string) {
    source.value = { projectId, id, kind: 'OUTCOME', name }
    followupOpen.value = true
}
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
            <el-button
                v-if="store.hasPermission('analysis:report:export')"
                @click="downloadHeadquarters('outcomes', currentQuery)"
            >
                导出当前成果明细
            </el-button>
            <el-table :data="report.quantitative" empty-text="无定量原指标">
                <el-table-column prop="projectName" label="项目" />
                <el-table-column prop="name" label="原指标" />
                <el-table-column prop="unit" label="单位" />
                <el-table-column prop="target" label="当前目标" />
                <el-table-column prop="completed" label="有效完成" />
                <el-table-column prop="shortfall" label="尚差" />
                <el-table-column prop="rate" label="完成率 (%)" />
                <el-table-column
                    v-if="
                        store.hasPermission('headquarters:project:followup-create') &&
                        store.hasPermission('headquarters:project:followup-view')
                    "
                    label="跟进"
                >
                    <template #default="{ row }">
                        <el-button
                            v-if="Number(row.shortfall) > 0"
                            link
                            @click="openFollowup(row.projectId, row.id, row.name)"
                        >
                            创建成果跟进
                        </el-button>
                    </template>
                </el-table-column>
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
        <HeadquartersFollowupForm v-model="followupOpen" :source="source" />
    </section>
</template>
