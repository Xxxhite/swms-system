/** 接口基础路径：开发时由 Vite 代理转发到真实后端。 */
export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api'

/** 虚构初始化账号快捷填入；需要时通过配置隐藏。 */
export const showTestAccounts = import.meta.env.VITE_ENABLE_TEST_ACCOUNT_PICKER !== 'false'
