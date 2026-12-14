<script setup lang="ts">
import type { MenuNode } from '@/router/routes'

defineOptions({ name: 'ShortcutItem' })
defineProps<{ node: MenuNode }>()
</script>

<template>
    <div v-if="node.children?.length" class="shortcut-group">
        <p class="shortcut-group__title">
            <el-icon v-if="node.icon"><component :is="node.icon" /></el-icon>
            {{ node.title }}
        </p>
        <div class="shortcut-group__items">
            <shortcut-item v-for="child in node.children" :key="child.path" :node="child" />
        </div>
    </div>
    <router-link v-else :to="node.path" class="shortcut-link">
        <span>
            <el-icon v-if="node.icon"><component :is="node.icon" /></el-icon>
            {{ node.title }}
        </span>
        <span aria-hidden="true">→</span>
    </router-link>
</template>

<style scoped>
.shortcut-group {
    grid-column: 1 / -1;
}
.shortcut-group__title {
    margin: 4px 0 10px;
    color: var(--el-text-color-regular);
    font-weight: 600;
}
.shortcut-group__items {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px;
}
.shortcut-link {
    display: flex;
    align-items: center;
    transition:
        background-color 0.18s,
        border-color 0.18s;
    gap: 12px;
    padding: 12px 14px;
    border: 1px solid var(--el-border-color);
    border-radius: 6px;
    color: var(--el-text-color-primary);
    text-decoration: none;
    background: var(--el-bg-color);
}
.shortcut-link:hover {
    color: var(--el-color-primary);
    border-color: var(--el-color-primary-light-5);
    background: var(--el-color-primary-light-9);
}
.shortcut-link:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
}
.shortcut-link .el-icon {
    color: var(--el-color-primary);
    font-size: var(--swms-font-size-section);
}
.shortcut-link span:last-child {
    margin-left: auto;
}
</style>
