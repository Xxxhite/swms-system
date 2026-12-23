<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { ref, onMounted } from 'vue'
import {
    headquartersApi,
    type HeadquartersInstallments,
    type HeadquartersReceipt,
} from '@/api/modules/headquarters/projects'
const props = defineProps<{ id: number; state: HeadquartersInstallments }>()
const emit = defineEmits<{ changed: [] }>()
const rows = ref<HeadquartersReceipt[]>([])
const reviewers = ref<{ id: number; name: string }[]>([])
const busy = ref(false)
const reviewersLoading = ref(false)
const reviewersFailed = ref(false)
const form = ref<{
    installmentId: number
    amount: string
    receivedDate: string
    requestKey: string
    originalId?: number
    reviewerId?: number
    reason: string
}>()
const labels = {
    EFFECTIVE: '有效到账',
    PENDING: '更正待批',
    RETURNED: '更正退回',
    SUPERSEDED: '已被更正',
}
async function load() {
    rows.value = await headquartersApi.receipts(props.id)
}
onMounted(() => void load().catch(() => {}))
function create() {
    const installmentId = props.state.rows[0]?.id
    if (!installmentId) return ElMessage.warning('请先维护有效应收分期')
    form.value = { installmentId, amount: '', receivedDate: '', requestKey: newKey(), reason: '' }
}
function newKey() {
    return crypto.randomUUID()
}
async function correct(r: HeadquartersReceipt) {
    form.value = {
        installmentId: r.installmentId,
        amount: r.amount,
        receivedDate: r.receivedDate,
        requestKey: newKey(),
        originalId: r.id,
        reason: '',
    }
    reviewers.value = []
    reviewersLoading.value = true
    reviewersFailed.value = false
    try {
        reviewers.value = await headquartersApi.receiptReviewers(props.id, r.id)
    } catch {
        reviewersFailed.value = true
    } finally {
        reviewersLoading.value = false
    }
}
async function save() {
    const r = form.value
    if (!r || busy.value) return
    if (
        !r.installmentId ||
        !r.receivedDate ||
        !/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(r.amount.trim()) ||
        Number(r.amount) <= 0
    )
        return ElMessage.warning('请填写到账期次、日期与有效正数金额（最多两位小数）')
    if (r.originalId && (!r.reviewerId || !r.reason.trim()))
        return ElMessage.warning('请选择独立审批人并填写更正原因')
    busy.value = true
    try {
        const input = {
            installmentId: r.installmentId,
            amount: r.amount.trim(),
            receivedDate: r.receivedDate,
            requestKey: r.requestKey,
        }
        if (r.originalId) {
            if (!r.reviewerId || !r.reason.trim()) return
            await headquartersApi.correctReceipt(props.id, {
                ...input,
                reviewerId: r.reviewerId,
                reason: r.reason.trim(),
                originalId: r.originalId,
            })
        } else await headquartersApi.recordReceipt(props.id, input)
        form.value = undefined
        ElMessage.closeAll()
        ElMessage.success(r.originalId ? '更正申请已提交' : '到账已登记')
        emit('changed')
        await load()
    } catch {
        /* 保留表单及重试编号 */
    } finally {
        busy.value = false
    }
}
</script>
<template>
    <section>
        <h3>实际到账</h3>
        <el-button v-if="state.canReceive" @click="create">登记到账</el-button>
        <el-form v-if="form" label-position="top" @submit.prevent>
            <el-form-item label="到账期次">
                <el-select v-model="form.installmentId" :disabled="Boolean(form.originalId)">
                    <el-option v-for="r in state.rows" :key="r.id" :value="r.id" :label="r.name" />
                </el-select>
            </el-form-item>
            <el-form-item label="实际到账日期">
                <el-input v-model="form.receivedDate" type="date" />
            </el-form-item>
            <el-form-item label="实际到账金额">
                <el-input v-model="form.amount" inputmode="decimal" maxlength="15" />
            </el-form-item>
            <template v-if="form.originalId">
                <el-form-item label="更正原因">
                    <el-input v-model="form.reason" maxlength="500" />
                </el-form-item>
                <el-form-item label="独立审批人">
                    <el-select
                        v-model="form.reviewerId"
                        :loading="reviewersLoading"
                        placeholder="请选择独立审批人"
                    >
                        <el-option
                            v-for="r in reviewers"
                            :key="r.id"
                            :value="r.id"
                            :label="r.name"
                        />
                    </el-select>
                    <el-alert
                        v-if="!reviewersLoading && !reviewers.length"
                        :title="
                            reviewersFailed
                                ? '无法读取审批候选，请重新打开更正申请'
                                : '暂无符合资格的独立审批人，请先核对人员职责及到账复核权限'
                        "
                        type="warning"
                        :closable="false"
                    />
                </el-form-item>
            </template>
            <el-button
                type="primary"
                :loading="busy"
                :disabled="!!form.originalId && !reviewers.length"
                @click="save"
            >
                {{ form.originalId ? '提交更正' : '保存到账' }}
            </el-button>
            <el-button @click="form = undefined">取消</el-button>
        </el-form>
        <ul v-if="rows.length">
            <li v-for="r in rows" :key="r.id">
                {{ state.rows.find((x) => x.id === r.installmentId)?.name ?? '历史期次' }}
                · #{{ r.id }} · {{ r.receivedDate }} · {{ r.amount }} · {{ r.operator }} ·
                {{ labels[r.status] }}
                <el-button
                    v-if="r.status === 'EFFECTIVE' && state.canReceive"
                    link
                    @click="correct(r)"
                >
                    申请更正
                </el-button>
                <p v-if="r.reason">
                    更正 #{{ r.replacesId }}：{{ r.reason }}
                    <span v-if="r.reviewComment">；审批意见：{{ r.reviewComment }}</span>
                </p>
            </li>
        </ul>
    </section>
</template>
