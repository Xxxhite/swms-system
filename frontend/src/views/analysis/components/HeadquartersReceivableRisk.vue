<script setup lang="ts">
import { ref, watch } from 'vue'
import { useUserStore } from '@/stores/user'
import { downloadHeadquarters } from './headquarters-download'
import HeadquartersFollowupForm from './HeadquartersFollowupForm.vue'
const store = useUserStore()
const followupOpen = ref(false)
const source = ref<{ projectId: number; id: number; kind: 'RECEIVABLE'; name: string }>()
import {
    headquartersAnalysisApi,
    type HeadquartersRiskReport,
    type HeadquartersReportQuery,
} from '@/api/modules/headquarters/analysis'
const props = defineProps<{ base: HeadquartersReportQuery }>()
const filters = ref({ receivedFrom: '', receivedTo: '' })
const report = ref<HeadquartersRiskReport>()
const busy = ref(false)
const currentQuery = ref<Record<string, unknown>>({})
let revision = 0
async function refresh() {
    const issued = ++revision
    busy.value = true
    try {
        const q = {
            ...props.base,
            receivedFrom: filters.value.receivedFrom || undefined,
            receivedTo: filters.value.receivedTo || undefined,
        }
        const result = await headquartersAnalysisApi.receivableRisk(q)
        if (issued === revision) {
            report.value = result
            currentQuery.value = q
        }
    } catch {
        /* 请求层提示 */
    } finally {
        if (issued === revision) busy.value = false
    }
}
watch(
    () => props.base,
    () => void refresh(),
    { immediate: true },
)
function openFollowup(projectId: number, i: { id: number; name: string }) {
    source.value = { projectId, id: i.id, kind: 'RECEIVABLE', name: i.name }
    followupOpen.value = true
}
</script>
<template>
    <section v-loading="busy">
        <h3>回款风险</h3>
        <p v-if="report">
            账龄按
            {{
                report.asOf
            }}（UTC+8）和当前有效到账计算。到账日筛选仅用于区间实收，不将旧或未到期的款项挪入逾期。
        </p>
        <el-form inline label-position="top" @submit.prevent="refresh">
            <el-form-item label="实际到账从">
                <el-input v-model="filters.receivedFrom" type="date" />
            </el-form-item>
            <el-form-item label="实际到账到">
                <el-input v-model="filters.receivedTo" type="date" />
            </el-form-item>
            <el-button native-type="submit" type="primary">筛选到账</el-button>
        </el-form>
        <el-button
            v-if="report && store.hasPermission('analysis:report:export')"
            @click="downloadHeadquarters('risk', currentQuery)"
        >
            导出当前回款明细
        </el-button>
        <el-table v-if="report" :data="report.rows" empty-text="无匹配的授权项目">
            <el-table-column type="expand">
                <template #default="{ row }">
                    <ul>
                        <li v-for="i in row.installments" :key="i.id">
                            {{ i.name }}：逾期余额 {{ i.overdueBalance }}，到期日
                            {{ i.dueDate ?? '待定' }}
                            <el-button
                                v-if="
                                    Number(i.overdueBalance) > 0 &&
                                    store.hasPermission('headquarters:project:followup-create') &&
                                    store.hasPermission('headquarters:project:followup-view')
                                "
                                link
                                @click="openFollowup(row.id, i)"
                            >
                                创建回款跟进
                            </el-button>
                        </li>
                    </ul>
                </template>
            </el-table-column>
            <el-table-column prop="name" label="项目" />
            <el-table-column prop="contract" label="合同初始额" />
            <el-table-column prop="settlement" label="批准结项额" />
            <el-table-column prop="receivable" label="有效应收" />
            <el-table-column prop="paid" label="有效实收" />
            <el-table-column
                v-if="report.rows.some((row) => row.receivedInPeriod !== null)"
                prop="receivedInPeriod"
                label="区间实收"
            />
            <el-table-column prop="balance" label="应收差额" />
            <el-table-column prop="overdue" label="逾期余额" />
            <el-table-column prop="pendingDates" label="待定期次" />
            <el-table-column label="备注">
                <template #default="{ row }">
                    <span v-if="row.overpaid">超收待核对。</span>
                    <span v-if="row.differenceReason">{{ row.differenceReason }}</span>
                </template>
            </el-table-column>
        </el-table>
        <HeadquartersFollowupForm v-model="followupOpen" :source="source" />
    </section>
</template>
