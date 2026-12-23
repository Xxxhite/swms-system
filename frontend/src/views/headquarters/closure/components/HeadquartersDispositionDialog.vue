<script setup lang="ts">
import { formatDateTime } from '@/utils/dateTime'
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import {
    headquartersApi,
    type HeadquartersDispositionTask,
    type HeadquartersTermination,
} from '@/api/modules/headquarters/projects'
const props = defineProps<{
    inline?: boolean
    id?: number
    reviewing?: 'CLOSURE' | 'TERMINATION'
}>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ changed: [] }>()
const data = ref<HeadquartersTermination>()
const queue = ref<HeadquartersDispositionTask[]>([])
const reviewerId = ref<number>()
const reason = ref('')
const returnId = ref<number>()
const reviewReason = ref('')
const busy = ref(false)
const labels = { PENDING: '待审批', APPROVED: '已批准', RETURNED: '已退回' }
async function load() {
    if (props.reviewing) queue.value = await headquartersApi.dispositionReviews(props.reviewing)
    else if (props.id) data.value = await headquartersApi.termination(props.id)
}
watch(
    [visible, () => props.id, () => props.reviewing],
    ([open]) => {
        if (open) {
            data.value = undefined
            queue.value = []
            reviewerId.value = undefined
            reason.value = ''
            returnId.value = undefined
            reviewReason.value = ''
            void load().catch(() => {
                /* 请求层已提示 */
            })
        }
    },
    { immediate: true },
)
async function submit() {
    if (
        !props.id ||
        !data.value?.canSubmit ||
        !reviewerId.value ||
        !reason.value.trim() ||
        busy.value
    )
        return
    busy.value = true
    try {
        await headquartersApi.submitTermination(props.id, {
            version: data.value.version,
            reviewerId: reviewerId.value,
            reason: reason.value.trim(),
        })
        await load()
        emit('changed')
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
    }
}
function openReturn(id: number) {
    returnId.value = id
    reviewReason.value = ''
}
async function decide(row: HeadquartersDispositionTask, decision: 'APPROVED' | 'RETURNED') {
    if (busy.value || (decision === 'RETURNED' && !reviewReason.value.trim())) return
    busy.value = true
    try {
        await headquartersApi.decideDisposition(row.id, {
            kind: row.kind,
            decision,
            reason: decision === 'RETURNED' ? reviewReason.value.trim() : undefined,
        })
        returnId.value = undefined
        await load()
        emit('changed')
    } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 409) {
            queue.value = queue.value.filter((item) => item.id !== row.id)
            returnId.value = undefined
            reviewReason.value = ''
            await load().catch(() => {})
        }
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        :title="
            reviewing === 'CLOSURE'
                ? '待结项验收'
                : reviewing === 'TERMINATION'
                  ? '待审批终止'
                  : '项目终止与历史'
        "
        width="min(760px, 94vw)"
    >
        <template v-if="reviewing">
            <el-empty v-if="!queue.length" description="暂无指派给你的待办" />
            <section v-for="row in queue" :key="row.id">
                <h3>{{ row.projectName }}</h3>
                <template v-if="row.kind === 'CLOSURE'">
                    <p>
                        实际结项 {{ row.actualDate }} · 结项金额 {{ row.actualAmount }} ·
                        申请时应收基准
                        {{ row.baselineAmount ?? '未配置' }}
                    </p>
                    <ul v-if="row.snapshot?.allocation">
                        <li v-for="item in row.snapshot.allocation.after" :key="item.id">
                            期次 #{{ item.id }}：{{
                                row.snapshot.allocation.before.find((r) => r.id === item.id)?.amount
                            }}
                            → {{ item.amount }}
                        </li>
                    </ul>
                    <p>{{ row.report }}</p>
                    <p v-if="row.differenceReason">金额差异：{{ row.differenceReason }}</p>
                    <p v-if="row.shortfallReason">未达标：{{ row.shortfallReason }}</p>
                </template>
                <p v-else>终止原因：{{ row.reason }}</p>
                <el-button type="primary" :loading="busy" @click="decide(row, 'APPROVED')">
                    {{ row.kind === 'CLOSURE' ? '通过并归档' : '批准终止' }}
                </el-button>
                <el-button :disabled="busy" @click="openReturn(row.id)">退回执行</el-button>
                <el-form
                    v-if="returnId === row.id"
                    label-position="top"
                    @submit.prevent="decide(row, 'RETURNED')"
                >
                    <el-form-item label="退回原因">
                        <el-input v-model="reviewReason" type="textarea" maxlength="500" />
                    </el-form-item>
                    <el-button
                        type="primary"
                        native-type="submit"
                        :loading="busy"
                        :disabled="!reviewReason.trim()"
                    >
                        提交退回
                    </el-button>
                </el-form>
            </section>
        </template>
        <template v-else-if="data">
            <el-form v-if="data.canSubmit" label-position="top" @submit.prevent="submit">
                <p>终止须独立审批。批准后保留项目和履约历史，不改合同应收或到账。</p>
                <el-form-item label="终止原因">
                    <el-input v-model="reason" type="textarea" maxlength="1000" />
                </el-form-item>
                <el-form-item label="独立审批人">
                    <el-select v-model="reviewerId" placeholder="选择有权限的独立审批人">
                        <el-option
                            v-for="item in data.candidates"
                            :key="item.id"
                            :value="item.id"
                            :label="item.name"
                        />
                    </el-select>
                    <el-alert
                        v-if="!data.candidates.length"
                        title="暂无符合资格的独立审批人，请核对项目责任及审批权限"
                        type="warning"
                        :closable="false"
                    />
                </el-form-item>
                <el-button
                    type="primary"
                    native-type="submit"
                    :loading="busy"
                    :disabled="!reviewerId || !reason.trim()"
                >
                    提交终止申请
                </el-button>
            </el-form>
            <el-empty v-if="!data.rows.length" description="暂无终止历史" />
            <section v-for="row in data.rows" :key="row.id">
                <h3>终止 #{{ row.id }} · {{ labels[row.status] }}</h3>
                <p>原因：{{ row.reason }}</p>
                <p v-if="row.reviewReason">审批意见：{{ row.reviewReason }}</p>
                <p v-if="row.decidedAt">{{ formatDateTime(row.decidedAt) }}</p>
            </section>
        </template>
    </HeadquartersSurface>
</template>
