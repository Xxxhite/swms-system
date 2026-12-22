<script setup lang="ts">
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
    knowledgeApi,
    saveKnowledgeAttachment,
    type KnowledgeReviewRequest,
} from '@/api/modules/knowledge'
const props = defineProps<{ refresh: number; reviewerId?: number; canDownload: boolean }>()
const emit = defineEmits<{ decided: [] }>()
const rows = ref<KnowledgeReviewRequest[]>([])
const labels = {
    CATEGORY_RENAME: '分类更名',
    CATEGORY_REMOVE: '分类移除',
    DOCUMENT_PUBLISH: '资料发布',
    DOCUMENT_REMOVE: '资料移除',
}
const states = { PENDING: '待确认', APPROVED: '已同意', RETURNED: '已退回' }
const busy = ref(false)
const detail = ref<Awaited<ReturnType<typeof knowledgeApi.reviewDetails>>>(null)
const showing = ref(false)
const activeRequestId = ref<number>()
async function download() {
    if (activeRequestId.value && detail.value?.fileName)
        saveKnowledgeAttachment(
            await knowledgeApi.downloadReview(activeRequestId.value),
            detail.value.fileName,
        )
}
async function load() {
    rows.value = await knowledgeApi.requests()
}
watch(
    () => props.refresh,
    () => void load().catch(() => {}),
    { immediate: true },
)
async function preview(id: number) {
    detail.value = await knowledgeApi.reviewDetails(id)
    activeRequestId.value = id
    showing.value = true
}
async function decide(id: number, status: 'APPROVED' | 'RETURNED') {
    if (busy.value) return
    try {
        const note =
            status === 'RETURNED'
                ? (
                      await ElMessageBox.prompt('请输入退回原因（最多 500 字）', '退回申请', {
                          inputValidator: (v: string) => !!v?.trim() && v.trim().length <= 500,
                      })
                  ).value.trim()
                : (await ElMessageBox.confirm('确认同意本次申请？', '主管确认'), undefined)
        busy.value = true
        await knowledgeApi.decide(id, status, note)
        ElMessage.success('已记录确认结果')
        await load()
        emit('decided')
    } catch {
        /* 用户取消或请求层提示 */
    } finally {
        busy.value = false
    }
}
</script>
<template>
    <section class="workspace-panel" v-loading="busy">
        <h2>知识变更申请</h2>
        <ResponsiveTable :data="rows" empty-text="暂无本人与本人待办申请">
            <el-table-column prop="originalLabel" label="资料或分类" />
            <el-table-column label="操作">
                <template #default="{ row }">
                    {{ labels[row.kind as KnowledgeReviewRequest['kind']] }}
                </template>
            </el-table-column>
            <el-table-column prop="proposedName" label="拟用名称" />
            <el-table-column prop="reason" label="申请原因" />
            <el-table-column label="状态">
                <template #default="{ row }">
                    {{ states[row.status as KnowledgeReviewRequest['status']] }}
                </template>
            </el-table-column>
            <el-table-column prop="decisionReason" label="退回原因" />
            <el-table-column v-if="reviewerId" label="操作">
                <template #default="{ row }">
                    <template v-if="row.status === 'PENDING' && row.reviewerId === reviewerId">
                        <el-button
                            v-if="row.kind === 'DOCUMENT_PUBLISH'"
                            link
                            @click="preview(row.id)"
                        >
                            查看送审内容
                        </el-button>
                        <el-button link @click="decide(row.id, 'APPROVED')">同意</el-button>
                        <el-button link @click="decide(row.id, 'RETURNED')">退回</el-button>
                    </template>
                </template>
            </el-table-column>
        </ResponsiveTable>
    </section>
    <el-dialog v-model="showing" title="送审资料" width="min(720px,94vw)">
        <template v-if="detail">
            <h3>v{{ detail.revision }} · {{ detail.title }}</h3>
            <p>{{ detail.summary }}</p>
            <p style="white-space: pre-wrap">{{ detail.body }}</p>
            <p>分类：{{ detail.categories.join('、') }}</p>
            <el-button v-if="props.canDownload && detail.fileName" @click="download">
                下载送审附件
            </el-button>
            <p>附件：{{ detail.fileName ?? '无' }}</p>
        </template>
    </el-dialog>
</template>
