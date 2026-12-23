<script setup lang="ts">
import { saveDownload } from '@/utils/download'
import ResponsiveTable from '@/components/ResponsiveTable.vue'
import { ref, watch } from 'vue'
import {
    knowledgeApi,
    type KnowledgeCategory,
    type PublishedKnowledge,
} from '@/api/modules/knowledge'
defineProps<{ categories: KnowledgeCategory[] }>()
const input = ref('')
const phrase = ref('')
const categoryId = ref<number>()
const page = ref(1)
const total = ref(0)
const items = ref<PublishedKnowledge[]>([])
const detail = ref<Awaited<ReturnType<typeof knowledgeApi.publishedDetail>>>()
const showing = ref(false)
let request = 0
async function load() {
    const current = ++request
    const result = await knowledgeApi.findPublished({
        q: phrase.value || undefined,
        categoryId: categoryId.value,
        page: page.value,
        limit: 20,
    })
    if (request !== current) return
    items.value = result.items
    total.value = result.total
}
watch([phrase, categoryId, page], () => void load().catch(() => {}), { immediate: true })
function search() {
    page.value = 1
    phrase.value = input.value.trim()
}
function changeCategory() {
    page.value = 1
}
async function show(id: number) {
    detail.value = await knowledgeApi.publishedDetail(id)
    showing.value = true
}
async function download() {
    const item = detail.value
    if (item?.fileName) saveDownload(await knowledgeApi.downloadPublished(item.id), item.fileName)
}
</script>
<template>
    <section class="workspace-panel">
        <h2>检索已发布资料</h2>
        <el-form inline @submit.prevent="search">
            <el-form-item label="知识搜索">
                <el-input v-model="input" aria-label="知识搜索" clearable />
            </el-form-item>
            <el-form-item label="知识分类">
                <el-select
                    v-model="categoryId"
                    clearable
                    style="min-width: 160px"
                    @change="changeCategory"
                >
                    <el-option
                        v-for="category in categories"
                        :key="category.id"
                        :value="category.id"
                        :label="category.name"
                    />
                </el-select>
            </el-form-item>
            <el-button native-type="submit">检索资料</el-button>
        </el-form>
        <ResponsiveTable :data="items" empty-text="暂无匹配的已发布资料">
            <el-table-column prop="title" label="资料标题" />
            <el-table-column prop="summary" label="摘要" />
            <el-table-column prop="serviceField" label="服务领域" />
            <el-table-column prop="audience" label="适用对象" />
            <el-table-column label="操作">
                <template #default="{ row }">
                    <el-button link @click="show(row.id)">阅读资料</el-button>
                </template>
            </el-table-column>
        </ResponsiveTable>
        <el-pagination
            v-model:current-page="page"
            :page-size="20"
            :total="total"
            layout="prev, pager, next, total"
        />
    </section>
    <el-dialog v-model="showing" title="已发布知识资料" width="min(720px,94vw)">
        <template v-if="detail">
            <h3>{{ detail.title }} · v{{ detail.revision }}</h3>
            <p>{{ detail.summary }}</p>
            <p style="white-space: pre-wrap">{{ detail.body }}</p>
            <p>分类：{{ detail.categories.map((c) => c.name).join('、') }}</p>
            <p v-if="detail.sourceNote">来源：{{ detail.sourceNote }}</p>
            <el-button v-if="detail.fileName" @click="download">下载知识附件</el-button>
        </template>
    </el-dialog>
</template>
