<script setup lang="ts">
import { statusTag } from '@/utils/statusTag'
import PageHeader from '@/components/PageHeader.vue'
import { useUserStore } from '@/stores/user'
import OutcomeReview from '@/views/service/tasks/components/OutcomeReview.vue'
import { outcomeApi } from '@/api/modules/service/outcome'
import type { OutcomePreview } from '@/api/modules/service/outcome-types'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import ResponsivePagination from '@/components/ResponsivePagination.vue'
import FilterPanel from '@/components/FilterPanel.vue'
import { useViewport } from '@/composables/useViewport'
import { useTableSort } from '@/utils/tableSort'
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useApprovalList } from './useApprovalList'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import { useMock } from '@/api/config'
import { approvalApi } from '@/api/modules/service/approvals'
import {
    businessStatus,
    type ApprovalTask,
    type ApprovalInstance,
} from '@/api/modules/service/contract-package-types'
import { formatDateTime } from '@/utils/dateTime'
const route = useRoute(),
    store = useUserStore()
const taskList = useApprovalList(approvalApi.tasks)
const { rows, total, loading, query } = taskList
const busy = ref(false),
    dialog = ref(false),
    selected = ref<ApprovalTask>(),
    detail = ref<ApprovalInstance>(),
    comment = ref('')
const outcomeReview = ref<InstanceType<typeof OutcomeReview>>(),
    preview = ref<OutcomePreview>()
