<script setup lang="ts">
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import { headquartersApi, type OutcomeReviewTask } from '@/api/modules/headquarters/projects'
const props = defineProps<{ inline?: boolean }>()
const visible = defineModel<boolean>({ default: false })
const rows = ref<OutcomeReviewTask[]>([])
const returning = ref<number>()
const reason = ref('')
const busy = ref(false)
async function load() {
    rows.value = await headquartersApi.outcomeReviews()
}
watch(
    visible,
    (open) => {
        if (open) {
            rows.value = []
            returning.value = undefined
            reason.value = ''
            void load().catch(() => {
                /* 请求层已提示 */
            })
        }
    },
    { immediate: true },
)
function requestReturn(id: number) {
    returning.value = id
    reason.value = ''
}
async function decide(id: number, decision: 'CONFIRMED' | 'RETURNED') {
    if (busy.value || (decision === 'RETURNED' && !reason.value.trim())) return
    busy.value = true
    try {
        await headquartersApi.decideOutcome(
            id,
            decision,
            decision === 'RETURNED' ? reason.value.trim() : undefined,
        )
        returning.value = undefined
        reason.value = ''
        await load()
    } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 409) {
            rows.value = rows.value.filter((item) => item.id !== id)
            returning.value = undefined
            reason.value = ''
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
        title="待确认总部成果"
        width="min(760px, 94vw)"
    >
        <el-empty v-if="!rows.length" description="暂无指派给你的成果" />
        <section v-for="item in rows" :key="item.id">
            <h3>{{ item.projectName }} · {{ item.snapshot.metricName }}</h3>
            <p>{{ item.authorName }} · 第 {{ item.round }} 轮 · {{ item.snapshot.serviceDate }}</p>
            <p v-if="item.snapshot.replacesId">
                更正成果 #{{ item.snapshot.replacesId }} · {{ item.snapshot.correctionReason }}
            </p>
            <p>{{ item.snapshot.sourceDescription }}</p>
            <p>
                {{
                    item.snapshot.quantity === null
                        ? item.snapshot.description
                        : item.snapshot.quantity + ' ' + item.snapshot.unit
                }}
            </p>
            <el-button type="primary" :loading="busy" @click="decide(item.id, 'CONFIRMED')">
                确认成果
            </el-button>
            <el-button :disabled="busy" @click="requestReturn(item.id)">退回成果</el-button>
            <el-form
                v-if="returning === item.id"
                label-position="top"
                @submit.prevent="decide(item.id, 'RETURNED')"
            >
                <el-form-item label="退回原因">
                    <el-input v-model="reason" type="textarea" maxlength="500" />
                </el-form-item>
                <el-button
                    type="primary"
                    native-type="submit"
                    :loading="busy"
                    :disabled="!reason.trim()"
                >
                    提交退回
                </el-button>
            </el-form>
        </section>
    </HeadquartersSurface>
</template>
