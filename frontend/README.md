# 前端

Vue 3 + TypeScript + Vite，使用 Element Plus、Pinia 和 Vue Router。

## 开发

运行环境为 Bun 和 Node.js。

在 `frontend/` 目录执行：

```bash
bun install
```

复制 `.env.example` 为本地 `.env`，再启动：

```bash
bun run dev
```

默认地址为 `http://127.0.0.1:6173/#/dashboard`。构建后运行 `bun run preview`，默认预览端口为 `6175`。

- 默认通过真实接口访问后端；`VITE_API_BASE_URL=/api`，开发代理指向 `http://127.0.0.1:6174`。
- 登录页快捷填入虚构初始化账号，密码为 `12345678`；如需隐藏快捷入口，将 `VITE_ENABLE_TEST_ACCOUNT_PICKER=false`。
- 需要重建本机虚构数据库时，在 `backend/` 按其说明运行 `bun run db:reset`，前端不另维护模拟数据。
- 环境变量在构建时生效；修改本地配置后重启开发服务。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `bun run check` | 类型、代码规范、格式及单元测试 |
| `bun run build` | 类型检查并生成 `dist/` |
| `bun run preview` | 预览构建产物 |

## 项目树

```text
frontend/
├── public/                      静态资源
├── src/
│   ├── App.vue                  全局组件配置
│   ├── main.ts                  应用入口
│   ├── api/
│   │   ├── modules/
│   │   │   ├── headquarters/    总部项目、审批与分析 API
│   │   │   ├── service/         服务业务 API
│   │   │   │   ├── contract-package.ts、contract-package-types.ts  合同包、指标及配置
│   │   │   │   ├── service-task.ts、service-task-types.ts          服务任务及相关类型
│   │   │   │   ├── service-record.ts、service-record-types.ts      服务档案、审批及统计类型
│   │   │   │   ├── management-followup.ts、management-followup-types.ts  管理跟进
│   │   │   │   ├── management-report-types.ts  管理报表及工作台类型
│   │   │   │   └── *.ts         阶段计划、档案审批、执行登记、成果与反馈等 API
│   │   │   ├── audit-log.ts      操作日志 API
│   │   │   ├── resource/        资源及合作 API
│   │   │   ├── region/          地区 API 与类型
│   │   │   └── *.ts            身份、认证、分析、知识等其他 API
│   │   └── permissions.ts      权限码
│   ├── views/
│   │   ├── headquarters/
│   │   │   ├── projects/        台账、项目详情与项目组件
│   │   │   ├── approvals/       总部审批及队列
│   │   │   ├── delivery/        计划与成果
│   │   │   ├── closure/         履约与结项
│   │   │   ├── finance/         应收与回款
│   │   │   └── components/      总部跨分区共享组件
│   │   ├── service/
│   │   │   ├── contract-package/  合同包与指标
│   │   │   ├── plans/           阶段计划
│   │   │   ├── service-task/    服务任务、执行登记、异常
│   │   │   ├── service-record/  服务档案
│   │   │   ├── approvals/       档案审批
│   │   │   ├── monitor/         指标监测
│   │   │   └── management-followup/  管理跟进
│   │   ├── system/
│   │   │   ├── organizations/   组织
│   │   │   ├── users/           人员
│   │   │   ├── registrations/   注册审核
│   │   │   ├── personnel/       人员／注册共享工作区
│   │   │   ├── roles/           角色权限
│   │   │   ├── audit-log/       操作日志
│   │   │   └── shared.ts        系统共享约定
│   │   ├── analysis/            数据分析
│   │   ├── resource/            资源管理
│   │   ├── knowledge/           知识管理
│   │   ├── dashboard/           工作台
│   │   ├── login/、register/    登录与注册
│   │   ├── account-status/、profile/  账号状态与本人资料
│   │   ├── participation/       公开参与确认
│   │   └── error/               错误页
│   ├── components/              跨业务通用组件
│   ├── composables/、constants/、utils/  共用逻辑、常量与工具
│   ├── layouts/、styles/        布局与样式
│   ├── router/、stores/         路由与状态
│   └── types/                   类型及自动生成声明
├── tests/                       前端自动化测试
├── package.json
├── bun.lock
└── vite.config.ts
```

页面专属组件放在相应业务目录下的 `components/`，只有多个业务共同使用的组件才提升到公共目录。接口及专属类型同样按领域维护。实体的详情、编辑和审批复用原业务数据与规则；源码目录使用统一业务命名（`contract-package`、`headquarters`、`service-record`、`service-task`、`management-followup`、`audit-log`、`knowledge`、`resource`）；已有 URL、API 请求路径和权限码保持不变。

| 页面入口 | 源码目录（相对 src/views） |
| --- | --- |
| `/headquarters/projects` 与 `/headquarters/projects/:id/:section` | `headquarters/projects/` |
| `/headquarters/approvals` | `headquarters/approvals/` |
| `/headquarters/delivery`、`/headquarters/closure`、`/headquarters/finance` | 同名 headquarters 子目录 |
| `/service/contract-package-projects` 及详情 | `service/contract-package/` |
| `/service/plans` | `service/plans/` |
| `/activity` 及详情、异常入口 | `service/service-task/` |
| `/service/records` | `service/service-record/` |
| `/service/approvals`、`/service/monitor` | 同名 service 子目录 |
| `/service/management-followups` | `service/management-followup/` |
| `/system/users`、`/system/registrations` | 独立入口，共用 `system/personnel/` |
| `/system/logs` | `system/audit-log/` |

旧 `/project` 为总部台账兼容地址，`/project/:id` 保留合同包详情兼容重定向；旧现场任务入口仍兼容。使用的实际 URL 及菜单权限以 `src/router/routes.ts` 为准。

## 源码

`src/views/` 为业务页面，`components/` 为公共组件，`layouts/` 为布局；`api/` 维护真实接口、业务类型及请求层，`router/`、`stores/` 管理导航和会话，`tests/` 保存自动化测试。

菜单与权限入口集中在 `src/router/routes.ts`、`src/api/permissions.ts`。Element Plus 按需导入，统一配置在 `src/App.vue`，主题变量在 `src/styles/theme.css`。`src/types/` 中的组件／自动导入声明由插件生成。

后端配置见 [后端说明](../backend/README.md)，项目概览见[根目录说明](../README.md)。