async function previewOutcome() {
    if (!selected.value || !outcomeReview.value) return
    if (!outcomeReview.value.complete()) {
        ElMessage.warning('请完成所有来源的核验决定和依据')
        return
    }
    try {
        preview.value = await outcomeApi.preview(selected.value.id, {
            version: selected.value.version,
            decisions: outcomeReview.value.decisions(),
            comment: comment.value,
        })
    } catch {
        /* 请求层提示 */
    }
}
const { setTableRef, defaultSort, onSortChange, resetSort } = useTableSort(
    query,
    'createdAt',
    'descending',
    load,
)
/** mock 模式保留提示，真实模式读取本人的审批任务。 */
async function load() {
    if (!useMock) return taskList.load()
}
// 同页相邻、同次登记的指标共用一个任务标题，各自保留审批动作。
function taskSpan({ rowIndex, columnIndex }: { rowIndex: number; columnIndex: number }) {
    if (columnIndex !== 0) return
    const key = rows.value[rowIndex]?.instance?.businessSnapshot.outcomeSnapshotId
    if (!key) return
    const same = (index: number) =>
        rows.value[index]?.instance?.businessSnapshot.outcomeSnapshotId === key
    if (same(rowIndex - 1)) return [0, 0]
    let count = 1
    while (same(rowIndex + count)) count++
    return [count, 1]
}
function search() {
    query.page = 1
    void load()
}
function reset() {
    resetSort()
    query.status = ''
    search()
}
/** 打开审批时重新读取不可变业务快照及当次意见历史。 */
async function open(row: ApprovalTask) {
    try {
        preview.value = undefined
        detail.value = await approvalApi.detail(row.instanceId)
        const latest = detail.value.tasks?.find((task) => task.id === row.id)
        selected.value = latest
            ? { ...row, ...latest, canDecide: row.canDecide && latest.status === 'PENDING' }
            : { ...row, canDecide: false }
        comment.value = ''
        dialog.value = true
    } catch {
        /* 请求层提示 */
    }
}
/** 决策提交当前任务版本，前后端均防止重复操作，退回必须有意见。 */
async function decide(approved: boolean) {
    if (busy.value || !selected.value) return
    if (!approved && !comment.value.trim()) {
        ElMessage.warning('请填写退回意见')
        return
    }
    const task = selected.value
    if (approved && detail.value?.outcome && !preview.value) {
        ElMessage.warning('请先完成来源核验并预览核定量')
        return
    }
    if (approved && preview.value?.difference && !comment.value.trim()) {
        ElMessage.warning('请填写核定数量差异说明')
        return
    }
    busy.value = true
    try {
        await approvalApi.decide(
            task,
            approved,
            comment.value,
            approved && detail.value?.outcome && preview.value
                ? {
                      decisions: outcomeReview.value?.decisions() ?? [],
                      previewToken: preview.value.previewToken,
                  }
                : undefined,
        )
        taskList.applyDecision(task.id, approved)
        dialog.value = false
        ElMessage.success('审批已处理')
        const result = await load()
        if (result === 'failed') ElMessage.warning('审批已生效，列表刷新失败，请稍后刷新')
    } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 409) {
            selected.value = undefined
            preview.value = undefined
            dialog.value = false
            // 即使网络刷新失败，也不继续显示这一份已冲突的旧操作。
            rows.value = rows.value.map((row) =>
                row.id === task.id ? { ...row, canDecide: false } : row,
            )
            await load()
        }
    } finally {
        busy.value = false
    }
}
async function locateApproval() {
    const id = Number(route.query.instanceId)
    if (useMock || !Number.isSafeInteger(id) || id <= 0) return
    try {
        const instance = await approvalApi.detail(id)
        detail.value = instance
        const task = instance.tasks?.find(
            (t) => t.approverId === store.profile?.id && t.status === 'PENDING',
        )
        selected.value = task
            ? { ...task, canDecide: instance.applicantId !== store.profile?.id }
            : undefined
        comment.value = ''
        preview.value = undefined
        dialog.value = true
    } catch {
        /* 请求层提示 */
    }
}
watch(() => route.query.instanceId, locateApproval)
onMounted(async () => {
    await load()
    await locateApproval()
})
const { isMobile } = useViewport()
</script>
<template>
    <section>
        <PageHeader title="服务档案审批" />
        <el-card>
            <el-alert
                v-if="useMock"
                title="审批任务请使用真实接口模式。"
                type="info"
                :closable="false"
            />
            <template v-else>
                <FilterPanel class="filter-form" @submit.prevent="search">
                    <el-form-item label="任务状态">
                        <el-select v-model="query.status" clearable>
                            <el-option
                                v-for="status in ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']"
                                :key="status"
                                :value="status"
                                :label="businessStatus[status]"
                            />
                        </el-select>
                    </el-form-item>
                    <el-form-item class="filter-form__actions">
                        <el-button type="primary" native-type="submit">查询</el-button>
                        <el-button @click="reset">重置</el-button>
                    </el-form-item>
                </FilterPanel>
                <div class="approval-list-status" role="status">
                    {{ loading ? '正在更新审批列表…' : '' }}
                </div>
                <ResponsiveTable
                    :ref="setTableRef"
                    :aria-busy="loading"
                    :data="rows"
                    :span-method="taskSpan"
                    :default-sort="defaultSort"
                    @sort-change="onSortChange"
                >
                    <!-- @vue-generic {ApprovalTask} -->
                    <el-table-column
                        prop="projectName"
                        sortable="custom"
                        label="项目与任务"
                        min-width="180"
                    >
                        <template #default="{ row }">
                            <strong v-if="row.taskTitle">{{ row.taskTitle }}</strong>
                            <div>{{ row.instance?.businessSnapshot.projectName }}</div>
                            <div v-if="row.applicantName">申请人 {{ row.applicantName }}</div>
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {ApprovalTask} -->
                    <el-table-column
                        prop="indicatorName"
                        sortable="custom"
                        label="指标"
                        min-width="140"
                    >
                        <template #default="{ row }">
                            {{ row.instance?.businessSnapshot.indicatorName }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {ApprovalTask} -->
                    <el-table-column prop="month" sortable="custom" label="服务日期" width="130">
                        <template #default="{ row }">
                            {{
                                row.instance?.businessSnapshot.serviceDate ||
                                row.instance?.businessSnapshot.month
                            }}
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {ApprovalTask} -->
                    <el-table-column label="申请内容" min-width="175">
                        <template #default="{ row }">
                            {{ businessStatus[String(row.instance?.businessSnapshot.operation)] }}
                            {{ row.instance?.businessSnapshot.beforeValue }} →
                            <span class="quantity">
                                {{ row.instance?.businessSnapshot.proposedValue }} {{ row.unit }}
                            </span>
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {ApprovalTask} -->
                    <el-table-column label="状态" width="85">
                        <template #default="{ row }">
                            <el-tag :type="statusTag(businessStatus[row.status])">
                                {{ businessStatus[row.status] }}
                            </el-tag>
                        </template>
                    </el-table-column>
                    <!-- @vue-generic {ApprovalTask} -->
                    <el-table-column
                        prop="createdAt"
                        label="任务创建时间"
                        min-width="180"
                        sortable="custom"
                    >
                        <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
                    </el-table-column>
                    <!-- @vue-generic {ApprovalTask} -->
                    <el-table-column label="操作" width="120" fixed="right">
                        <template #default="{ row }">
                            <el-button link type="primary" :disabled="loading" @click="open(row)">
                                {{
                                    row.status === 'PENDING' && row.canDecide !== false
                                        ? '查看并处理'
                                        : '查看记录'
                                }}
                            </el-button>
                        </template>
                    </el-table-column>
                </ResponsiveTable>
                <ResponsivePagination
                    v-model:current-page="query.page"
                    :total="total"
                    v-model:page-size="query.pageSize"
                    :page-sizes="[10, 20, 50, 100]"
                    class="table-pagination"
                    layout="total, sizes, prev, pager, next"
                    @size-change="search"
                    @current-change="load"
                />
            </template>
            <el-dialog
                v-model="dialog"
                title="服务档案审批详情"
                width="min(760px, calc(100vw - 24px))"
            >
                <template v-if="detail">
                    <el-descriptions :column="isMobile ? 1 : 2" border>
                        <el-descriptions-item label="项目">
                            {{ detail.businessSnapshot.projectName }}
                        </el-descriptions-item>
                        <el-descriptions-item label="指标">
                            <strong>
                                {{ detail.businessSnapshot.indicatorName }} {{ selected?.unit }}
                            </strong>
                        </el-descriptions-item>
                        <el-descriptions-item label="团队">
                            {{ detail.businessSnapshot.teamName }}
                        </el-descriptions-item>
                        <el-descriptions-item label="服务日期">
                            {{
                                detail.businessSnapshot.serviceDate || detail.businessSnapshot.month
                            }}
                        </el-descriptions-item>
                        <el-descriptions-item label="操作">
                            {{ businessStatus[String(detail.businessSnapshot.operation)] }}
                        </el-descriptions-item>
                        <el-descriptions-item label="原值／拟值">
                            {{ detail.businessSnapshot.beforeValue }}／{{
                                detail.businessSnapshot.proposedValue
                            }}
                        </el-descriptions-item>
                        <el-descriptions-item
                            v-if="detail.businessSnapshot.reason"
                            label="原因"
                            :span="isMobile ? 1 : 2"
                        >
                            {{ detail.businessSnapshot.reason }}
                        </el-descriptions-item>
                    </el-descriptions>
                    <el-timeline class="history">
                        <el-timeline-item
                            v-for="r in detail.records"
                            :key="r.id"
                            :timestamp="formatDateTime(r.createdAt)"
                        >
                            {{ r.actorName }} · {{ businessStatus[r.action] }}：{{
                                r.comment ?? '无补充意见'
                            }}
                        </el-timeline-item>
                    </el-timeline>
                    <OutcomeReview
                        v-if="detail.outcome"
                        ref="outcomeReview"
                        :source="detail.outcome.source"
                        :decisions="detail.outcome.review?.decisions"
                        :editable="selected?.status === 'PENDING' && selected.canDecide !== false"
                        @changed="preview = undefined"
                    />
                    <el-alert
                        v-if="preview"
                        :title="`申报量${preview.declaredValue}，核定量${preview.value}${preview.difference ? '；存在差异，请填写审批意见' : ''}`"
                        :closable="false"
                        :type="preview.difference ? 'warning' : 'success'"
                    />
                    <el-form
                        v-if="selected?.status === 'PENDING' && selected.canDecide !== false"
                        label-width="80px"
                    >
                        <el-form-item label="审批意见">
                            <el-input
                                v-model="comment"
                                type="textarea"
                                maxlength="1000"
                                placeholder="退回须填写意见"
                            />
                        </el-form-item>
                    </el-form>
                </template>
                <template #footer>
                    <el-button @click="dialog = false">关闭</el-button>
                    <template v-if="selected?.status === 'PENDING' && selected.canDecide !== false">
                        <el-button
                            v-if="detail?.outcome"
                            :type="preview ? 'default' : 'primary'"
                            :loading="busy"
                            @click="previewOutcome"
                        >
                            预览核定量
                        </el-button>
                        <el-button type="danger" :loading="busy" @click="decide(false)">
                            退回
                        </el-button>
                        <el-button
                            type="primary"
                            :disabled="!!detail?.outcome && !preview"
                            :loading="busy"
                            @click="decide(true)"
                        >
                            通过
                        </el-button>
                    </template>
                </template>
            </el-dialog>
        </el-card>
    </section>
</template>
<style scoped>
.approval-list-status {
    min-height: 1.5em;
    color: var(--el-text-color-secondary);
}
.quantity {
    white-space: nowrap;
}
.history {
    margin-top: 24px;
}
</style>
