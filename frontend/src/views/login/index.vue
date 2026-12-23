<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import 'element-plus/es/components/message/style/css'

import { isTestDeployment, showTestAccounts, useMock } from '@/api/config'
import type { LoginPayload } from '@/api/types'
import { useUserStore } from '@/stores/user'
import TestAccountPicker from './components/TestAccountPicker.vue'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()

const formRef = ref<FormInstance>()
const submitting = ref(false)

const form = reactive({
    username: useMock ? 'admin' : '',
    password: useMock ? '123456' : '',
})

const rules: FormRules = {
    username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
    password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

/** 快捷操作只回填表单并清除旧校验提示，由用户手动提交登录。 */
function fillTestAccount(account: LoginPayload) {
    if (submitting.value) return
    Object.assign(form, account)
    formRef.value?.clearValidate()
}

/** 校验表单并登录，受限账号进入审核页，启用账号恢复合法站内目标或工作台。 */
async function submit(): Promise<void> {
    if (submitting.value) return
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) return

    submitting.value = true
    try {
        await userStore.login({ username: form.username, password: form.password })
        ElMessage.closeAll()
        const target = typeof route.query.redirect === 'string' ? route.query.redirect : ''
        const redirect = userStore.restricted
            ? '/account-status'
            : target.startsWith('/') &&
                !target.startsWith('//') &&
                !['/login', '/register', '/account-status'].includes(target.split('?')[0]!)
              ? target
              : '/dashboard'
        await router.replace(redirect)
        ElMessage.success('登录成功')
    } catch {
        // 失败提示由响应拦截器统一给出，这里不重复弹
    } finally {
        submitting.value = false
    }
}
</script>

<template>
    <div class="login">
        <section class="login__brand">
            <h1>温馨社工服务信息管理系统</h1>
            <p>连接团队、服务与资源，让每一次跟进都有记录。</p>
        </section>
        <el-card class="login__card">
            <div class="login__title">账号登录</div>
            <el-alert
                v-if="isTestDeployment"
                title="仅供测试：请勿输入真实账号或业务数据"
                type="warning"
                :closable="false"
                show-icon
            />

            <el-alert
                v-if="typeof route.query.reason === 'string'"
                :title="route.query.reason"
                type="info"
                :closable="false"
                show-icon
            />
            <el-form ref="formRef" :model="form" :rules="rules" size="large" @keyup.enter="submit">
                <el-form-item prop="username">
                    <el-input v-model="form.username" placeholder="账号" clearable />
                </el-form-item>
                <el-form-item prop="password">
                    <el-input
                        v-model="form.password"
                        type="password"
                        placeholder="密码"
                        show-password
                    />
                </el-form-item>
                <el-button
                    type="primary"
                    class="login__submit"
                    :loading="submitting"
                    @click="submit"
                >
                    登 录
                </el-button>
            </el-form>
            <p class="login__register"><router-link to="/register">员工注册</router-link></p>

            <TestAccountPicker
                v-if="showTestAccounts"
                :disabled="submitting"
                @select="fillTestAccount"
            />
        </el-card>
    </div>
</template>

<style scoped>
.login {
    display: grid;
    grid-template-columns: 46% minmax(0, 1fr);
    align-items: center;
    justify-items: center;
    min-height: 100dvh;
    background: var(--el-bg-color-page);
}
.login__brand {
    align-self: stretch;
    justify-self: stretch;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 10%;
    position: relative;
    isolation: isolate;
    overflow: hidden;
    color: var(--el-color-white);
    background: linear-gradient(
        145deg,
        var(--swms-sidebar-bg),
        var(--swms-sidebar-hover) 60%,
        var(--el-color-primary)
    );
}
.login__brand::before,
.login__brand::after {
    content: '';
    position: absolute;
    z-index: -1;
    width: 85%;
    aspect-ratio: 1;
    border-radius: 50%;
    border: 1px solid var(--swms-sidebar-active);
    opacity: 0.24;
    right: -26%;
    bottom: -22%;
    box-shadow:
        0 0 0 36px var(--swms-sidebar-selected),
        0 0 0 76px var(--swms-sidebar-selected);
}
.login__brand::after {
    left: -45%;
    top: -30%;
}
h1,
.login__title {
    margin: 0;
    font-size: var(--swms-font-size-page);
    font-weight: 600;
    line-height: 1.4;
}
h1::before {
    content: '';
    display: block;
    width: 40px;
    height: 4px;
    border-radius: var(--swms-radius-sm);
    background: var(--swms-sidebar-active);
    margin-bottom: 24px;
}
p {
    color: var(--swms-sidebar-text);
}
.login__card {
    width: min(420px, calc(100% - 32px));
    box-sizing: border-box;
    margin: 24px 0;
    --el-card-padding: var(--swms-space-5);
}
.login__title {
    margin-bottom: 24px;
}
.login :deep(.el-input__wrapper),
.login__submit {
    min-height: 44px;
    box-sizing: border-box;
}
.login__submit {
    width: 100%;
}
.login__register {
    text-align: center;
}
.login__register a {
    color: var(--el-color-primary);
}
@media (max-width: 1023px) {
    .login {
        grid-template-columns: minmax(0, 1fr);
        align-content: safe center;
    }
    .login__brand {
        padding: 32px 16px;
        text-align: center;
    }
    .login__brand p,
    h1::before {
        display: none;
    }
}
</style>
