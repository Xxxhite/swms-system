<script setup lang="ts">
import { ref, watch } from 'vue'
import { useUserStore } from '@/stores/user'
import { downloadHeadquarters } from './headquarters-download'
import {
    headquartersAnalysisApi,
    type HeadquartersDetailReport,
    type HeadquartersDimension,
    type HeadquartersReportQuery,
} from '@/api/modules/headquarters/analysis'
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{
    base: HeadquartersReportQuery
    group?: { dimension: HeadquartersDimension; groupKey: string; name: string }
}>()
const report = ref<HeadquartersDetailReport>()
const page = ref(1)
const busy = ref(false)
const store = useUserStore()
let version = 0
function filters() {
    return props.group
        ? { ...props.base, dimension: props.group.dimension, groupKey: props.group.groupKey }
        : null
}
async function load() {
    const q = filters()
    if (!visible.value || !q) return
    const id = ++version
    busy.value = true
    try {
        const data = await headquartersAnalysisApi.distributionDetails({ ...q, page: page.value })
        if (id === version) report.value = data
    } catch {
        /* 请求层提示 */
    } finally {
        if (id === version) busy.value = false
    }
}
function download() {
    const q = filters()
    if (q) void downloadHeadquarters('distribution', q)
}
watch([visible, () => props.base, () => props.group], () => {
    page.value = 1
    report.value = undefined
    void load()
})
</script>
<template>
    <el-dialog
        v-model="visible"
        :title="'项目分组明细：' + (group?.name ?? '')"
        width="min(1020px,94vw)"
    >
        <section v-loading="busy" v-if="report">
            <p>
                共 {{ report.total.count }} 个项目
                <span v-if="report.maySeeAmount">
                    ，合同初始额 {{ report.total.amount ?? '待补录' }}
                </span>
                。
            </p>
            <el-button v-if="store.hasPermission('analysis:report:export')" @click="download">
                导出此分组
            </el-button>
            <el-table :data="report.rows">
                <el-table-column prop="code" label="编号" />
                <el-table-column prop="name" label="项目" />
                <el-table-column prop="districtName" label="区县" />
                <el-table-column prop="signerName" label="签单人" />
                <el-table-column prop="signedOn" label="实际签约日期" />
                <el-table-column v-if="report.maySeeAmount" prop="amount" label="原合同额" />
            </el-table>
            <el-pagination
                v-model:current-page="page"
                :page-size="report.pageSize"
                :total="report.total.count"
                layout="prev,pager,next,total"
                @current-change="load"
            />
        </section>
    </el-dialog>
</template>
