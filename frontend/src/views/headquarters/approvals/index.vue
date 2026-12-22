<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import 'element-plus/es/components/message-box/style/css'
import PageHeader from '@/components/PageHeader.vue'
import { useUserStore } from '@/stores/user'
import { useMock } from '@/api/config'
import HeadquartersApprovalInbox from './components/HeadquartersApprovalInbox.vue'
import HeadquartersOutcomeReviewInbox from './components/HeadquartersOutcomeReviewInbox.vue'
import HeadquartersChangesDialog from '../closure/components/HeadquartersChangesDialog.vue'
import HeadquartersDispositionDialog from '../closure/components/HeadquartersDispositionDialog.vue'
import HeadquartersReceiptReviewInbox from './components/HeadquartersReceiptReviewInbox.vue'
const route = useRoute(),
    store = useUserStore()
const has = (code: string) => store.hasPermission('headquarters:project:' + code)
const options = computed(() =>
    [
        { key: 'initiation', label: '立项审批', visible: has('approve') },
        { key: 'outcomes', label: '成果确认', visible: has('view') && has('outcome-review') },
        { key: 'changes', label: '项目变更', visible: has('view') && has('change-review') },
        {
            key: 'closure',
            label: '结项验收',
            visible: has('view') && has('amount') && has('closure-review'),
        },
        { key: 'termination', label: '终止审批', visible: has('view') && has('terminate-review') },
        { key: 'receipts', label: '到账更正', visible: has('view') && has('receipt-review') },
    ].filter((o) => o.visible),
)
const selected = computed(
    () => options.value.find((o) => o.key === route.query.panel)?.key ?? options.value[0]?.key,
)
const revision = ref(0)
async function refresh() {
    try {
        await ElMessageBox.confirm('重新加载将放弃未保存的审批意见。', '刷新审批列表', {
            type: 'warning',
        })
        revision.value++
    } catch {
        /* 用户取消 */
    }
}
</script>
<template>
    <section>
        <PageHeader title="项目审批">
            <template #actions>
                <el-button v-if="options.length && !useMock" @click="refresh">刷新本区</el-button>
            </template>
        </PageHeader>
        <p class="hq-caption">按照实际分派处理申请；历史审批与项目业务资料独立保存。</p>
        <el-alert
            v-if="useMock"
            title="审批中心请切换真实接口模式使用。"
            type="info"
            :closable="false"
        />
        <el-alert
            v-else-if="!options.length"
            title="当前账号没有总部审批权限。"
            type="warning"
            :closable="false"
        />
        <template v-else>
            <nav class="hq-approval-nav" aria-label="审批类型">
                <router-link
                    v-for="item in options"
                    :key="item.key"
                    :class="{ selected: selected === item.key }"
                    :aria-current="selected === item.key ? 'page' : undefined"
                    :to="{ path: '/headquarters/approvals', query: { panel: item.key } }"
                >
                    {{ item.label }}
                </router-link>
            </nav>
            <div :key="revision">
                <HeadquartersApprovalInbox
                    v-if="selected === 'initiation'"
                    :model-value="true"
                    inline
                />
                <HeadquartersOutcomeReviewInbox
                    v-else-if="selected === 'outcomes'"
                    :model-value="true"
                    inline
                />
                <HeadquartersChangesDialog
                    v-else-if="selected === 'changes'"
                    :model-value="true"
                    inline
                    reviewing
                />
                <HeadquartersDispositionDialog
                    v-else-if="selected === 'closure'"
                    :model-value="true"
                    inline
                    reviewing="CLOSURE"
                />
                <HeadquartersDispositionDialog
                    v-else-if="selected === 'termination'"
                    :model-value="true"
                    inline
                    reviewing="TERMINATION"
                />
                <HeadquartersReceiptReviewInbox
                    v-else-if="selected === 'receipts'"
                    :model-value="true"
                    inline
                />
            </div>
        </template>
    </section>
</template>
<style scoped>
.hq-caption {
    color: var(--el-text-color-secondary);
    margin: 0 0 16px;
}
.hq-approval-nav {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
}
.hq-approval-nav a {
    padding: 9px 14px;
    min-height: 36px;
    box-sizing: border-box;
    color: var(--el-text-color-regular);
    text-decoration: none;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-light);
    border-radius: 6px;
}
.hq-approval-nav a.selected {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
    font-weight: 600;
}
.hq-approval-nav a:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
}
</style>
