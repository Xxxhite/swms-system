<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import {
    businessStatus,
    type Indicator,
    type Project,
} from '@/api/modules/service/contract-package-types'
import { calculationLabels } from '@/api/modules/service/outcome-types'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import ResponsivePagination from '@/components/ResponsivePagination.vue'
import { useViewport } from '@/composables/useViewport'
import { formatDateTime } from '@/utils/dateTime'
import { sortTableRows, useTableSort, type SortQuery } from '@/utils/tableSort'

const props = defineProps<{
    project: Project
    categories: string[]
    canManage: boolean
    canAllocate: boolean
    busy: boolean
}>()
const emit = defineEmits<{
    create: [category: string]
    edit: [row: Indicator]
    allocate: [row: Indicator]
    activate: [row: Indicator]
    rules: [row: Indicator]
    remove: [row: Indicator]
}>()
const { isMobile } = useViewport()
const full = computed(() => props.project.statisticsScope === 'PROJECT')
const view = ref('list')
const category = ref('')
const filters = reactive({ keyword: '', status: '' })
const query = ref({ ...filters })
const page = ref(1)
const pageSize = ref(20)
const sort = reactive<SortQuery>({})
const { setTableRef, defaultSort, onSortChange, resetSort } = useTableSort(
    sort,
    'createdAt',
    'descending',
    () => {
        page.value = 1
    },
)
const groups = computed(() => {
    const counts = new Map<string, number>()
    for (const row of props.project.indicators) {
        const key = row.category || '未分类'
        counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return [
        { key: '', name: '全部指标', count: props.project.indicators.length },
        ...[...props.categories, '未分类'].map((name) => ({
            key: name,
            name: name === '全部指标' ? '全部指标（已有分类）' : name,
            count: counts.get(name) ?? 0,
        })),
    ]
})
watch(groups, (items) => {
    if (!items.some((item) => item.key === category.value)) category.value = ''
})
const rows = computed(() => {
    const keyword = query.value.keyword.trim().toLowerCase()
    const matching = props.project.indicators.filter(
        (row) =>
            (!category.value || (row.category || '未分类') === category.value) &&
            (!query.value.status || row.status === query.value.status) &&
            row.name.toLowerCase().includes(keyword),
    )
    return sortTableRows(matching, sort, undefined, ['targetValue'])
})
const visibleRows = computed(() =>
    rows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value),
)
watch(category, () => {
    page.value = 1
})
watch(rows, (items) => {
    page.value = Math.min(page.value, Math.ceil(items.length / pageSize.value) || 1)
})
function search() {
    query.value = { ...filters }
    page.value = 1
}
function reset() {
    category.value = ''
    filters.keyword = ''
    filters.status = ''
    resetSort()
    search()
}
const detailId = ref<number>()
const detail = computed(() => props.project.indicators.find((item) => item.id === detailId.value))
const drawer = computed({
    get: () => !!detail.value,
    set: (open: boolean) => {
        if (!open) detailId.value = undefined
    },
})
function amount(value: string | undefined, unit: string) {
    if (value == null) return '—'
    return `${value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')} ${unit}`
}
function teamTarget(row: Indicator, teamId: number) {
    return amount(row.allocations.find((item) => item.teamId === teamId)?.targetValue, row.unit)
}
function hundredths(value: string) {
    const [whole, fraction = ''] = value.split('.')
    return BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0'))
}
function allocated(row: Indicator) {
    return row.allocations.reduce((sum, item) => sum + hundredths(item.targetValue), 0n)
}
function share(row: Indicator, teamId: number) {
    const value = row.allocations.find((item) => item.teamId === teamId)?.targetValue
    const total = hundredths(row.targetValue ?? '0')
    if (!value || !total) return '—'
    const percent = (hundredths(value) * 10000n + total / 2n) / total
    return `${Number(percent) / 100}%`
}
function ready(row: Indicator) {
    if (!row.targetValue || props.project.status !== 'ACTIVE' || !row.allocations.length)
        return false
    return allocated(row) === hundredths(row.targetValue)
}
async function remove(row: Indicator) {
    try {
        await ElMessageBox.confirm(`确认删除草稿指标“${row.name}”？`, '删除指标', {
            type: 'warning',
            confirmButtonText: '删除',
        })
    } catch {
        return
    }
    emit('remove', row)
}
</script>

