<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
</script>
<template>
    <header class="page-header">
        <div>
            <h1>{{ title }}</h1>
            <p v-if="description">{{ description }}</p>
        </div>
        <div v-if="$slots.actions" class="page-actions"><slot name="actions" /></div>
    </header>
</template>
<style scoped>
header {
    margin-bottom: var(--swms-space-3);
}
h1 {
    margin: 0;
    font-size: var(--swms-font-size-page);
    font-weight: 600;
    line-height: 1.4;
}
p {
    margin: 4px 0 0;
    color: var(--el-text-color-secondary);
    font-size: var(--swms-font-size-caption);
    line-height: 1.5;
}
</style>
