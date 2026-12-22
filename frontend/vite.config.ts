import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

import { existsSync, readdirSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

// 按需导入发生在依赖扫描之后，提前收集样式入口，避免首次进入页面触发重新预构建。
const components = new URL('./node_modules/element-plus/es/components/', import.meta.url)
const componentStyles = readdirSync(components)
    .filter((name) => existsSync(new URL(`${name}/style/css.mjs`, components)))
    .map((name) => `element-plus/es/components/${name}/style/css`)

export default defineConfig({
    optimizeDeps: {
        include: ['element-plus/es', ...componentStyles],
    },
    plugins: [
        vue(),
        AutoImport({
            resolvers: [ElementPlusResolver()],
            // 自动生成的声明文件统一放到 src/types，项目根目录保持干净
            dts: 'src/types/auto-imports.d.ts',
        }),
        Components({
            resolvers: [ElementPlusResolver()],
            dts: 'src/types/components.d.ts',
        }),
    ],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
    preview: {
        port: 6175,
    },
    server: {
        port: 6173,
        proxy: {
            // 开发时把 /api 转发到后端，避免跨域；mocked 模式下这条用不到
            '/api': {
                target: 'http://127.0.0.1:6174',
                changeOrigin: true,
            },
        },
    },
})
