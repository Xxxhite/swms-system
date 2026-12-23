<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import { headquartersApi, type HeadquartersDraft } from '@/api/modules/headquarters/projects'
import { useUserStore } from '@/stores/user'
import RegionSelect from '@/components/RegionSelect.vue'

const emit = defineEmits<{ created: []; updated: [] }>()
const store = useUserStore()
const categories = { HEADQUARTERS: '总部', FUND: '基金' }
const canAmount = computed(() => store.hasPermission('headquarters:project:amount'))
const canChoosePartner = computed(() => store.hasPermission('resource:view'))
const partnerOptions = ref<{ id: number; name: string; region: string }[]>([])
const partnerLinked = ref(false)
const partnerId = ref<number>()
const partnerChange = ref<number | null>()
let partnerRequest = 0
async function loadPartners(keyword?: string) {
    if (!canChoosePartner.value) return
    const id = ++partnerRequest
    try {
        const list = await headquartersApi.partnerOptions(keyword)
        if (id === partnerRequest && dialog.value) partnerOptions.value = list
    } catch {
        /* 请求层提示 */
    }
}
function choosePartner(id: number) {
    const selected = partnerOptions.value.find((o) => o.id === id)
    if (!selected) return
    partnerChange.value = selected.id
    partnerId.value = selected.id
    partnerLinked.value = true
    draft.value.partnerNameSnapshot = selected.name
}
function detachPartner() {
    partnerId.value = undefined
    partnerLinked.value = false
    partnerChange.value = null
}
const blankDraft = (): HeadquartersDraft => ({
    name: '',
    category: 'HEADQUARTERS',
    signingEntity: '',
    partnerNameSnapshot: '',
    districtCode: null,
    startDate: null,
    endDate: null,
    purpose: '',
})
const draft = ref<HeadquartersDraft>(blankDraft())
const editing = ref<{ id: number; version: number }>()
const dialog = ref(false)
const saving = ref(false)
const opening = ref(false)
const draftError = ref('')

function newDraft() {
    editing.value = undefined
    draft.value = blankDraft()
    partnerLinked.value = false
    partnerId.value = undefined
    partnerChange.value = undefined
    partnerOptions.value = []
    partnerRequest++
    draftError.value = ''
    dialog.value = true
}

async function openDraft(id: number) {
    if (opening.value) return
    opening.value = true
    try {
        const {
            version,
            code: _code,
            id: projectId,
            partnerId: savedPartner,
            partnerLinked: linked,
            ...data
        } = await headquartersApi.draft(id)
        partnerLinked.value = linked
        partnerId.value = savedPartner ?? undefined
        partnerOptions.value =
            savedPartner && data.partnerNameSnapshot
                ? [{ id: savedPartner, name: data.partnerNameSnapshot, region: '' }]
                : []
        partnerChange.value = undefined
        partnerRequest++
        void _code
        editing.value = { id: projectId, version }
        draft.value = data
        draftError.value = ''
        dialog.value = true
    } catch {
        /* 请求层已提示 */
    } finally {
        opening.value = false
    }
}

async function saveDraft() {
    if (saving.value) return
    const { contractAmount, ...values } = draft.value
    const name = values.name.trim()
    if (!name) {
        draftError.value = '请输入项目名称'
        return
    }
    if (values.startDate && values.endDate && values.startDate > values.endDate) {
        draftError.value = '开始日期不能晚于结束日期'
        return
    }
    if (
        canAmount.value &&
        contractAmount &&
        !/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/.test(contractAmount)
    ) {
        draftError.value = '合同金额最多 12 位整数、2 位小数'
        return
    }
    const data: HeadquartersDraft = {
        ...values,
        name,
        ...(partnerChange.value === undefined ? {} : { partnerId: partnerChange.value }),
        districtCode: values.districtCode || null,
        startDate: values.startDate || null,
        endDate: values.endDate || null,
        ...(canAmount.value ? { contractAmount: contractAmount || null } : {}),
    }
    draftError.value = ''
    saving.value = true
    try {
        if (editing.value) {
            await headquartersApi.updateDraft(editing.value.id, {
                ...data,
                version: editing.value.version,
            })
            dialog.value = false
            emit('updated')
        } else {
            await headquartersApi.createDraft(data)
            dialog.value = false
            emit('created')
        }
        ElMessage.success('草稿已保存')
    } catch {
        /* 保存失败时保留原表单，错误由请求层提示 */
    } finally {
        saving.value = false
    }
}

defineExpose({ newDraft, openDraft, opening })
</script>
<template>
    <el-dialog
        v-model="dialog"
        :title="editing ? '编辑草稿' : '新建草稿'"
        width="min(560px, calc(100vw - 32px))"
        :close-on-click-modal="!saving"
        :close-on-press-escape="!saving"
        :show-close="!saving"
    >
        <el-form label-position="top" :disabled="saving" @submit.prevent>
            <el-alert
                v-if="draftError"
                :title="draftError"
                type="error"
                :closable="false"
                class="draft-error"
            />
            <el-form-item label="项目名称" required>
                <el-input v-model="draft.name" maxlength="150" />
            </el-form-item>
            <el-form-item label="分类" required>
                <el-select v-model="draft.category">
                    <el-option
                        v-for="(label, value) in categories"
                        :key="value"
                        :label="label"
                        :value="value"
                    />
                </el-select>
            </el-form-item>
            <el-form-item label="签约主体">
                <el-input v-model="draft.signingEntity" maxlength="150" />
            </el-form-item>
            <el-form-item v-if="canChoosePartner" label="从单位资源选择合作方">
                <el-select
                    :model-value="partnerId"
                    filterable
                    remote
                    :remote-method="loadPartners"
                    @visible-change="
                        (open) => {
                            if (open) void loadPartners()
                        }
                    "
                    @change="choosePartner"
                    placeholder="可选：搜索已授权单位"
                >
                    <el-option
                        v-for="item in partnerOptions"
                        :key="item.id"
                        :value="item.id"
                        :label="item.region ? item.name + ' · ' + item.region : item.name"
                    />
                </el-select>
                <el-button v-if="partnerLinked" link @click="detachPartner">改为手填</el-button>
            </el-form-item>
            <el-form-item :label="partnerLinked ? '合作方名称快照' : '合作方名称'">
                <el-input
                    v-model="draft.partnerNameSnapshot"
                    maxlength="150"
                    :readonly="partnerLinked"
                />
            </el-form-item>
            <el-form-item label="服务区县">
                <RegionSelect v-model="draft.districtCode" terminal :disabled="saving" />
            </el-form-item>
            <el-form-item label="服务开始日期">
                <el-date-picker v-model="draft.startDate" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item label="服务结束日期">
                <el-date-picker v-model="draft.endDate" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item v-if="canAmount" label="合同金额（元）">
                <el-input v-model="draft.contractAmount" inputmode="decimal" maxlength="15" />
            </el-form-item>
            <el-form-item label="需求与目标">
                <el-input v-model="draft.purpose" type="textarea" maxlength="4000" />
            </el-form-item>
            <div class="draft-actions">
                <el-button :disabled="saving" @click="dialog = false">取消</el-button>
                <el-button type="primary" @click="saveDraft" :loading="saving">保存草稿</el-button>
            </div>
        </el-form>
    </el-dialog>
</template>
<style scoped>
.draft-error {
    margin-bottom: 12px;
}
.draft-actions {
    display: flex;
    justify-content: flex-end;
}
</style>
