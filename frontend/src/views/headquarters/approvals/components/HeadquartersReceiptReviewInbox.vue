<script setup lang="ts">
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import {
    headquartersApi,
    type HeadquartersReceiptReview,
} from '@/api/modules/headquarters/projects'
const props = defineProps<{ inline?: boolean }>()
const visible = defineModel<boolean>({ default: false })
const rows = ref<HeadquartersReceiptReview[]>([])
const comments = ref<Record<number, string>>({})
const busy = ref(false)
async function load() {
    rows.value = await headquartersApi.receiptReviews()
}
watch(
    visible,
    (open) => {
        if (open) {
            rows.value = []
            comments.value = {}
            void load().catch(() => {})
        }
    },
    { immediate: true },
)
async function decide(id: number, decision: 'APPROVE' | 'RETURN') {
    if (busy.value) return
    busy.value = true
    try {
        await headquartersApi.decideReceipt(id, decision, comments.value[id] ?? '')
        await load()
    } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 409) {
            // 旧窗口的更正已经或可能被其他审批窗口处理；立即移除失效操作再核对真实列表。
            rows.value = rows.value.filter((row) => row.id !== id)
            delete comments.value[id]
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
        title="待审批到账更正"
        width="min(720px, 94vw)"
    >
        <el-empty v-if="!rows.length" description="暂无分派的更正" />
        <section v-for="r in rows" :key="r.id">
            <h3>{{ r.projectName }} · {{ r.installmentName }}</h3>
            <p>
                申请人：{{ r.operator }} · 原到账：{{ r.previous.amount }}（{{
                    r.previous.receivedDate
                }}）
            </p>
            <p>拟更正：{{ r.amount }}（{{ r.receivedDate }}）· {{ r.reason }}</p>
            <el-input v-model="comments[r.id]" placeholder="审批意见（退回必填）" maxlength="500" />
            <el-button type="primary" :loading="busy" @click="decide(r.id, 'APPROVE')">
                批准更正
            </el-button>
            <el-button
                :loading="busy"
                :disabled="!comments[r.id]?.trim()"
                @click="decide(r.id, 'RETURN')"
            >
                退回更正
            </el-button>
        </section>
    </HeadquartersSurface>
</template>
