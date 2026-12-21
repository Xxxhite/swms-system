<script setup lang="ts">
import { onMounted, ref } from 'vue'
import KnowledgeDrafts from './KnowledgeDrafts.vue'
import PageHeader from '@/components/PageHeader.vue'
import { knowledgeApi, type KnowledgeCategory } from '@/api/modules/knowledge'
import { useUserStore } from '@/stores/user'
const store = useUserStore()
const rows = ref<KnowledgeCategory[]>([])
const name = ref('')
const description = ref('')
const busy = ref(false)
const adding = ref(false)
async function load() {
    rows.value = await knowledgeApi.categories()
}
onMounted(() => void load().catch(() => {}))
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
</script>
<template>
    <PageHeader title="知识管理" description="查看授权目录。附件下载和维护需要另有权限。" />
    <section v-loading="busy">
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
        <el-table :data="rows" empty-text="暂无授权分类">
            <el-table-column prop="name" label="分类" />
            <el-table-column prop="orgName" label="所属组织" />
            <el-table-column prop="description" label="说明" />
        </el-table>
    </section>
    <KnowledgeDrafts v-if="store.hasPermission('knowledge:document:maintain')" :categories="rows" />
</template>
