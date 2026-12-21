<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useMock } from '@/api/config'
import {
    headquartersApi,
    type HeadquartersQuery,
    type HeadquartersRow,
} from '@/api/modules/headquarters'
import { useUserStore } from '@/stores/user'
import PageHeader from '@/components/PageHeader.vue'
import FilterPanel from '@/components/FilterPanel.vue'
import RegionSelect from '@/components/RegionSelect.vue'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import ResponsivePagination from '@/components/ResponsivePagination.vue'

defineOptions({ name: 'HeadquartersProjects' })

const categories = { HEADQUARTERS: '总部', FUND: '基金' }
const statuses: Record<string, string> = {
    DRAFT: '草稿',
    PENDING: '待立项审批',
    PREPARING: '筹备中',
    RETURNED: '已退回',
    UNFILLED: '待补录',
}
const initialFilters = () => ({
    keyword: '',
    category: undefined,
    owner: '',
    regionCode: undefined,
    status: undefined,
    dateFrom: undefined,
    dateTo: undefined,
})
const query = reactive<HeadquartersQuery>({ page: 1, pageSize: 20, ...initialFilters() })
let activeFilters = { ...query }
const rows = ref<HeadquartersRow[]>([])
const total = ref(0)
const loading = ref(false)
const dateError = ref('')
const store = useUserStore()
const canView = computed(() => store.hasPermission('headquarters:project:view'))
let generation = 0

async function load() {
    if (useMock || !canView.value) return
    const request = ++generation
    loading.value = true
    try {
        const result = await headquartersApi.list({
            ...activeFilters,
            page: query.page,
            pageSize: query.pageSize,
        })
        if (request === generation) {
            rows.value = result.list
            total.value = result.total
        }
    } catch {
        if (request === generation) {
            rows.value = []
            total.value = 0
        }
    } finally {
        if (request === generation) loading.value = false
    }
}
function search() {
    dateError.value =
        query.dateFrom && query.dateTo && query.dateFrom > query.dateTo
            ? '开始日期不能晚于结束日期'
            : ''
    if (dateError.value) return
    query.page = 1
    activeFilters = { ...query }
    void load()
}
function reset() {
    Object.assign(query, initialFilters())
    search()
}
function changeSize() {
    query.page = 1
    void load()
}

onMounted(load)
</script>

<template>
    <section>
        <PageHeader title="总部项目管理" />
        <el-card>
            <el-alert
                v-if="useMock"
                title="总部项目台账请切换真实接口模式使用。"
                type="info"
                :closable="false"
            />
            <el-alert
                v-else-if="!canView"
                title="当前账号没有总部项目台账权限。"
                type="warning"
                :closable="false"
            />
            <template v-else>
                <FilterPanel regional @submit.prevent="search">
                    <el-form-item label="项目名称／编码">
                        <el-input v-model="query.keyword" maxlength="150" clearable />
                    </el-form-item>
                    <el-form-item label="分类">
                        <el-select v-model="query.category" clearable placeholder="全部">
                            <el-option
                                v-for="(label, value) in categories"
                                :key="value"
                                :label="label"
                                :value="value"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="负责人／经理">
                        <el-input v-model="query.owner" maxlength="50" clearable />
                    </el-form-item>
                    <el-form-item label="区域" class="filter-form__region">
                        <RegionSelect v-model="query.regionCode" />
                    </el-form-item>
                    <el-form-item label="状态">
                        <el-select v-model="query.status" clearable placeholder="全部">
                            <el-option
                                v-for="(label, value) in statuses"
                                :key="value"
                                :label="label"
                                :value="value"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="项目区间起">
                        <el-date-picker v-model="query.dateFrom" value-format="YYYY-MM-DD" />
                    </el-form-item>
                    <el-form-item label="项目区间止" :error="dateError">
                        <el-date-picker v-model="query.dateTo" value-format="YYYY-MM-DD" />
                    </el-form-item>
                    <el-form-item class="filter-form__actions">
                        <el-button type="primary" native-type="submit">查询</el-button>
                        <el-button @click="reset">重置</el-button>
                    </el-form-item>
                </FilterPanel>
                <ResponsiveTable v-loading="loading" :data="rows" row-key="id">
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column
                        prop="code"
                        label="编码"
                        min-width="135"
                        show-overflow-tooltip
                    />
                    <el-table-column
                        prop="name"
                        label="项目名称"
                        min-width="185"
                        show-overflow-tooltip
                    />
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="分类" width="90">
                        <template #default="{ row }">{{ categories[row.category] }}</template>
                    </el-table-column>
                    <el-table-column prop="orgName" label="负责组织" min-width="115" />
                    <el-table-column prop="directorName" label="原负责人" min-width="95" />
                    <el-table-column prop="managerName" label="项目经理" min-width="95" />
                    <el-table-column prop="districtName" label="区域" min-width="95" />
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="项目周期" min-width="190">
                        <template #default="{ row }">
                            {{
                                row.startDate || row.endDate
                                    ? [row.startDate ?? '—', row.endDate ?? '—'].join(' 至 ')
                                    : '待补录'
                            }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {HeadquartersRow} -->
                    <el-table-column label="状态" min-width="95">
                        <template #default="{ row }">
                            {{
                                row.status === null
                                    ? '待补录'
                                    : (statuses[row.status] ?? row.status)
                            }}
                        </template>
                    </el-table-column>
                </ResponsiveTable>
                <ResponsivePagination
                    v-model:current-page="query.page"
                    v-model:page-size="query.pageSize"
                    class="table-pagination"
                    :total="total"
                    :page-sizes="[10, 20, 50, 100]"
                    layout="total, sizes, prev, pager, next"
                    @size-change="changeSize"
                    @current-change="load"
                />
            </template>
        </el-card>
    </section>
</template>
