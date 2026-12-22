<script setup lang="ts">
import { statusTag, warningLabels } from '@/utils/statusTag'
import PageHeader from '@/components/PageHeader.vue'
import RegionSelect from '@/components/RegionSelect.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import ResponsivePagination from '@/components/ResponsivePagination.vue'
import FilterPanel from '@/components/FilterPanel.vue'
import { useTableSort } from '@/utils/tableSort'
import { projectApi } from '@/api/modules/service/contract-package-projects'
import { onMounted, reactive, ref } from 'vue'
import { useUserStore } from '@/stores/user'
import { useMock } from '@/api/config'
import { formatDateTime } from '@/utils/dateTime'
import { serviceApi } from '@/api/modules/service/records'
import { analysisApi } from '@/api/modules/analysis'
import type { Progress } from '@/api/modules/service/contract-package-types'
const selected = ref<Progress>()
const detailsOpen = ref(false)
function showDetails(row: Progress) {
    selected.value = row
    detailsOpen.value = true
}
const props = defineProps<{ analysis?: boolean }>()
const store = useUserStore(),
    rows = ref<Progress[]>([]),
    total = ref(0),
    loading = ref(false),
    exporting = ref(false)
const filterTeams = ref<Array<{ id: number; name: string }>>([])
const filterProjects = ref<Array<{ id: number; name: string }>>([])
const query = reactive({
    teamId: undefined as number | undefined,
    projectId: undefined as number | undefined,
    page: 1,
    pageSize: 20,
    keyword: '',
    serviceFieldCode: '',
    serviceArea: '',
    regionCode: undefined as string | null | undefined,
    regionUnmapped: undefined as string | undefined,
    warningLevel: '',
    asOfDate: formatDateTime(new Date()).slice(0, 10),
})
const { setTableRef, defaultSort, onSortChange, resetSort } = useTableSort(
    query,
    'endDate',
    'ascending',
    () => load(props.analysis),
)
let generation = 0
/** 监测与报表使用同一后端口径；日期按所在月份累计，预警按当天计算。 */
async function load(analysis = false) {
    if (useMock) return
    const request = ++generation
    loading.value = true
    try {
        const result = await (analysis ? analysisApi.warnings(query) : serviceApi.progress(query))
        if (request === generation) {
            rows.value = result.list
            total.value = result.total
        }
    } catch {
        /* 请求层提示 */
    } finally {
        if (request === generation) loading.value = false
    }
}
/** 新筛选回到第一页，重置保留业务今天并立即查询。 */
function search(analysis = false) {
    query.page = 1
    void load(analysis)
}
function reset(analysis = false) {
    resetSort()
    Object.assign(query, {
        teamId: undefined,
        projectId: undefined,
        keyword: '',
        serviceFieldCode: '',
        serviceArea: '',
        regionCode: undefined,
        regionUnmapped: undefined,
        warningLevel: '',
        asOfDate: formatDateTime(new Date()).slice(0, 10),
    })
    search(analysis)
}
/** 导出全部授权筛选结果，只有拿到合法 Excel 后才创建下载链接。 */
async function download() {
    if (exporting.value) return
    exporting.value = true
    try {
        const blob = await analysisApi.export(query),
            url = URL.createObjectURL(blob),
            link = document.createElement('a')
        link.href = url
        link.download = `月度指标预警_${query.asOfDate}.xlsx`
        link.click()
        URL.revokeObjectURL(url)
    } catch {
        /* 请求层提示 */
    } finally {
        exporting.value = false
    }
}
onMounted(async () => {
    await load(props.analysis)
    if (!useMock) {
        try {
            const options = await projectApi.filterOptions()
            filterTeams.value = options.organizations
            filterProjects.value = options.projects ?? []
        } catch {
            /* 请求层提示 */
        }
    }
})
</script>
<template>
    <section>
        <PageHeader :title="analysis ? '月度指标预警表' : '指标监测'">
            <template #actions>
                <el-button
                    v-if="!useMock && store.hasPermission('analysis:report:export')"
                    :loading="exporting"
                    @click="download"
                >
                    导出 Excel
                </el-button>
            </template>
        </PageHeader>
        <el-card>
            <el-alert
                v-if="useMock"
                title="指标统计请使用真实接口模式。"
                type="info"
                :closable="false"
            />
            <template v-else>
                <p class="list-note">
                    按现有有效记录回算：草稿及撤销不计累计。合同与团队行分别展示，不混合求和；本人局部数据不计算团队完成率。
                </p>
                <FilterPanel regional @submit.prevent="search(analysis)">
                    <el-form-item label="项目／指标">
                        <el-input v-model="query.keyword" clearable />
                    </el-form-item>
                    <el-form-item label="服务领域">
                        <el-input v-model="query.serviceFieldCode" clearable />
                    </el-form-item>
                    <el-form-item label="项目">
                        <el-select v-model="query.projectId" clearable filterable>
                            <el-option
                                v-for="p in filterProjects"
                                :key="p.id"
                                :label="p.name"
                                :value="p.id"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="团队">
                        <el-select v-model="query.teamId" clearable filterable>
                            <el-option
                                v-for="t in filterTeams"
                                :key="t.id"
                                :label="t.name"
                                :value="t.id"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="区域" class="filter-form__region">
                        <RegionSelect
                            v-model="query.regionCode"
                            @change="query.regionUnmapped = undefined"
                        />
                    </el-form-item>
                    <el-form-item label="区域核对">
                        <el-select
                            v-model="query.regionUnmapped"
                            clearable
                            placeholder="全部"
                            @change="query.regionCode = undefined"
                        >
                            <el-option label="历史区域待核对" value="1" />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="业务日期">
                        <el-date-picker
                            v-model="query.asOfDate"
                            value-format="YYYY-MM-DD"
                            :clearable="false"
                        />
                    </el-form-item>
                    <el-form-item label="预警">
                        <el-select v-model="query.warningLevel" clearable>
                            <el-option
                                v-for="(label, value) in warningLabels"
                                :key="value"
                                :label="label"
                                :value="value"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item class="filter-form__actions">
                        <el-button type="primary" native-type="submit">查询</el-button>
                        <el-button @click="reset(analysis)">重置</el-button>
                    </el-form-item>
                </FilterPanel>
                <ResponsiveTable
                    :ref="setTableRef"
                    v-loading="loading"
                    :data="rows"
                    :default-sort="defaultSort"
                    @sort-change="onSortChange"
                >
                    <!-- @vue-generic {Progress} -->
                    <el-table-column
                        prop="projectName"
                        sortable="custom"
                        label="项目"
                        min-width="140"
                        show-overflow-tooltip
                    />
                    <!-- @vue-generic {Progress} -->
                    <el-table-column
                        prop="indicatorName"
                        sortable="custom"
                        label="指标"
                        min-width="145"
                    >
                        <template #default="{ row }">
                            <el-button
                                link
                                type="primary"
                                class="indicator-name"
                                @click="showDetails(row)"
                            >
                                {{ row.indicatorName }}（{{ row.unit }}）
                            </el-button>
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {Progress} -->
                    <el-table-column
                        prop="teamName"
                        sortable="custom"
                        label="统计范围"
                        min-width="120"
                    />
                    <!-- @vue-generic {Progress} -->

                    <!-- @vue-generic {Progress} -->
                    <el-table-column
                        prop="targetValue"
                        align="right"
                        sortable="custom"
                        label="目标"
                        width="100"
                    />
                    <!-- @vue-generic {Progress} -->
                    <el-table-column
                        prop="monthlyValue"
                        align="right"
                        sortable="custom"
                        label="当月新增"
                        width="110"
                    />
                    <!-- @vue-generic {Progress} -->
                    <el-table-column
                        prop="cumulative"
                        align="right"
                        sortable="custom"
                        label="累计完成"
                        width="110"
                    />

                    <!-- @vue-generic {Progress} -->
                    <el-table-column
                        prop="completionRate"
                        align="right"
                        sortable="custom"
                        label="完成率"
                        width="100"
                    >
                        <template #default="{ row }">
                            {{
                                row.completionRate == null
                                    ? '本人局部'
                                    : `${row.completionRate.toFixed(2)}%`
                            }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {Progress} -->

                    <!-- @vue-generic {Progress} -->
                    <el-table-column
                        prop="warningLevel"
                        sortable="custom"
                        label="预警"
                        width="155"
                        fixed="right"
                    >
                        <template #default="{ row }">
                            <div class="warning-status">
                                <el-tag
                                    v-if="row.warningLevel"
                                    :type="statusTag(warningLabels[row.warningLevel])"
                                    :class="{
                                        'warning-tag--yellow': row.warningLevel === 'yellow',
                                    }"
                                >
                                    {{ warningLabels[row.warningLevel] }}
                                </el-tag>
                                <span v-else>本人局部数据</span>
                                <span v-if="row.overdue">已逾期</span>
                                <span v-if="row.notStarted">未开始</span>
                            </div>
                        </template>
                    </el-table-column>
                </ResponsiveTable>
                <ResponsivePagination
                    v-model:current-page="query.page"
                    class="table-pagination"
                    :total="total"
                    v-model:page-size="query.pageSize"
                    :page-sizes="[10, 20, 50, 100]"
                    layout="total, sizes, prev, pager, next"
                    @size-change="search(analysis)"
                    @current-change="load(analysis)"
                />
            </template>
            <el-dialog
                v-model="detailsOpen"
                title="指标统计详情"
                width="min(540px, calc(100vw - 24px))"
            >
                <el-descriptions v-if="selected" :column="1" border>
                    <el-descriptions-item label="项目">
                        {{ selected.projectName }}
                    </el-descriptions-item>
                    <el-descriptions-item label="指标">
                        {{ selected.indicatorName }}（{{ selected.unit }}）
                    </el-descriptions-item>
                    <el-descriptions-item label="统计范围">
                        {{ selected.teamName }}
                    </el-descriptions-item>
                    <el-descriptions-item label="到期日">
                        {{ selected.endDate }}
                    </el-descriptions-item>
                    <el-descriptions-item label="统计口径">
                        {{ selected.definition }}
                    </el-descriptions-item>
                    <el-descriptions-item label="计算说明">
                        {{ selected.calculationNote }}
                    </el-descriptions-item>
                </el-descriptions>
            </el-dialog>
        </el-card>
    </section>
</template>
<style scoped>
.indicator-name {
    white-space: normal;
    text-align: left;
    overflow-wrap: anywhere;
}

/* 预警标签与补充状态同行居中，保留明确间距并避免文字折行。 */
.warning-status {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
}

/* 复用 ElTag 预设尺寸与外观，只覆盖黄色预警的三项颜色变量。 */
.warning-tag--yellow {
    --el-tag-text-color: var(--swms-warning-yellow-text);
    --el-tag-bg-color: var(--swms-warning-yellow-bg);
    --el-tag-border-color: var(--swms-warning-yellow-border);
}
</style>
