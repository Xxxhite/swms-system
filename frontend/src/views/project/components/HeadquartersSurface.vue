<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ inline?: boolean; title: string }>(), { inline: false })
const visible = defineModel<boolean>({ default: false })
</script>
<template>
    <el-card v-if="props.inline" class="hq-inline-surface">
        <template #header>
            <h2 class="hq-surface-title">{{ props.title }}</h2>
        </template>
        <slot />
    </el-card>
    <el-dialog v-else v-model="visible" :title="props.title" v-bind="$attrs">
        <slot />
    </el-dialog>
</template>
<style scoped>
.hq-inline-surface {
    min-width: 0;
}
.hq-surface-title {
    font-size: 16px;
    margin: 0;
    font-weight: 600;
}
</style>
