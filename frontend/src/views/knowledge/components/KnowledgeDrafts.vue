<script setup lang="ts">
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { computed, onMounted, ref } from 'vue'
import {
    knowledgeApi,
    type KnowledgeCategory,
    type KnowledgeDownloadEvent,
    type KnowledgeDraft,
    type KnowledgeDraftDetail,
} from '@/api/modules/knowledge'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useUserStore } from '@/stores/user'
const props = defineProps<{ categories: KnowledgeCategory[] }>()
const store = useUserStore()
const rows = ref<KnowledgeDraft[]>([])
const detail = ref<KnowledgeDraftDetail>()
const open = ref(false)
const editing = ref(false)
const busy = ref(false)
const fields = {
    title: '资料标题',
    summary: '摘要',
    body: '正文',
    keywords: '关键词',
    serviceField: '服务领域',
    audience: '适用对象',
    sourceNote: '资料来源说明',
}
const blank = () => ({
    title: '',
    summary: '',
    body: '',
    keywords: '',
    serviceField: '',
    audience: '',
    sourceNote: '',
    categoryIds: [] as number[],
})
const form = ref(blank())
const file = ref<File>()
const scopeCategories = computed(() =>
    props.categories.filter(
        (x) => x.ownerOrgId === (detail.value?.ownerOrgId ?? store.profile?.orgId),
    ),
)
async function load() {
    rows.value = await knowledgeApi.drafts()
}
onMounted(() => void load().catch(() => {}))
function create() {
    detail.value = undefined
    form.value = blank()
    file.value = undefined
    editing.value = true
    open.value = true
}
async function show(id: number) {
    try {
        const data = await knowledgeApi.draft(id)
        downloadHistory.value = undefined
        detail.value = data
        editing.value = false
        open.value = true
    } catch {
        /* 请求层提示 */
    }
}
function newVersion() {
    const prior = detail.value?.versions[0]
    if (!prior) return
    form.value = {
        title: prior.title,
        summary: prior.summary,
        body: prior.body,
        keywords: prior.keywords,
        serviceField: prior.serviceField,
        audience: prior.audience,
        sourceNote: prior.sourceNote,
        categoryIds: prior.categories
            .map((c) => c.id)
            .filter((id) => scopeCategories.value.some((x) => x.id === id)),
    }
    file.value = undefined
    editing.value = true
}
function selectFile(event: Event) {
    file.value = (event.target as HTMLInputElement).files?.[0]
}
async function save() {
    if (
        busy.value ||
        !form.value.title.trim() ||
        !form.value.categoryIds.length ||
        (!form.value.body.trim() && !file.value)
    )
        return
    busy.value = true
    try {
        const data = new FormData()
        for (const key of Object.keys(fields) as (keyof typeof fields)[])
            data.set(key, form.value[key].trim())
        data.set('categoryIds', form.value.categoryIds.join(','))
        if (file.value) data.set('file', file.value)
        if (detail.value) data.set('version', String(detail.value.version))
        const saved = await knowledgeApi.saveDraft(data, detail.value?.id)
        detail.value = await knowledgeApi.draft(saved.id)
        editing.value = false
        await load()
    } catch {
        /* 保留草稿表单 */
    } finally {
        busy.value = false
    }
}
const downloadHistory = ref<KnowledgeDownloadEvent[]>()
async function showDownloadHistory() {
    if (detail.value) downloadHistory.value = await knowledgeApi.downloadHistory(detail.value.id)
}
const emit = defineEmits<{ requested: [] }>()
async function requestReview(kind: 'DOCUMENT_PUBLISH' | 'DOCUMENT_REMOVE') {
    const record = detail.value
    const revision = record?.versions[0]
    if (!record || !revision) return
    try {
        const { value } = await ElMessageBox.prompt(
            '请输入操作原因（最多 500 字）',
            '提交主管确认',
            { inputValidator: (v: string) => !!v?.trim() && v.trim().length <= 500 },
        )
        await knowledgeApi.requestDraft(record.id, {
            version: record.version,
            kind,
            revisionId: kind === 'DOCUMENT_PUBLISH' ? revision.id : undefined,
            reason: value.trim(),
        })
        ElMessage.success('已提交主管确认')
        await show(record.id)
        await load()
        emit('requested')
    } catch {
        /* 用户取消或请求层提示 */
    }
}
</script>
<template>
    <section class="workspace-panel">
        <h2>知识资料维护</h2>
        <el-button @click="create">新建知识资料</el-button>
        <ResponsiveTable :data="rows" empty-text="暂无维护资料">
            <el-table-column prop="latest.title" label="资料" />
            <el-table-column prop="latest.revision" label="当前编辑版本" />
            <el-table-column label="操作">
                <template #default="{ row }">
                    <el-button link @click="show(row.id)">查看版本</el-button>
                </template>
            </el-table-column>
        </ResponsiveTable>
        <el-dialog v-model="open" title="知识资料版本" width="min(760px,94vw)">
            <el-form v-if="editing" label-position="top" @submit.prevent="save">
                <el-form-item v-for="(label, key) in fields" :key="key" :label="label">
                    <el-input
                        v-model="form[key]"
                        :type="key === 'body' || key === 'summary' ? 'textarea' : 'text'"
                    />
                </el-form-item>
                <el-form-item label="知识分类">
                    <el-select v-model="form.categoryIds" multiple filterable>
                        <el-option
                            v-for="c in scopeCategories"
                            :key="c.id"
                            :value="c.id"
                            :label="c.name"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item label="附件（本版本）">
                    <input type="file" @change="selectFile" />
                </el-form-item>
                <el-button native-type="submit" type="primary" :loading="busy">
                    保存版本草稿
                </el-button>
            </el-form>
            <template v-else-if="detail">
                <el-button
                    v-if="!detail.archivedAt && detail.versions[0]?.status !== 'PENDING'"
                    @click="newVersion"
                >
                    另存新版本
                </el-button>
                <el-button
                    v-if="
                        !detail.archivedAt &&
                        (detail.versions[0]?.status === 'DRAFT' ||
                            detail.versions[0]?.status === 'RETURNED')
                    "
                    @click="requestReview('DOCUMENT_PUBLISH')"
                >
                    提交发布申请
                </el-button>
                <el-button
                    v-if="!detail.archivedAt && detail.versions[0]?.status !== 'PENDING'"
                    @click="requestReview('DOCUMENT_REMOVE')"
                >
                    申请移除资料
                </el-button>
                <el-button @click="showDownloadHistory">查看下载历史</el-button>
                <ResponsiveTable
                    v-if="downloadHistory"
                    :data="downloadHistory"
                    empty-text="无下载记录"
                >
                    <el-table-column prop="revision" label="版本" />
                    <el-table-column prop="fileName" label="文件" />
                    <el-table-column prop="actorId" label="下载人员编号" />
                    <el-table-column label="时间">
                        <template #default="{ row }">
                            {{
                                new Date(row.occurredAt).toLocaleString('zh-CN', {
                                    timeZone: 'Asia/Shanghai',
                                })
                            }}
                        </template>
                    </el-table-column>
                </ResponsiveTable>
                <ul>
                    <li v-for="v in detail.versions" :key="v.id">
                        v{{ v.revision }} · {{ v.title }} · {{ v.status }} ·
                        {{ v.fileName ?? '无附件' }}
                        <span v-if="v.id === detail.publishedVersionId">· 当前发布</span>
                        <p v-if="v.summary">{{ v.summary }}</p>
                    </li>
                </ul>
            </template>
        </el-dialog>
    </section>
</template>
