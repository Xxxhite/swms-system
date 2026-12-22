<script setup lang="ts">
import HeadquartersSurface from '../../components/HeadquartersSurface.vue'
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import RegionSelect from '@/components/RegionSelect.vue'
import {
    headquartersApi,
    type HeadquartersDimensions,
    type HeadquartersDimensionOptions,
} from '@/api/modules/headquarters/projects'

const props = defineProps<{
    inline?: boolean
    id: number | undefined
    options: HeadquartersDimensionOptions
}>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ saved: [] }>()
const model = ref<HeadquartersDimensions>()
const loading = ref(false)
const saving = ref(false)

watch(
    [visible, () => props.id],
    async ([open, id]) => {
        if (!open || !id) return
        model.value = undefined
        loading.value = true
        try {
            const result = await headquartersApi.dimensions(id)
            if (visible.value && props.id === id) model.value = result
        } catch {
            /* 请求层已提示 */
        } finally {
            if (props.id === id) loading.value = false
        }
    },
    { immediate: true },
)

async function save() {
    if (!model.value || saving.value) return
    const { id, ...data } = model.value
    saving.value = true
    try {
        await headquartersApi.updateDimensions(id, {
            ...data,
            districtCode: data.districtCode || null,
            serviceFieldCode: data.serviceFieldCode || null,
        })
        visible.value = false
        ElMessage.success('项目维度已保存')
        emit('saved')
    } catch {
        /* 请求层提示；保留表单 */
    } finally {
        saving.value = false
    }
}
</script>

<template>
    <HeadquartersSurface
        :inline="props.inline"
        v-model="visible"
        title="地区与项目维度"
        width="min(540px, calc(100vw - 32px))"
        :close-on-click-modal="!saving"
    >
        <div v-loading="loading" class="dimension-form">
            <el-form v-if="model" label-position="top" :disabled="saving" @submit.prevent="save">
                <el-form-item label="服务区县">
                    <RegionSelect v-model="model.districtCode" terminal :disabled="saving" />
                </el-form-item>
                <el-form-item label="服务领域">
                    <el-select
                        v-model="model.serviceFieldCode"
                        filterable
                        clearable
                        placeholder="未设置"
                    >
                        <el-option
                            v-for="item in options.serviceFields"
                            :key="item.code"
                            :label="item.name"
                            :value="item.code"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item label="服务对象">
                    <el-select
                        v-model="model.objectCodes"
                        multiple
                        filterable
                        clearable
                        placeholder="未设置"
                    >
                        <el-option
                            v-for="item in options.objectTypes"
                            :key="item.code"
                            :label="item.name"
                            :value="item.code"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item label="品牌">
                    <el-select
                        v-model="model.brandCodes"
                        multiple
                        filterable
                        clearable
                        placeholder="未设置"
                    >
                        <el-option
                            v-for="item in options.brands"
                            :key="item.code"
                            :label="item.name"
                            :value="item.code"
                        />
                    </el-select>
                </el-form-item>
                <el-button :loading="saving" type="primary" native-type="submit">
                    保存维度
                </el-button>
            </el-form>
        </div>
    </HeadquartersSurface>
</template>

<style scoped>
.dimension-form {
    min-height: 80px;
}
</style>
