<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'
import type { ReportKind } from '@/api/modules/service/management-report-types'
import { reportLabels } from '@/api/modules/service/management-report-types'
import HeadquartersDistribution from './components/HeadquartersDistribution.vue'
import QualityReport from './components/QualityReport.vue'
import ReportView from './components/ReportView.vue'
const store = useUserStore()
const kinds = computed(
    () =>
        Object.entries(reportLabels).filter(
            ([kind]) =>
                kind === 'progress' ||
                (kind === 'tasks' && store.hasPermission('activity:view')) ||
                (kind === 'approvals' &&
                    (store.hasPermission('service:monthly:view') ||
                        store.hasPermission('service:monthly:approve'))) ||
                (kind === 'resources' && store.hasPermission('resource:view')),
        ) as [ReportKind, string][],
)
const route = useRoute()
const active = ref<ReportKind | 'quality' | 'headquarters'>(
    route.query.section === 'followups' && store.hasPermission('headquarters:project:view')
        ? 'headquarters'
        : 'progress',
)
</script>
<template>
    <PageHeader title="数据分析" description="按业务专题查看正式统计、明细与风险跟进。" />
    <el-card>
        <template v-if="store.hasPermission('analysis:report:view')">
            <label class="analysis-mobile-topic">
                <span>分析专题</span>
                <select v-model="active" aria-label="分析专题">
                    <option v-for="[kind, title] in kinds" :key="kind" :value="kind">
                        {{ title }}
                    </option>
                    <option
                        v-if="
                            store.hasPermission('service:feedback:view') ||
                            store.hasPermission('resource:view')
                        "
                        value="quality"
                    >
                        质量反馈
                    </option>
                    <option
                        v-if="store.hasPermission('headquarters:project:view')"
                        value="headquarters"
                    >
                        总部项目分析
                    </option>
                </select>
            </label>
            <el-tabs v-model="active" class="analysis-tabs">
                <el-tab-pane
                    v-for="[kind, title] in kinds"
                    :key="kind"
                    :label="title"
                    :name="kind"
                />
                <el-tab-pane
                    v-if="
                        store.hasPermission('service:feedback:view') ||
                        store.hasPermission('resource:view')
                    "
                    label="质量反馈"
                    name="quality"
                />
                <el-tab-pane
                    v-if="store.hasPermission('headquarters:project:view')"
                    label="总部项目分析"
                    name="headquarters"
                />
            </el-tabs>
            <HeadquartersDistribution v-if="active === 'headquarters'" />
            <QualityReport v-else-if="active === 'quality'" />
            <ReportView v-else :key="active" :kind="active" />
        </template>
        <el-empty v-else description="暂无分析查询权限" />
    </el-card>
</template>

<style scoped>
.analysis-mobile-topic {
    display: none;
}
@media (max-width: 767px) {
    .analysis-tabs {
        display: none;
    }
    .analysis-mobile-topic {
        display: grid;
        gap: 4px;
        margin-bottom: 14px;
        color: var(--el-text-color-secondary);
        font-size: 13px;
    }
    .analysis-mobile-topic select {
        width: 100%;
        min-height: 44px;
        padding: 0 8px;
        border: 1px solid #aacfc3;
        border-radius: 8px;
        background: #eaf5ef;
        color: #164e44;
        font: inherit;
        font-weight: 650;
    }
}
</style>
