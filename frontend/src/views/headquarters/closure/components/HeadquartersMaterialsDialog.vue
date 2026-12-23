<script setup lang="ts">
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import {
    headquartersApi,
    type HeadquartersMaterialItem,
    type HeadquartersMaterials,
} from '@/api/modules/headquarters/projects'
const props = defineProps<{ inline?: boolean; id?: number }>()
const visible = defineModel<boolean>({ default: false })
const data = ref<HeadquartersMaterials>()
const busy = ref(false)
const name = ref('')
const required = ref(true)
const responsibleId = ref<number>()
const returning = ref<number>()
const reason = ref('')
function state(row: HeadquartersMaterialItem) {
    if (!row.file) return '缺件'
    if (row.file.reviewStatus === 'ACCEPTED') return '已核对'
    return row.file.reviewStatus === 'RETURNED' ? '已退回' : '待内部核对'
}
async function load(id: number) {
    const result = await headquartersApi.materials(id)
    if (props.id === id && visible.value) data.value = result
}
watch(
    [visible, () => props.id],
    ([open, id]) => {
        data.value = undefined
        name.value = ''
        required.value = true
        responsibleId.value = undefined
        returning.value = undefined
        if (open && id)
            void load(id).catch(() => {
                /* 请求层已提示 */
            })
    },
    { immediate: true },
)
async function add() {
    const id = props.id
    if (!id || busy.value) return
    if (!responsibleId.value || !name.value.trim())
        return ElMessage.warning('请填写材料名称并指定责任人')
    busy.value = true
    try {
        await headquartersApi.addMaterial(id, {
            name: name.value.trim(),
            required: required.value,
            responsibleId: responsibleId.value,
        })
        name.value = ''
        await load(id)
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
    }
}
async function upload(row: HeadquartersMaterialItem, event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    const id = props.id
    if (!file || !id || busy.value || !row.canUpload) return
    busy.value = true
    try {
        await headquartersApi.uploadMaterial(id, row.id, file)
        await load(id)
    } catch {
        /* 请求层已提示 */
    } finally {
        busy.value = false
        input.value = ''
    }
}
async function download(row: HeadquartersMaterialItem) {
    if (!props.id || !row.file) return
    try {
        const blob = await headquartersApi.downloadMaterial(props.id, row.id)
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = row.file.name
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
        /* 请求层已提示 */
    }
}
function startReturn(row: HeadquartersMaterialItem) {
    returning.value = row.id
    reason.value = ''
}
async function check(row: HeadquartersMaterialItem, decision: 'ACCEPTED' | 'RETURNED') {
    const id = props.id
    if (!id || !row.file || busy.value) return
    if (decision === 'RETURNED' && !reason.value.trim())
        return ElMessage.warning('请填写材料退回原因')
    busy.value = true
    try {
        await headquartersApi.checkMaterial(id, row.id, {
            revision: row.file.revision,
            decision,
            reason: decision === 'RETURNED' ? reason.value.trim() : undefined,
        })
        returning.value = undefined
        await load(id)
    } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 409) {
            returning.value = undefined
            data.value = undefined
            await load(id).catch(() => {})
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
        title="内部材料核对"
        width="min(760px, 94vw)"
    >
        <template v-if="data">
            <el-form v-if="data.canManage" label-position="top" @submit.prevent="add">
                <el-form-item label="材料名称">
                    <el-input v-model="name" maxlength="150" />
                </el-form-item>
                <el-form-item label="责任人">
                    <el-select v-model="responsibleId" placeholder="选择项目责任人">
                        <el-option
                            v-for="item in data.candidates"
                            :key="item.id"
                            :value="item.id"
                            :label="item.name"
                        />
                    </el-select>
                </el-form-item>
                <el-checkbox v-model="required">结项必需材料</el-checkbox>
                <el-button
                    type="primary"
                    native-type="submit"
                    :loading="busy"
                    :disabled="!responsibleId || !name.trim()"
                >
                    添加材料
                </el-button>
            </el-form>
            <el-empty v-if="!data.rows.length" description="暂无可见材料" />
            <section v-for="row in data.rows" :key="row.id">
                <h3>{{ row.name }} · {{ state(row) }}</h3>
                <p>{{ row.required ? '必需' : '可选' }} · 责任人：{{ row.responsibleName }}</p>
                <p v-if="row.file?.checkedAt">
                    核对：{{ row.file.checkedByName ?? '—' }} ·
                    {{ new Date(row.file.checkedAt).toLocaleString() }}
                </p>
                <p v-if="row.file?.reviewReason">说明：{{ row.file.reviewReason }}</p>
                <el-button v-if="row.file" link @click="download(row)">
                    下载 {{ row.file.name }}
                </el-button>
                <label v-if="row.canUpload">
                    <span>{{ row.file ? '上传新版本' : '上传材料' }}：</span>
                    <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                        :disabled="busy"
                        @change="upload(row, $event)"
                    />
                </label>
                <template v-if="data.canCheck && row.file && !row.file.reviewStatus">
                    <el-button type="primary" :loading="busy" @click="check(row, 'ACCEPTED')">
                        通过核对
                    </el-button>
                    <el-button :disabled="busy" @click="startReturn(row)">退回材料</el-button>
                </template>
                <el-form
                    v-if="returning === row.id"
                    label-position="top"
                    @submit.prevent="check(row, 'RETURNED')"
                >
                    <el-form-item label="退回原因">
                        <el-input v-model="reason" maxlength="500" type="textarea" />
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
        </template>
    </HeadquartersSurface>
</template>
