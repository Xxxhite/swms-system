<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import {
    headquartersApprovalApi,
    type InitiationHistory,
} from '@/api/modules/headquarters/approval'
import type { HeadquartersRow } from '@/api/modules/headquarters/projects'
import { formatDateTime } from '@/utils/dateTime'

const emit = defineEmits<{ submitted: [] }>()
const submission = ref<{ id: number; name: string; version: number }>()
const submitOpen = ref(false)
const approvalCandidates = ref<{ id: number; name: string }[]>([])
const approverId = ref<number>()
const approving = ref(false)
const historyOpen = ref(false)
const historyRows = ref<InitiationHistory[]>([])
const historyLabels = { IN_REVIEW: '待立项审批', APPROVED: '已通过', REJECTED: '已退回' }

async function openSubmission(row: HeadquartersRow) {
    if (approving.value) return
    approving.value = true
    try {
        const candidates = await headquartersApprovalApi.candidates(row.id)
        submission.value = { id: row.id, name: row.name, version: candidates.version }
        approvalCandidates.value = candidates.list
        approverId.value = undefined
        submitOpen.value = true
    } catch {
        /* 请求层提示 */
    } finally {
        approving.value = false
    }
}
async function submitInitiation() {
    if (!submission.value || approving.value) return
    if (!approverId.value) return ElMessage.warning('请选择符合资格的立项审批人')
    approving.value = true
    try {
        await headquartersApprovalApi.submit(
            submission.value.id,
            approverId.value,
            submission.value.version,
        )
        submitOpen.value = false
        ElMessage.success('已提交立项审批')
        emit('submitted')
    } catch {
        /* 请求层提示 */
    } finally {
        approving.value = false
    }
}
async function openHistory(id: number) {
    try {
        historyRows.value = await headquartersApprovalApi.history(id)
        historyOpen.value = true
    } catch {
        /* 请求层提示 */
    }
}

defineExpose({ openSubmission, openHistory, approving })
</script>
<template>
    <el-dialog
        v-model="submitOpen"
        title="提交立项"
        width="min(480px, calc(100vw - 32px))"
        :close-on-click-modal="!approving"
    >
        <el-form label-position="top" @submit.prevent>
            <el-form-item label="项目">{{ submission?.name }}</el-form-item>
            <el-form-item label="指定审批人" required>
                <el-select
                    v-model="approverId"
                    filterable
                    :disabled="approving"
                    placeholder="请选择独立审批人"
                >
                    <el-option
                        v-for="item in approvalCandidates"
                        :key="item.id"
                        :value="item.id"
                        :label="item.name"
                    />
                </el-select>
            </el-form-item>
            <el-alert
                v-if="!approvalCandidates.length"
                title="当前没有独立授权审批人，请补充所需职责和组织范围。"
                type="warning"
                :closable="false"
                class="draft-error"
            />
            <div class="draft-actions">
                <el-button :disabled="approving" @click="submitOpen = false">取消</el-button>
                <el-button
                    type="primary"
                    @click="submitInitiation"
                    :loading="approving"
                    :disabled="!approverId"
                >
                    提交审批
                </el-button>
            </div>
        </el-form>
    </el-dialog>
    <el-dialog v-model="historyOpen" title="立项审批记录" width="min(700px, calc(100vw - 32px))">
        <el-empty v-if="!historyRows.length" description="暂无立项审批记录" />
        <el-timeline v-else>
            <el-timeline-item
                v-for="item in historyRows"
                :key="item.round"
                :timestamp="formatDateTime(item.submittedAt)"
            >
                <strong>第 {{ item.round }} 轮 · {{ historyLabels[item.status] }}</strong>
                <div>申请人：{{ item.applicantName }}；审批人：{{ item.approverName }}</div>
                <div v-if="item.decidedAt">审批时间：{{ formatDateTime(item.decidedAt) }}</div>
                <div v-if="item.comment">意见：{{ item.comment }}</div>
                <div v-if="item.snapshot.purpose">申请目标：{{ item.snapshot.purpose }}</div>
            </el-timeline-item>
        </el-timeline>
    </el-dialog>
</template>
<style scoped>
.draft-error {
    margin-bottom: 12px;
}
.draft-actions {
    display: flex;
    justify-content: flex-end;
}
</style>
