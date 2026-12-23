<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import QRCode from 'qrcode'
import { executionApi } from '@/api/modules/service/execution'
import type { ExecutionDetail, Roster } from '@/api/modules/service/execution-types'
import { formatDateTime } from '@/utils/dateTime'

const props = defineProps<{ detail: ExecutionDetail; refresh: () => Promise<void> }>()
const busy = defineModel<boolean>('busy', { required: true })
const issued = ref<{ id: number; link: string; qr: string; expiresAt: string; name: string }>(),
    credentialOpen = ref(false)
const issueRequests = new Map<
    number,
    {
        sourceVersion: number
        requestKey: string
        rosterId: number
        purpose: 'COLLECTIVE' | 'HOME_CONFIRM'
    }
>()
async function issue(r: Roster) {
    if (busy.value) return
    busy.value = true
    try {
        const input = issueRequests.get(r.id) ?? {
            sourceVersion: props.detail.sourceVersion,
            requestKey: crypto.randomUUID(),
            rosterId: r.id,
            purpose:
                props.detail.task.form === 'HOME_VISIT'
                    ? ('HOME_CONFIRM' as const)
                    : ('COLLECTIVE' as const),
        }
        issueRequests.set(r.id, input)
        const result = await executionApi.issue(props.detail.taskId, input)
        const link =
            window.location.origin +
            window.location.pathname +
            '#/participation?token=' +
            encodeURIComponent(result.token)
        issued.value = {
            id: result.id,
            link,
            qr: await QRCode.toDataURL(link, { width: 280, margin: 2 }),
            expiresAt: result.expiresAt,
            name: r.person.name,
        }
        issueRequests.delete(r.id)
        credentialOpen.value = true
    } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 409) {
            issueRequests.delete(r.id)
            await props.refresh()
        }
    } finally {
        busy.value = false
    }
}
async function revoke() {
    if (!issued.value) return
    busy.value = true
    try {
        await executionApi.revoke(props.detail.taskId, issued.value.id, '工作人员撤销本次参与卡')
        credentialOpen.value = false
        issued.value = undefined
        ElMessage.success('参与卡已撤销')
    } catch {
        /* 请求层提示 */
    } finally {
        busy.value = false
    }
}
async function copyLink() {
    if (!issued.value) return
    try {
        await navigator.clipboard.writeText(issued.value.link)
        ElMessage.success('链接已复制')
    } catch {
        ElMessage.info('可选择下方链接后手动复制')
    }
}
defineExpose({ issue })
</script>
<template>
    <el-dialog
        v-model="credentialOpen"
        title="个人参与卡"
        width="min(440px, calc(100vw - 24px))"
        @closed="issued = undefined"
    >
        <template v-if="issued">
            <p>{{ issued.name }} · 有效至 {{ formatDateTime(issued.expiresAt) }}</p>
            <img :src="issued.qr" alt="本次个人参与确认二维码" class="execution-panel__qr" />
            <el-input :model-value="issued.link" readonly aria-label="个人参与链接" />
            <p class="execution-panel__hint">
                本人或家属打开参与卡确认本次服务；重新发放、结束或中止会使旧卡失效。
            </p>
        </template>
        <template #footer>
            <el-button @click="copyLink">复制链接</el-button>
            <el-button type="danger" plain :loading="busy" @click="revoke">撤销参与卡</el-button>
        </template>
    </el-dialog>
</template>
<style scoped>
.execution-panel__hint {
    color: var(--el-text-color-secondary);
    font-size: 14px;
}
.execution-panel__qr {
    display: block;
    max-width: 100%;
    margin: 16px auto;
}
</style>
