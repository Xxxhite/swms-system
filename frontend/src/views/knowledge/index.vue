<script setup lang="ts">
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import KnowledgeSearch from './components/KnowledgeSearch.vue'
import KnowledgeRequests from './components/KnowledgeRequests.vue'
import KnowledgeDrafts from './components/KnowledgeDrafts.vue'
import PageHeader from '@/components/PageHeader.vue'
import { knowledgeApi, type KnowledgeCategory } from '@/api/modules/knowledge'
import { useUserStore } from '@/stores/user'
const store = useUserStore()
const rows = ref<KnowledgeCategory[]>([])
const name = ref('')
const description = ref('')
const busy = ref(false)
const adding = ref(false)
const loadingCategories = ref(false)
const categoryLoadFailed = ref(false)
async function load() {
    if (loadingCategories.value) return
    loadingCategories.value = true
    categoryLoadFailed.value = false
    try {
        rows.value = await knowledgeApi.categories()
    } catch {
        rows.value = []
        categoryLoadFailed.value = true
    } finally {
        loadingCategories.value = false
    }
}
onMounted(() => void load())
async function save() {
    if (!name.value.trim() || busy.value) return
    busy.value = true
    try {
        await knowledgeApi.createCategory({
            name: name.value.trim(),
            description: description.value.trim(),
        })
        name.value = ''
        description.value = ''
        adding.value = false
        await load()
    } catch {
        /* 请求层提示 */
    } finally {
        busy.value = false
    }
}
const refreshRequests = ref(0)
async function requestCategory(
    row: KnowledgeCategory,
    kind: 'CATEGORY_RENAME' | 'CATEGORY_REMOVE',
) {
    try {
        const nextName =
            kind === 'CATEGORY_RENAME'
                ? (
                      await ElMessageBox.prompt('请输入新的分类名称', '申请更名', {
                          inputValue: row.name,
                          inputValidator: (v: string) => !!v?.trim() && v.trim().length <= 100,
                      })
                  ).value.trim()
                : undefined
        const { value } = await ElMessageBox.prompt(
            '请输入操作原因（最多 500 字）',
            '提交主管确认',
            { inputValidator: (v: string) => !!v?.trim() && v.trim().length <= 500 },
        )
        await knowledgeApi.requestCategory(row.id, {
            version: row.version,
            kind,
            reason: value.trim(),
            name: nextName,
        })
        ElMessage.success('已提交主管确认')
        refreshRequests.value++
    } catch {
        /* 用户取消或请求层提示 */
    }
}
function reloadReviewPage() {
    void load()
    refreshRequests.value++
}
</script>
<template>
    <PageHeader title="知识管理" description="查看授权目录。附件下载和维护需要另有权限。" />
    <section v-loading="busy" class="workspace-panel">
        <h2>知识分类目录</h2>
        <el-button v-if="store.hasPermission('knowledge:category:maintain')" @click="adding = true">
            新增知识分类
        </el-button>
        <el-dialog v-model="adding" title="新增知识分类" width="min(560px,94vw)">
            <el-form label-position="top" @submit.prevent="save">
                <el-form-item label="分类名称">
                    <el-input v-model="name" maxlength="100" />
                </el-form-item>
                <el-form-item label="分类说明">
                    <el-input v-model="description" maxlength="500" type="textarea" />
                </el-form-item>
                <el-button
                    type="primary"
                    native-type="submit"
                    :loading="busy"
                    :disabled="!name.trim()"
                >
                    保存分类
                </el-button>
            </el-form>
        </el-dialog>
        <div v-if="categoryLoadFailed" role="alert">
            知识分类加载失败。
            <el-button link type="primary" @click="load">重试加载分类</el-button>
        </div>
        <ResponsiveTable
            v-else
            :data="rows"
            :aria-busy="loadingCategories"
            :empty-text="loadingCategories ? '正在加载知识分类…' : '暂无授权分类'"
        >
            <el-table-column prop="name" label="分类" />
            <el-table-column prop="orgName" label="所属组织" />
            <el-table-column prop="description" label="说明" />
            <el-table-column v-if="store.hasPermission('knowledge:category:maintain')" label="操作">
                <template #default="{ row }">
                    <el-button
                        link
                        @click="requestCategory(row as KnowledgeCategory, 'CATEGORY_RENAME')"
                    >
                        申请更名
                    </el-button>
                    <el-button
                        link
                        @click="requestCategory(row as KnowledgeCategory, 'CATEGORY_REMOVE')"
                    >
                        申请移除
                    </el-button>
                </template>
            </el-table-column>
        </ResponsiveTable>
    </section>
    <KnowledgeSearch v-if="store.hasPermission('knowledge:document:download')" :categories="rows" />
    <KnowledgeDrafts
        v-if="store.hasPermission('knowledge:document:maintain')"
        :categories="rows"
        @requested="refreshRequests++"
    />
    <KnowledgeRequests
        v-if="
            store.hasPermission('knowledge:change:approve') ||
            store.hasPermission('knowledge:category:maintain') ||
            store.hasPermission('knowledge:document:maintain')
        "
        :refresh="refreshRequests"
        :can-download="store.hasPermission('knowledge:document:download')"
        :reviewer-id="
            store.hasPermission('knowledge:change:approve') ? store.profile?.id : undefined
        "
        @decided="reloadReviewPage"
    />
</template>
