# 温馨社工服务信息管理系统

面向社工机构的业务管理系统，支持合同包项目、阶段计划与服务任务、执行登记、档案审批、资源合作、管理分析、质量反馈、职责待办、总部项目履约及回款、知识资料确认与受控下载。

技术栈：Vue 3、TypeScript、Element Plus、Bun、Elysia、Drizzle ORM、MySQL。

## 目录

```text
frontend/    前端页面、接口客户端与测试
backend/     后端接口、数据库模型、正式迁移与测试
deploy/      Linux 部署说明与配置模板
```

各子项目的业务目录树见[前端](frontend/README.md#项目树)与[后端](backend/README.md#项目树)。

本地调研、设计和验收资料保存在不入库的 `.docs/`；上传附件保存在 `backend/storage/`。

## 业务主线

合同及团队目标 → 阶段计划与任务分派 → 实际负责人执行登记 → 直接主管审批 → 正式指标统计 → 质量反馈与改进回看。资源资料、合作事项及跟进供合同与任务复用，待审与正式量分别管理。

## 本地运行

需要 Bun、Node.js 和 MySQL。根目录没有统一启动脚本，两端分别安装依赖、配置和启动。

1. 按[后端说明](backend/README.md)配置数据库与认证密钥，首次运行执行迁移和初始化。
2. 按[前端说明](frontend/README.md)启动页面；连接真实接口时设置 `VITE_USE_MOCK=false`。
3. 默认前端为 `http://127.0.0.1:6173`，后端为 `http://127.0.0.1:6174`，页面使用 hash 路由。

## 检查

在 `backend/` 和 `frontend/` 分别执行：

```bash
bun run check
```

前端另外执行 `bun run build`。本地数据库集成、浏览器验收、答辩统一使用 MySQL 3306 的 swms；停止服务后执行 `bun run test:integration`（结束自动还原）或 `bun run db:reset:defense`（直接重置），详见[答辩演示说明](backend/DEMO-DEFENSE.md)。

## 部署与数据

部署模板与步骤见 [deploy/README.md](deploy/README.md)。数据库结构使用 `backend/drizzle/` 中的正式迁移；发布时同时核对目标版本的迁移和权限／地区初始化步骤。

数据库与上传附件联合备份，部署时附件目录独立于版本目录。环境文件、密码、实际业务资料和本地备份不入库。
