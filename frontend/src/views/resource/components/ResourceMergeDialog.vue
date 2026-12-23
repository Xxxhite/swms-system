<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import { resourceApi } from '@/api/modules/resource/index'
import type { ResourceCandidates, ResourceDetail } from '@/api/modules/resource/types'

const props = defineProps<{
    resource: ResourceDetail
    candidates: ResourceCandidates['resources']
    refresh: () => Promise<void>
}>()
const busy = defineModel<boolean>('busy', { required: true })
const mergeDialog = ref(false),
    mergeTarget = ref<number>(),
    mergeReason = ref(''),
    mergeSummary = ref<Record<string, string | number>>()
let mergePayload:
    | {
          sourceId: number
          targetId: number
          sourceVersion: number
          targetVersion: number
          reason: string
      }
    | undefined
function openMerge() {
    mergeTarget.value = undefined
    mergeReason.value = ''
    mergeSummary.value = undefined
    mergePayload = undefined
    mergeDialog.value = true
}
async function previewMerge() {
    if (!mergeTarget.value || !mergeReason.value.trim())
        return void ElMessage.warning('请选择目标资源并填写原因')
    if (busy.value) return
    busy.value = true
    mergeSummary.value = undefined
    mergePayload = undefined
    try {
        const target = await resourceApi.detail(mergeTarget.value)
        const payload = {
            sourceId: props.resource.id,
            targetId: target.id,
            sourceVersion: props.resource.version,
            targetVersion: target.version,
            reason: mergeReason.value,
        }
        mergeSummary.value = await resourceApi.merge(payload, true)
        mergePayload = payload
    } catch {
        /* 请求层提示 */
    } finally {
        busy.value = false
    }
}
async function confirmMerge() {
    if (!mergePayload || !mergeSummary.value || busy.value) return
    busy.value = true
    try {
        await resourceApi.merge(mergePayload)
        mergeDialog.value = false
        await props.refresh()
        ElMessage.closeAll()
        ElMessage.success('已保存')
    } catch {
        /* 请求层提示 */
    } finally {
        busy.value = false
    }
}
defineExpose({ openMerge })
</script>
<template>
    <el-dialog
        v-model="mergeDialog"
        title="合并资源"
        width="600px"
        :close-on-click-modal="false"
        :close-on-press-escape="!busy"
        :show-close="!busy"
    >
        <el-alert
            title="合并转移引用并保留原合同签约快照，请先预览"
            type="info"
            :closable="false"
        />
        <el-form label-width="100px" :disabled="busy">
            <el-form-item label="目标资源">
                <el-select
                    v-model="mergeTarget"
                    placeholder="请选择目标资源"
                    filterable
                    @change="mergeSummary = undefined"
                >
                    <el-option
                        v-for="r in candidates.filter((r) => r.id !== resource.id)"
                        :key="r.id"
                        :value="r.id"
                        :label="`${r.name}（${r.region}）`"
                    />
                </el-select>
            </el-form-item>
            <el-form-item label="合并原因">
                <el-input
                    v-model="mergeReason"
                    type="textarea"
                    maxlength="1000"
                    @input="mergeSummary = undefined"
                />
            </el-form-item>
        </el-form>
        <el-descriptions v-if="mergeSummary" :column="1" border>
            <el-descriptions-item
                v-for="(value, key) in mergeSummary"
                :key="key"
                :label="
                    (
                        {
                            contacts: '联系人',
                            cooperations: '合作事项',
                            followups: '跟进记录',
                            contracts: '合同',
                            source: '来源单位',
                            target: '目标单位',
                        } as Record<string, string>
                    )[key]
                "
            >
                {{ value }}
            </el-descriptions-item>
        </el-descriptions>
        <template #footer>
            <el-button :loading="busy" @click="previewMerge">预览引用</el-button>
            <el-button
                type="primary"
                :disabled="!mergeSummary"
                :loading="busy"
                @click="confirmMerge"
            >
                确认合并
            </el-button>
        </template>
    </el-dialog>
</template>
