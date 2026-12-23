# 温馨社工服务信息管理系统

面向社工机构的业务管理系统。以合同包服务、组织人员、审批、正式统计、资源合作、总部项目履约和知识管理为主线，展示信息组织、岗位协同、数据质量和管理决策。

技术栈：Vue 3、TypeScript、Element Plus、Bun、Elysia、Drizzle ORM、MySQL。

## 项目结构

```text
frontend/    页面、路由、接口客户端和前端测试
backend/     HTTP 接口、业务服务、数据表、迁移、模拟数据和测试
deploy/      Linux 部署模板与步骤
.docs/       本地设计、调研、论文和交接材料（不入库）
```

详见[前端项目树](frontend/README.md#项目树)、[后端项目树](backend/README.md#项目树)。数据库定义在 `backend/src/db/schema/`，建表和结构变化在 `backend/drizzle/`，数据初始化在 `backend/src/db/seed/`，重置在 `backend/src/db/maintenance/`，上传文件在 `backend/storage/`。

## 业务流程

| 模块 | 从哪里开始 | 主要流程 |
| --- | --- | --- |
| 系统管理 | 组织、人员、注册审核、角色权限 | 启用员工，配置岗位、直属主管及数据范围 |
| 服务管理 | 合同包项目 | 合同和附件 → 团队人员与指标 → 阶段计划 → 服务任务 → 执行登记或手工档案 → 直接主管审批 → 指标监测 |
| 总部项目 | 总部项目台账 | 立项 → 计划与成果 → 独立确认与变更 → 履约结项、归档；分期回款单独跟踪 |
| 资源管理 | 单位资源 | 联系人、合作事项、跟进与评价；供合同和任务关联 |
| 知识管理 | 知识目录与资料 | 草稿及资料版本 → 主管审核 → 已发布检索及受控下载 |
| 数据分析 | 工作台、报表、管理跟进 | 正式有效量和质量、回款风险、业务下钻、Excel、责任人跟进及操作日志 |

详情参见本地 `.docs/design/业务流程与数据关系.md`（设计材料不入库）。实际审批及有效统计不由登录管理员直接代替普通业务角色。

## 本机运行与重置

需要 Bun、Node.js、MySQL；开发、集成测试、浏览器验收和答辩使用同一本机 `127.0.0.1:3306/swms`。

1. 两端各自 `bun install`，根据子项目 `.env.example` 准备本机配置；后端设置 `DEMO_SUPERADMIN_USERNAME=admin`、`DEMO_DELEGATION_ENABLED=1` 以便同一会话代办，前端默认连接真实 API。
2. 在 `backend/` 执行 `bun run db:reset:defense`，重建虚构数据库、应用正式迁移、生成虚构业务和实际可下载的附件。**这会清空本机 swms 的全部业务数据与附件，仅适用于虚构环境，执行前停止服务。**
3. 分别在 `backend/` 和 `frontend/` 执行 `bun run dev`。后端 6174、前端 6173，浏览器打开 `http://127.0.0.1:6173/#/login`。
4. 本机虚构账号统一密码 `12345678`；可使用快捷登录，`admin` 是机构管理员。完整步骤、账号和演示路线见[答辩演示说明](backend/DEMO-DEFENSE.md)。MySQL、SSH 和 JWT 连接凭据仍采用各环境的独立设置，不使用该虚构业务密码。

## 在项目内测试

在两端各自执行 `bun run check`；前端另执行 `bun run build`。需要真实数据库时，先停止服务，在 `backend/` 执行 `bun run test:integration`，同一 `swms` 库串行运行并还原虚构数据。真实浏览器验收仍使用正常 6173/6174，不复制项目、不另开测试库或启动器。`bun run db:reset:defense` 可直接恢复初始演示数据。

## 部署

[部署说明](deploy/README.md)使用与本机相同的 `swms`、Drizzle 迁移、统一虚构种子、代办和真实 API。服务器只提供开发／展示，重置使用同一个 `bun run db:reset:defense`；服务器连接凭据和 JWT 使用独立配置，不随代码打包。
