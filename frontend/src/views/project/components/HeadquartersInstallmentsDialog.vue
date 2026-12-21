<script setup lang="ts">
import { ref, watch } from 'vue'
import {
    headquartersApi,
    type HeadquartersInstallmentInput,
    type HeadquartersInstallments,
} from '@/api/modules/headquarters'
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ id?: number }>()
const emit = defineEmits<{ changed: [] }>()
import HeadquartersReceipts from './HeadquartersReceipts.vue'
const state = ref<HeadquartersInstallments>()
const rows = ref<HeadquartersInstallmentInput[]>([])
const busy = ref(false)
async function load(id: number) {
    const updated = await headquartersApi.installments(id)
    if (!visible.value || props.id !== id) return
    state.value = updated
    rows.value = updated.rows.map(({ id, name, amount, dueDate, condition, isTail }) => ({
        id,
        name,
        amount,
        dueDate,
        condition: condition ?? '',
        isTail,
    }))
}
watch([visible, () => props.id], ([open, id]) => {
    state.value = undefined
    rows.value = []
    if (open && id)
        void load(id).catch(() => {
            /* 请求层已提示 */
        })
})
function append() {
    if (rows.value.length < 60)
        rows.value.push({
            id: null,
            name: '',
            amount: '',
            dueDate: null,
            condition: '',
            isTail: false,
        })
}
async function save() {
    const id = props.id
    if (!id || !state.value?.canEdit || busy.value) return
    busy.value = true
    try {
        await headquartersApi.saveInstallments(id, {
            version: state.value.version,
            rows: rows.value.map((row) => ({
                ...row,
                name: row.name.trim(),
                amount: row.amount.trim(),
                dueDate: row.dueDate || null,
                condition: row.condition?.trim(),
            })),
        })
        await load(id)
        emit('changed')
    } catch {
        /* 保留待调整表单 */
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <el-dialog v-model="visible" title="应收分期" width="min(760px, 94vw)">
        <template v-if="state">
            <p>
                合同初始应收：{{ state.initialReceivable ?? '未配置' }} · 有效应收：{{
                    state.receivable ?? '未配置'
                }}
                · 已保存分期合计：{{ state.total }}
            </p>
            <p>
                已收：{{ state.paid }} · 应收差额：{{ state.balance }}
                <span v-if="state.overpaid">· 超收差异待核对</span>
            </p>
            <p>分期合计须等于合同应收。没有约定日期时需注明支付条件，保留为待定，不记作逾期。</p>
            <el-form v-if="state.canEdit" label-position="top" @submit.prevent="save">
                <section v-for="(row, index) in rows" :key="row.id ?? 'new-' + index">
                    <h3>期次 {{ index + 1 }}</h3>
                    <el-form-item label="期次名称">
                        <el-input v-model="row.name" maxlength="150" />
                    </el-form-item>
                    <el-form-item label="约定金额">
                        <el-input v-model="row.amount" inputmode="decimal" maxlength="15" />
                    </el-form-item>
                    <el-form-item label="约定日期（可留空）">
                        <el-input v-model="row.dueDate" type="date" />
                    </el-form-item>
                    <el-form-item label="支付条件（无日期时必填）">
                        <el-input v-model="row.condition" maxlength="500" />
                    </el-form-item>
                    <el-checkbox v-model="row.isTail">尾款</el-checkbox>
                    <el-button link @click="rows.splice(index, 1)">移除期次</el-button>
                </section>
                <el-button :disabled="rows.length >= 60" @click="append">添加期次</el-button>
                <el-button type="primary" native-type="submit" :loading="busy">保存分期</el-button>
            </el-form>
            <template v-else>
                <el-empty v-if="!state.rows.length" description="尚无有效分期" />
                <ul v-else>
                    <li v-for="row in state.rows" :key="row.id">
                        <strong>{{ row.name }}</strong>
                        · {{ row.amount }} · {{ row.dueDate ?? '日期待定' }}
                        <span v-if="row.isTail">· 尾款</span>
                        <p v-if="row.condition">{{ row.condition }}</p>
                    </li>
                </ul>
            </template>
        </template>
        <HeadquartersReceipts
            v-if="visible && id && state?.rows.length"
            :key="id"
            :id="id"
            :state="state"
            @changed="load(id)"
        />
    </el-dialog>
</template>
