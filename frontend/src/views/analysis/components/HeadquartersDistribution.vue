<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import HeadquartersDistributionDetails from './HeadquartersDistributionDetails.vue'
import { downloadHeadquarters } from './headquarters-download'
import HeadquartersFollowups from './HeadquartersFollowups.vue'
import { useRoute } from 'vue-router'
import HeadquartersReceivableRisk from './HeadquartersReceivableRisk.vue'
import { useUserStore } from '@/stores/user'
import HeadquartersOutcomeDeviation from './HeadquartersOutcomeDeviation.vue'
import {
    headquartersAnalysisApi,
    type HeadquartersDistribution,
    type HeadquartersReportQuery,
} from '@/api/modules/headquarters-analysis'
const filters = ref({
    keyword: '',
    sourceId: '',
    regionCode: '',
    serviceFieldCode: '',
    objectCode: '',
    brandCode: '',
    signerId: '',
    signedFrom: '',
    signedTo: '',
})
const report = ref<HeadquartersDistribution>()
const requested = ref<HeadquartersReportQuery>({})
const route = useRoute()
const section = ref<'distribution' | 'outcomes' | 'risk' | 'followups'>(
    route.query.section === 'followups' ? 'followups' : 'distribution',
)
const store = useUserStore()
const details = ref<{
    dimension: keyof HeadquartersDistribution['groups']
    groupKey: string
    name: string
}>()
const detailOpen = ref(false)
function drill(groupKey: string, name: string) {
    details.value = { dimension: group.value, groupKey, name }
    detailOpen.value = true
}
const canViewRisk = computed(
    () =>
        store.hasPermission('headquarters:project:amount') &&
        store.hasPermission('headquarters:project:receivable-view'),
)
const busy = ref(false)
const group = ref<keyof HeadquartersDistribution['groups']>('sources')
const names = {
    sources: '项目来源',
    districts: '区县',
    fields: '领域',
    objects: '对象',
    brands: '品牌',
    signers: '签单人（有日期项目）',
    signedMonths: '签约月份',
}
const groupRows = computed(() => report.value?.groups[group.value] ?? [])
const fieldNames = {
    keyword: '项目编号或名称',
    sourceId: '项目来源编号',
    regionCode: '地区编码',
    serviceFieldCode: '领域编码',
    objectCode: '对象编码',
    brandCode: '品牌编码',
    signerId: '签单人编号',
    signedFrom: '签约日期从',
    signedTo: '签约日期到',
}
let version = 0
function query() {
    const f = filters.value
    return {
        keyword: f.keyword.trim() || undefined,
        sourceId: f.sourceId.trim() ? Number(f.sourceId) : undefined,
        regionCode: f.regionCode.trim() || undefined,
        serviceFieldCode: f.serviceFieldCode.trim() || undefined,
        objectCode: f.objectCode.trim() || undefined,
        brandCode: f.brandCode.trim() || undefined,
        signerId: f.signerId.trim() ? Number(f.signerId) : undefined,
        signedFrom: f.signedFrom || undefined,
        signedTo: f.signedTo || undefined,
    }
}
async function refresh() {
    const ticket = ++version
    busy.value = true
    try {
        const q = query()
        const result = await headquartersAnalysisApi.distribution(q)
        if (ticket === version) {
            requested.value = q
            report.value = result
        }
    } catch {
        /* 请求层提示 */
    } finally {
        if (ticket === version) busy.value = false
    }
}
onMounted(() => void refresh())
</script>
<template>
    <section v-loading="busy">
        <h3>总部项目分布与签约</h3>
        <el-form
            class="distribution-filters filter-form"
            label-position="top"
            @submit.prevent="refresh"
        >
            <el-form-item v-for="(name, key) in fieldNames" :key="key" :label="name">
                <el-input
                    v-model="filters[key]"
                    :type="key === 'signedFrom' || key === 'signedTo' ? 'date' : 'text'"
                    clearable
                />
            </el-form-item>
            <el-form-item label=" ">
                <el-button native-type="submit" type="primary">统计</el-button>
            </el-form-item>
        </el-form>
        <el-radio-group v-model="section" aria-label="总部分析类型">
            <el-radio-button value="distribution">项目分布与签约</el-radio-button>
            <el-radio-button value="outcomes">成果偏差</el-radio-button>
            <el-radio-button v-if="canViewRisk" value="risk">回款风险</el-radio-button>
            <el-radio-button
                v-if="store.hasPermission('headquarters:project:followup-view')"
                value="followups"
            >
                风险跟进
            </el-radio-button>
        </el-radio-group>
        <HeadquartersOutcomeDeviation v-if="section === 'outcomes'" :base="requested" />
        <HeadquartersReceivableRisk
            v-else-if="section === 'risk' && canViewRisk"
            :base="requested"
        />
        <HeadquartersFollowups
            v-else-if="
                section === 'followups' && store.hasPermission('headquarters:project:followup-view')
            "
        />
        <template v-else-if="report">
            <p class="distribution-summary">
                项目 {{ report.total.count }} 项；有签约日期
                {{ report.signed.count }} 项，日期待补录 {{ report.signedUnknown }} 项。
            </p>
            <p v-if="report.maySeeAmount">
                初始合同金额：{{ report.total.amount ?? '无已填金额' }}（{{
                    report.total.amountKnown
                }}
                项已填）；有签约日期项目的合同金额：{{ report.signed.amount ?? '无已填金额' }}。
            </p>
            <p>
                总数和合同额按项目记一次。多对象或多品牌分组可交叉，不可将各组直接相加。签约日期与项目创建时间、服务日期分开。
            </p>
            <el-select v-model="group" aria-label="分布维度">
                <el-option v-for="(name, key) in names" :key="key" :label="name" :value="key" />
            </el-select>
            <el-button
                v-if="store.hasPermission('analysis:report:export')"
                @click="downloadHeadquarters('distribution', { ...requested })"
            >
                导出当前分布明细
            </el-button>
            <el-table :data="groupRows" empty-text="无匹配项目">
                <el-table-column prop="name" label="分组" />
                <el-table-column label="项目数">
                    <template #default="{ row }">
                        <el-button link type="primary" @click="drill(row.key, row.name)">
                            {{ row.count }}
                        </el-button>
                    </template>
                </el-table-column>
                <el-table-column v-if="report.maySeeAmount" prop="amount" label="初始合同额">
                    <template #default="{ row }">{{ row.amount ?? '待补录' }}</template>
                </el-table-column>
            </el-table>
        </template>
        <HeadquartersDistributionDetails v-model="detailOpen" :base="requested" :group="details" />
    </section>
</template>

<style scoped>
.distribution-filters {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
    background: #f7faf8;
    border: 1px solid var(--swms-work-border);
    border-radius: 10px;
    padding: 12px;
    gap: 10px 14px;
    margin-bottom: 16px;
}
.distribution-summary {
    padding: 10px 12px;
    border-radius: 8px;
    background: #e9f3ed;
    color: #214f44;
    font-weight: 650;
}
</style>
