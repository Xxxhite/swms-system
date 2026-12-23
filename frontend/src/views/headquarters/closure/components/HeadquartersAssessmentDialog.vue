<script setup lang="ts">
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import { headquartersApi, type HeadquartersAssessments } from '@/api/modules/headquarters/projects'
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ inline?: boolean; id?: number }>()
const data = ref<HeadquartersAssessments>()
const phase = ref<'MIDTERM' | 'CLOSURE'>('MIDTERM')
const subject = ref('')
const assessmentDate = ref('')
const conclusion = ref('')
const notes = ref('')
const materialFileId = ref<number>()
const busy = ref(false)
function reset() {
    phase.value = 'MIDTERM'
    subject.value = ''
    assessmentDate.value = ''
    conclusion.value = ''
    notes.value = ''
    materialFileId.value = undefined
}
async function load(id: number) {
    const result = await headquartersApi.assessments(id)
    if (props.id === id && visible.value) data.value = result
}
watch(
    [visible, () => props.id],
    ([open, id]) => {
        data.value = undefined
        reset()
        if (open && id)
            void load(id).catch(() => {
                /* 请求层已提示 */
            })
    },
    { immediate: true },
)
async function record() {
    const id = props.id
    if (!id || busy.value) return
    if (!subject.value.trim() || !conclusion.value.trim() || !assessmentDate.value)
        return ElMessage.warning('请填写评估主体、日期及结论')
    busy.value = true
    try {
        await headquartersApi.recordAssessment(id, {
            phase: phase.value,
            subject: subject.value.trim(),
            assessmentDate: assessmentDate.value,
            conclusion: conclusion.value.trim(),
            notes: notes.value.trim(),
            materialFileId: materialFileId.value ?? undefined,
        })
        reset()
        await load(id)
        ElMessage.closeAll()
        ElMessage.success('评估已登记')
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
    }
}
async function download(evaluationId: number) {
    if (!props.id) return
    try {
        const names: Record<string, string> = {
            'application/pdf': 'pdf',
            'image/png': 'png',
            'image/jpeg': 'jpg',
            'application/msword': 'doc',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
        }
        const blob = await headquartersApi.downloadAssessment(props.id, evaluationId)
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = '评估附件-' + evaluationId + '.' + (names[blob.type] ?? 'bin')
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
        /* 请求层已提示 */
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        title="可选阶段评估"
        width="min(760px, 94vw)"
    >
        <template v-if="data">
            <p>评估可不填；不会更改项目基线、目标或结项条件。</p>
            <el-form v-if="data.canRecord" label-position="top" @submit.prevent>
                <el-form-item label="评估阶段">
                    <el-radio-group v-model="phase">
                        <el-radio value="MIDTERM">中期</el-radio>
                        <el-radio value="CLOSURE">结项</el-radio>
                    </el-radio-group>
                </el-form-item>
                <el-form-item label="评估主体">
                    <el-input v-model="subject" maxlength="150" />
                </el-form-item>
                <el-form-item label="评估日期">
                    <el-input v-model="assessmentDate" type="date" />
                </el-form-item>
                <el-form-item label="评估结论">
                    <el-input v-model="conclusion" type="textarea" maxlength="1000" />
                </el-form-item>
                <el-form-item label="评估意见（选填）">
                    <el-input v-model="notes" type="textarea" maxlength="4000" />
                </el-form-item>
                <el-form-item label="引用已核对材料（选填）">
                    <el-select v-model="materialFileId" clearable placeholder="不引用附件">
                        <el-option
                            v-for="file in data.candidates"
                            :key="file.id"
                            :value="file.id"
                            :label="file.materialName + ' / ' + file.name + ' · v' + file.revision"
                        />
                    </el-select>
                </el-form-item>
                <el-button
                    type="primary"
                    @click="record"
                    :loading="busy"
                    :disabled="!subject.trim() || !assessmentDate || !conclusion.trim()"
                >
                    登记评估
                </el-button>
            </el-form>
            <el-empty v-if="!data.rows.length" description="暂无评估；不影响结项" />
            <section v-for="row in data.rows" :key="row.id">
                <h3>{{ row.phase === 'MIDTERM' ? '中期' : '结项' }}评估 · {{ row.subject }}</h3>
                <p>{{ row.assessmentDate }} · 登记人 {{ row.recordedByName }}</p>
                <p>{{ row.conclusion }}</p>
                <p v-if="row.notes">{{ row.notes }}</p>
                <el-button v-if="row.hasAttachment" link @click="download(row.id)">
                    下载评估附件
                </el-button>
            </section>
        </template>
    </HeadquartersSurface>
</template>
