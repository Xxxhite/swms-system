<script setup lang="ts">
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import ResponsivePagination from '@/components/ResponsivePagination.vue'
import type { InitiationTask, InitiationTaskStatus } from '@/api/modules/headquarters/approval'
import { headquartersApprovalApi } from '@/api/modules/headquarters/approval'
import { formatDateTime } from '@/utils/dateTime'

const props = defineProps<{ inline?: boolean }>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ changed: [] }>()
const statuses = { PENDING: '待我审批', APPROVED: '已通过', REJECTED: '已退回' }
const status = ref<InitiationTaskStatus>('PENDING')
const rows = ref<InitiationTask[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const busy = ref(false)
const selected = ref<InitiationTask>()
const comment = ref('')
const error = ref('')
let generation = 0

async function load() {
    const request = ++generation
    loading.value = true
    selected.value = undefined
    try {
        const data = await headquartersApprovalApi.tasks(page.value, status.value)
        if (request === generation) {
            rows.value = data.list
            total.value = data.total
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
watch(
    open,
    (visible) => {
        if (visible) {
            status.value = 'PENDING'
            page.value = 1
            void load()
        }
    },
    { immediate: true },
)
function changeStatus() {
    page.value = 1
    void load()
}

function select(row: InitiationTask) {
    selected.value = row
    comment.value = ''
    error.value = ''
}
async function decide(approved: boolean) {
    if (!selected.value || busy.value) return
    const opinion = comment.value.trim()
    if (!approved && !opinion) {
        error.value = '退回须填写意见'
        return
    }
    error.value = ''
    busy.value = true
    try {
        await headquartersApprovalApi.decide(
            selected.value.id,
            selected.value.version,
            approved,
            opinion,
        )
        ElMessage.success(approved ? '已通过立项' : '已退回项目')
        emit('changed')
        await load()
    } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 409) await load()
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="open"
        title="总部立项审批"
        width="min(850px, calc(100vw - 32px))"
        :close-on-click-modal="!busy"
    >
        <el-radio-group v-model="status" :disabled="busy" @change="changeStatus">
            <el-radio-button v-for="(label, value) in statuses" :key="value" :value="value">
                {{ label }}
            </el-radio-button>
        </el-radio-group>
        <ResponsiveTable v-loading="loading" :data="rows" row-key="id">
            <!-- @vue-generic {InitiationTask} -->
            <el-table-column prop="snapshot.projectName" label="项目" min-width="180" />
            <el-table-column prop="applicantName" label="申请人" min-width="90" />
            <el-table-column prop="round" label="轮次" width="75" />
            <!-- @vue-generic {InitiationTask} -->
            <el-table-column label="提交时间" min-width="140">
                <template #default="{ row }">{{ formatDateTime(row.submittedAt) }}</template>
            </el-table-column>
            <!-- @vue-generic {InitiationTask} -->
            <el-table-column label="操作" width="95">
                <template #default="{ row }">
                    <el-button link type="primary" :disabled="busy" @click="select(row)">
                        查看申请
                    </el-button>
                </template>
            </el-table-column>
        </ResponsiveTable>
        <ResponsivePagination
            v-model:current-page="page"
            :page-size="20"
            :total="total"
            layout="total, prev, pager, next"
            class="table-pagination"
            @current-change="load"
        />
        <el-descriptions v-if="selected" :title="selected.snapshot.projectName" :column="1" border>
            <el-descriptions-item label="项目编码">
                {{ selected.snapshot.code }}
            </el-descriptions-item>
            <el-descriptions-item label="签约主体">
                {{ selected.snapshot.signingEntity }}
            </el-descriptions-item>
            <el-descriptions-item label="合作方">
                {{ selected.snapshot.partnerNameSnapshot }}
            </el-descriptions-item>
            <el-descriptions-item label="服务区县">
                {{ selected.snapshot.districtName ?? selected.snapshot.districtCode ?? '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="服务周期">
                {{ selected.snapshot.startDate }} 至 {{ selected.snapshot.endDate }}
            </el-descriptions-item>
            <el-descriptions-item label="需求与目标">
                {{ selected.snapshot.purpose }}
            </el-descriptions-item>
            <el-descriptions-item v-if="selected.snapshot.contractAmount != null" label="合同金额">
                {{ selected.snapshot.contractAmount }}
            </el-descriptions-item>
            <el-descriptions-item v-if="selected.status !== 'PENDING'" label="审批意见">
                {{ selected.comment || '—' }}
            </el-descriptions-item>
        </el-descriptions>
        <el-form
            v-if="selected?.status === 'PENDING'"
            label-position="top"
            class="approval-decision"
            :disabled="busy"
        >
            <el-form-item label="审批意见" :error="error">
                <el-input v-model="comment" type="textarea" maxlength="1000" />
            </el-form-item>
            <el-button :loading="busy" @click="decide(false)">退回</el-button>
            <el-button :loading="busy" type="primary" @click="decide(true)">通过立项</el-button>
        </el-form>
    </HeadquartersSurface>
</template>

<style scoped>
.approval-decision {
    margin-top: 16px;
}
</style>
