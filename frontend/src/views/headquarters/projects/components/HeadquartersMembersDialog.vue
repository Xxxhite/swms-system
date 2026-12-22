<script setup lang="ts">
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import { headquartersApi, type HeadquartersMembers } from '@/api/modules/headquarters/projects'

const props = defineProps<{ inline?: boolean; id: number | undefined }>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ saved: [] }>()
const roster = ref<HeadquartersMembers>()
const managerId = ref<number | null>(null)
const signerId = ref<number | null>(null)
const memberIds = ref<number[]>([])
const supervisorIds = ref<number[]>([])
const loading = ref(false)
const saving = ref(false)
const error = ref('')

watch(
    [visible, () => props.id],
    async ([open, id]) => {
        if (!open || !id) return
        roster.value = undefined
        loading.value = true
        error.value = ''
        try {
            const result = await headquartersApi.members(id)
            if (!visible.value || props.id !== id) return
            roster.value = result
            managerId.value = result.managerId
            signerId.value = result.signerId
            memberIds.value = result.members.filter((m) => m.role === 'MEMBER').map((m) => m.userId)
            supervisorIds.value = result.members
                .filter((m) => m.role === 'SUPERVISOR')
                .map((m) => m.userId)
        } catch {
            /* 请求层已提示 */
        } finally {
            if (props.id === id) loading.value = false
        }
    },
    { immediate: true },
)

async function save() {
    if (!roster.value || saving.value) return
    if (supervisorIds.value.some((id) => memberIds.value.includes(id))) {
        error.value = '同一个人只能承担一项成员职责'
        return
    }
    error.value = ''
    saving.value = true
    try {
        await headquartersApi.updateMembers(roster.value.id, {
            version: roster.value.version,
            managerId: managerId.value ?? null,
            signerId: signerId.value ?? null,
            members: [
                ...memberIds.value.map((userId) => ({ userId, role: 'MEMBER' as const })),
                ...supervisorIds.value.map((userId) => ({ userId, role: 'SUPERVISOR' as const })),
            ],
        })
        ElMessage.success('项目分工已保存')
        visible.value = false
        emit('saved')
    } catch {
        /* 保留表单，错误由请求层显示 */
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        title="项目成员与分工"
        width="min(540px, calc(100vw - 32px))"
        :close-on-click-modal="!saving"
    >
        <el-form
            v-loading="loading"
            label-position="top"
            :disabled="saving || !roster"
            @submit.prevent="save"
        >
            <el-form-item label="项目经理">
                <el-select v-model="managerId" filterable clearable placeholder="未设置">
                    <el-option
                        v-for="user in roster?.candidates"
                        :key="user.id"
                        :label="user.name"
                        :value="user.id"
                    />
                </el-select>
            </el-form-item>
            <el-form-item label="签单人">
                <el-select v-model="signerId" filterable clearable placeholder="未设置">
                    <el-option
                        v-for="user in roster?.candidates"
                        :key="user.id"
                        :label="user.name"
                        :value="user.id"
                    />
                </el-select>
            </el-form-item>
            <el-form-item label="执行成员">
                <el-select v-model="memberIds" multiple filterable clearable placeholder="未设置">
                    <el-option
                        v-for="user in roster?.candidates"
                        :key="user.id"
                        :label="user.name"
                        :value="user.id"
                    />
                </el-select>
            </el-form-item>
            <el-form-item label="督导" :error="error">
                <el-select
                    v-model="supervisorIds"
                    multiple
                    filterable
                    clearable
                    placeholder="未设置"
                >
                    <el-option
                        v-for="user in roster?.candidates.filter((user) => user.isSupervisor)"
                        :key="user.id"
                        :label="user.name"
                        :value="user.id"
                    />
                </el-select>
            </el-form-item>
            <el-button :disabled="!roster" :loading="saving" type="primary" native-type="submit">
                保存分工
            </el-button>
        </el-form>
    </HeadquartersSurface>
</template>