<template>
    <section class="indicators">
        <aside v-if="!isMobile" aria-label="指标分类">
            <h3>指标分类</h3>
            <button
                v-for="item in groups"
                :key="item.key"
                type="button"
                :aria-pressed="category === item.key"
                @click="category = item.key"
            >
                <span>{{ item.name }}</span>
                <span>{{ item.count }}</span>
            </button>
        </aside>
        <div class="indicator-main">
            <div class="toolbar">
                <el-radio-group v-model="view" aria-label="指标视图">
                    <el-radio-button value="list">指标列表</el-radio-button>
                    <el-radio-button value="teams">团队分配</el-radio-button>
                </el-radio-group>
                <el-button
                    v-if="canManage"
                    type="primary"
                    :disabled="busy"
                    @click="
                        emit('create', ['未分类', '全部指标'].includes(category) ? '' : category)
                    "
                >
                    新增指标
                </el-button>
            </div>
            <el-form inline class="filter-form" @submit.prevent="search">
                <el-form-item v-if="isMobile" label="指标分类">
                    <el-select
                        v-model="category"
                        :empty-values="[null, undefined]"
                        placeholder="全部指标"
                    >
                        <el-option
                            v-for="item in groups"
                            :key="item.key"
                            :label="`${item.name}（${item.count}）`"
                            :value="item.key"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item label="指标名称">
                    <el-input v-model="filters.keyword" clearable placeholder="搜索指标名称" />
                </el-form-item>
                <el-form-item label="状态">
                    <el-select v-model="filters.status" clearable placeholder="全部状态">
                        <el-option label="草稿" value="DRAFT" />
                        <el-option label="已启用" value="ACTIVE" />
                    </el-select>
                </el-form-item>
                <el-form-item>
                    <el-button native-type="submit" type="primary">查询</el-button>
                    <el-button @click="reset">重置</el-button>
                </el-form-item>
            </el-form>
            <ResponsiveTable
                :ref="setTableRef"
                :data="visibleRows"
                :default-sort="defaultSort"
                @sort-change="onSortChange"
                empty-text="暂无符合条件的指标"
            >
                <el-table-column
                    prop="name"
                    label="指标名称"
                    sortable="custom"
                    min-width="180"
                    :fixed="view === 'teams'"
                >
                    <template #default="{ row }">
                        <el-link type="primary" @click="detailId = row.id">{{ row.name }}</el-link>
                        <div v-if="!category" class="category">{{ row.category || '未分类' }}</div>
                    </template>
                </el-table-column>
                <el-table-column
                    v-if="full"
                    prop="targetValue"
                    sortable="custom"
                    label="合同目标"
                    min-width="135"
                    align="right"
                >
                    <template #default="{ row }">{{ amount(row.targetValue, row.unit) }}</template>
                </el-table-column>
                <template v-if="view === 'teams'">
                    <!-- @vue-generic {Indicator} -->
                    <el-table-column
                        v-for="team in project.teams"
                        :key="team.teamId"
                        :label="team.teamName"
                        min-width="145"
                        align="right"
                    >
                        <template #default="{ row }">{{ teamTarget(row, team.teamId) }}</template>
                    </el-table-column>
                </template>
                <template v-else>
                    <el-table-column v-if="full" label="承担团队" width="106" align="center">
                        <template #default="{ row }">
                            {{
                                row.allocations.length
                                    ? row.allocations.length + ' 个团队'
                                    : '未分配'
                            }}
                        </template>
                    </el-table-column>
                    <el-table-column v-else label="本团队目标" min-width="130" align="right">
                        <template #default="{ row }">
                            {{ amount(row.allocations[0]?.targetValue, row.unit) }}
                        </template>
                    </el-table-column>
                    <el-table-column label="状态" width="90" align="center">
                        <template #default="{ row }">
                            <el-tag
                                :type="row.status === 'ACTIVE' ? 'success' : 'info'"
                                effect="plain"
                            >
                                {{ businessStatus[row.status] }}
                            </el-tag>
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {Indicator} -->
                    <el-table-column
                        v-if="canManage || canAllocate"
                        label="操作"
                        width="164"
                        fixed="right"
                    >
                        <template #default="{ row }">
                            <div class="actions">
                                <el-button
                                    v-if="canManage && row.status === 'DRAFT' && ready(row)"
                                    link
                                    type="primary"
                                    :disabled="busy"
                                    @click="emit('activate', row)"
                                >
                                    启用
                                </el-button>
                                <el-button
                                    v-else-if="canAllocate"
                                    link
                                    type="primary"
                                    :disabled="busy"
                                    @click="emit('allocate', row)"
                                >
                                    {{ row.allocations.length ? '调整目标' : '分配目标' }}
                                </el-button>
                                <el-dropdown v-if="canManage" trigger="click" :disabled="busy">
                                    <el-button link type="primary">更多 ▾</el-button>
                                    <template #dropdown>
                                        <el-dropdown-menu>
                                            <el-dropdown-item @click="emit('edit', row)">
                                                编辑指标
                                            </el-dropdown-item>
                                            <el-dropdown-item @click="emit('rules', row)">
                                                计算口径
                                            </el-dropdown-item>
                                            <el-dropdown-item
                                                v-if="
                                                    canAllocate &&
                                                    row.status === 'DRAFT' &&
                                                    ready(row)
                                                "
                                                @click="emit('allocate', row)"
                                            >
                                                调整目标
                                            </el-dropdown-item>
                                            <el-dropdown-item
                                                v-if="row.status === 'DRAFT'"
                                                divided
                                                @click="remove(row)"
                                            >
                                                <span class="danger">删除指标</span>
                                            </el-dropdown-item>
                                        </el-dropdown-menu>
                                    </template>
                                </el-dropdown>
                            </div>
                        </template>
                    </el-table-column>
                </template>
            </ResponsiveTable>
            <ResponsivePagination
                v-model:current-page="page"
                v-model:page-size="pageSize"
                :page-sizes="[10, 20, 50, 100]"
                :total="rows.length"
                layout="total, sizes, prev, pager, next"
                class="table-pagination"
                @size-change="page = 1"
            />
        </div>
        <el-drawer v-model="drawer" :title="detail?.name" size="min(510px, 100vw)" destroy-on-close>
            <template v-if="detail">
                <el-descriptions :column="1" border>
                    <el-descriptions-item label="指标分类">
                        {{ detail.category || '未分类' }}
                    </el-descriptions-item>
                    <el-descriptions-item label="状态">
                        {{ businessStatus[detail.status] }}
                    </el-descriptions-item>
                    <el-descriptions-item v-if="full" label="合同目标">
                        {{ amount(detail.targetValue, detail.unit) }}
                    </el-descriptions-item>
                    <el-descriptions-item label="计算方式">
                        {{ calculationLabels[detail.calculationMode] }}
                    </el-descriptions-item>
                    <el-descriptions-item label="创建时间">
                        {{ formatDateTime(detail.createdAt) }}
                    </el-descriptions-item>
                </el-descriptions>
                <h3>统计口径</h3>
                <p class="definition">{{ detail.definition }}</p>
                <h3>团队目标分配</h3>
                <el-table :data="project.teams">
                    <el-table-column prop="teamName" label="服务团队" />
                    <el-table-column label="分配目标" align="right">
                        <template #default="{ row }">{{ teamTarget(detail, row.teamId) }}</template>
                    </el-table-column>
                    <el-table-column v-if="full" label="占合同目标" align="right">
                        <template #default="{ row }">{{ share(detail, row.teamId) }}</template>
                    </el-table-column>
                </el-table>
            </template>
        </el-drawer>
    </section>
</template>
<style scoped>
.indicators {
    display: grid;
    grid-template-columns: minmax(150px, 18%) minmax(0, 1fr);
    gap: 24px;
}
aside {
    border-right: 1px solid var(--el-border-color-light);
    padding-right: 14px;
}
h3 {
    font-size: 16px;
    margin: 22px 0 12px;
}
aside h3 {
    margin: 6px 10px 16px;
}
aside button {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    align-items: center;
    width: 100%;
    padding: 10px;
    border: 0;
    background: transparent;
    color: var(--el-text-color-regular);
    font: inherit;
    cursor: pointer;
    border-radius: var(--el-border-radius-base);
    text-align: left;
    overflow-wrap: anywhere;
}
aside button:hover {
    background: var(--el-fill-color-light);
}
aside button[aria-pressed='true'] {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 600;
}
.indicator-main {
    min-width: 0;
}
.toolbar,
.actions {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
}
.toolbar {
    justify-content: space-between;
    margin-bottom: 16px;
}
.category {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    overflow-wrap: anywhere;
}
.definition {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.7;
}
.danger {
    color: var(--el-color-danger);
}
@media (max-width: 767px) {
    .indicators {
        display: block;
    }
}
</style>
