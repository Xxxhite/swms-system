<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useViewport } from '@/composables/useViewport'
defineOptions({ inheritAttrs: false })
defineProps<{ regional?: boolean }>()
const expanded = ref(false)
const { isMobile } = useViewport()

const panel = ref<HTMLElement>()
const extraCount = ref(0)
let observer: MutationObserver | undefined
onMounted(() => {
    const form = panel.value?.querySelector('form')
    if (!form) return
    // 最后一项是操作组。任务视图切换时条件数量也会改变。
    function countFields() {
        extraCount.value = Math.max(0, (form?.children.length ?? 0) - 5)
    }
    countFields()
    observer = new MutationObserver(countFields)
    observer.observe(form, { childList: true })
})
onBeforeUnmount(() => observer?.disconnect())
</script>
<template>
    <div
        ref="panel"
        class="filter-panel"
        :class="{ 'is-collapsed': !expanded, 'filter-panel--regional': regional }"
    >
        <el-button
            v-if="isMobile"
            class="filter-panel__toggle"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
        >
            {{ expanded ? '收起筛选' : '展开全部筛选' }}
        </el-button>
        <el-form v-bind="$attrs" class="filter-form"><slot /></el-form>
        <el-button
            v-if="!isMobile && extraCount"
            class="more-filters"
            link
            type="primary"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
        >
            {{ expanded ? '收起筛选' : `展开更多筛选（${extraCount}）` }}
        </el-button>
    </div>
</template>
<style scoped>
.more-filters {
    display: flex;
    margin: -12px 0 8px auto;
    font-size: var(--swms-font-size-caption);
}
</style>
