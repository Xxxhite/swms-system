<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useUserStore } from '@/stores/user'
import {
    headquartersAnalysisApi,
    type HeadquartersFollowup,
} from '@/api/modules/headquarters/analysis'
const props = defineProps<{ overview?: boolean }>()
const store = useUserStore()
const rows = ref<HeadquartersFollowup[]>([])
const busy = ref(false)
const completing = ref<number>()
const result = ref('')
async function load() {
    busy.value = true
    try {
        rows.value = await headquartersAnalysisApi.followups(
            props.overview ? { mine: true, open: true } : {},
        )
    } catch {
        /* 请求层提示 */
    } finally {
        busy.value = false
    }
}
async function complete(row: HeadquartersFollowup) {
    if (!result.value.trim() || busy.value) return
    busy.value = true
    try {
        await headquartersAnalysisApi.completeFollowup(row.id, {
            version: row.version,
            result: result.value.trim(),
        })
        completing.value = undefined
        await load()
    } catch {
        /* 请求层提示 */
    } finally {
        busy.value = false
    }
}
onMounted(() => void load())
function openCompletion(id: number) {
    completing.value = id
    result.value = ''
}
</script>
<template>
    <el-card v-loading="busy">
        <template #header>
            <h3>{{ overview ? '我的总部跟进' : '总部风险跟进' }}</h3>
            <router-link
                v-if="overview"
                :to="{ path: '/analysis', query: { section: 'followups' } }"
            >
                查看跟进和办结记录
            </router-link>
        </template>
        <el-empty v-if="!rows.length" description="暂无可见跟进" />
        <section v-for="row in overview ? rows.slice(0, 5) : rows" :key="row.id">
            <p>
                {{ row.projectName }}：{{ row.title }} · {{ row.ownerName }} · 截止
                {{ row.dueDate }} · {{ row.completedAt ? '已办结' : '待跟进' }}
            </p>
            <template v-if="!overview">
                <p v-if="row.notes">{{ row.notes }}</p>
                <p v-if="row.result">跟进结果：{{ row.result }}</p>
                <el-button
                    v-if="
                        !row.completedAt &&
                        row.ownerId === store.profile?.id &&
                        store.hasPermission('headquarters:project:followup-complete')
                    "
                    link
                    @click="openCompletion(row.id)"
                >
                    填写结果
                </el-button>
                <el-form v-if="completing === row.id" @submit.prevent="complete(row)">
                    <el-form-item label="跟进结果">
                        <el-input v-model="result" type="textarea" maxlength="2000" />
                    </el-form-item>
                    <el-button
                        native-type="submit"
                        type="primary"
                        :disabled="!result.trim()"
                        :loading="busy"
                    >
                        办结跟进
                    </el-button>
                </el-form>
            </template>
        </section>
    </el-card>
</template>
