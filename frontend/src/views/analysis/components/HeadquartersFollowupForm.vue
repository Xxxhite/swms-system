<script setup lang="ts">
import { ElMessage } from 'element-plus'
import { ref, watch } from 'vue'
import { headquartersAnalysisApi } from '@/api/modules/headquarters/analysis'
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{
    source?: { projectId: number; id: number; kind: 'OUTCOME' | 'RECEIVABLE'; name: string }
}>()
const candidates = ref<{ id: number; name: string }[]>([])
const ownerId = ref<number>()
const title = ref('')
const notes = ref('')
const dueDate = ref('')
const key = ref('')
const busy = ref(false)
const candidatesLoading = ref(false)
const candidatesFailed = ref(false)
watch([visible, () => props.source], ([open, source]) => {
    candidates.value = []
    candidatesLoading.value = false
    candidatesFailed.value = false
    ownerId.value = undefined
    notes.value = ''
    dueDate.value = ''
    if (!open || !source) return
    title.value = source.name + '跟进'
    key.value = crypto.randomUUID()
    candidatesLoading.value = true
    void headquartersAnalysisApi
        .followupCandidates(source.projectId, source.kind === 'RECEIVABLE')
        .then((items) => {
            if (visible.value && props.source === source) candidates.value = items
        })
        .catch(() => {
            if (props.source === source) candidatesFailed.value = true
        })
        .finally(() => {
            if (props.source === source) candidatesLoading.value = false
        })
})
async function save() {
    const source = props.source
    if (!source || busy.value) return
    if (!ownerId.value || !dueDate.value || !title.value.trim())
        return ElMessage.warning('请填写标题、负责人员与跟进期限')
    busy.value = true
    try {
        await headquartersAnalysisApi.createFollowup({
            projectId: source.projectId,
            sourceId: source.id,
            sourceKind: source.kind,
            title: title.value.trim(),
            notes: notes.value.trim(),
            dueDate: dueDate.value,
            ownerId: ownerId.value,
            requestKey: key.value,
        })
        ElMessage.closeAll()
        ElMessage.success('已创建总部跟进')
        visible.value = false
    } catch {
        /* 保留重试编号 */
    } finally {
        busy.value = false
    }
}
</script>
<template>
    <el-dialog v-model="visible" title="创建总部跟进" width="min(600px,94vw)">
        <el-form label-position="top" @submit.prevent>
            <el-form-item label="跟进标题">
                <el-input v-model="title" maxlength="150" />
            </el-form-item>
            <el-form-item label="情况说明">
                <el-input v-model="notes" type="textarea" maxlength="2000" />
            </el-form-item>
            <el-form-item label="负责人员">
                <el-select
                    v-model="ownerId"
                    :loading="candidatesLoading"
                    placeholder="请选择负责人"
                >
                    <el-option v-for="p in candidates" :key="p.id" :label="p.name" :value="p.id" />
                </el-select>
                <el-alert
                    v-if="!candidatesLoading && !candidates.length"
                    :title="
                        candidatesFailed
                            ? '候选加载失败，请重新打开表单'
                            : '暂无符合资格的负责人，请核对项目成员与跟进办结权限'
                    "
                    type="warning"
                    :closable="false"
                />
            </el-form-item>
            <el-form-item label="跟进期限"><el-input v-model="dueDate" type="date" /></el-form-item>
            <el-button
                @click="save"
                type="primary"
                :disabled="!ownerId || !dueDate || !title.trim()"
                :loading="busy"
            >
                保存跟进
            </el-button>
        </el-form>
    </el-dialog>
</template>
