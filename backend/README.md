# 后端

Bun + Elysia + TypeScript，Drizzle ORM 访问 MySQL。业务接口统一位于 `/api`，响应为 `{ code, message, data }`，成功码为 `0`。

## 启动与重建

本机和服务器展示使用同一套代码、业务数据及数据库命令，数据库为各自本机 MySQL 的 `127.0.0.1:3306/swms`。复制 `.env.example` 为 `.env`，填数据库连接和 JWT 密钥即可。所有虚构初始人员（含 admin）的密码为 `12345678`。

```bash
bun install
bun run db:reset:defense
bun run dev
```

重置会直接删除当前 swms 虚构数据和四类配置附件、重新执行正式迁移并生成完整样例，无须独立测试库及备份。正常监听 `http://127.0.0.1:6174`，健康检查 `/health`，接口文档 `/docs`；前端正常 6173。完整演示见 [DEMO-DEFENSE.md](DEMO-DEFENSE.md)。

如果只想建立空业务库，先执行 `bun run db:migrate` 再执行 `bun run db:seed`，后者一次初始化身份与全部权限目录、默认角色及 admin；完整演示空库直接执行 `bun run db:seed:demo --database=swms`。无需逐批补角色权限。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `bun run check` | 类型、规范、格式及常规测试 |
| `bun run db:generate` | 从 schema 生成正式迁移 |
| `bun run db:migrate` | 应用正式迁移 |
| `bun run db:seed` | 初始化身份、权限及管理员 |
| `bun run db:seed:demo --database=swms` | 在已迁移空库生成全部虚构业务数据 |
| `bun run db:reset:defense` | 清除旧虚构数据和附件，重新迁移、初始化 |
| `bun run db:preflight --database=swms` | 只读核对表、迁移、权限及附件 |
| `bun run db:studio` | 查看数据库 |
| `bun run test:integration` | 串行执行真实 MySQL 集成测试并恢复演示数据 |

数据库集成前停止正常前后端；所有数据库读写测试都在 swms 完成。集成结束自动恢复答辩数据，常规 `check` 跳过写入数据库的集成用例。日常表变化先改 schema、生成迁移、执行正式迁移，不直接改历史迁移文件。

可通过 `db:preflight --database=swms --hq-user=project_manager --knowledge-reader=supervisor` 额外查看两个角色在真实业务中的权限和样例可见性。预检只读，不替代实际审批、执行和浏览器验收。

## 项目树

```text
backend/
├── src/
│   ├── app.ts                  应用装配
│   ├── index.ts                服务监听
│   ├── modules/
│   │   ├── index.ts            路由注册
│   │   ├── headquarters/
│   │   │   ├── project/        总部台账、草稿、成员与领域
│   │   │   ├── approval/       立项审批
│   │   │   ├── delivery/       计划、指标与成果
│   │   │   ├── closure/        履约、材料、变更、结项
│   │   │   ├── finance/        分期、到账与风险相关业务
│   │   │   ├── analysis/       总部分析与导出
│   │   │   └── shared/         总部跨子域权限与共享规则
│   │   ├── execution/
│   │   │   ├── registration/   执行登记
│   │   │   ├── evidence/       执行凭证
│   │   │   ├── credentials/    凭证与会话
│   │   │   ├── anomalies/      异常与核验
│   │   │   └── *.ts            执行路由、服务、仓储及公共规则
│   │   ├── analysis/
│   │   │   ├── management/     管理统计
│   │   │   ├── quality/        质量统计
│   │   │   └── *.ts            分析入口与共享导出
│   │   ├── project/            合同包项目
│   │   ├── task/               服务任务
│   │   ├── outcome/            成果与来源
│   │   ├── service/            服务档案
│   │   ├── approval/           独立审批
│   │   ├── management/         管理跟进
│   │   ├── feedback/           反馈评价
│   │   ├── resource/           资源与合作
│   │   ├── knowledge/          知识管理
│   │   ├── region/             地区
│   │   ├── auth/               登录与认证
│   │   ├── identity/           人员与身份
│   │   ├── system/             系统设置
│   │   ├── file/               文件服务
│   │   └── dashboard/          工作台
│   ├── db/
│   │   ├── schema/             Drizzle 表结构
│   │   │   ├── contract/       合同包、指标、服务记录与附件
│   │   │   ├── headquarters/   总部项目、成果、履约、回款、跟进、材料
│   │   │   ├── shared.ts       共用时间与版本列
│   │   │   └── *.ts            其他业务表、旧迁移保留表与统一导出
│   │   ├── data/               地区字典
│   │   ├── seed/               身份权限与地区初始化
│   │   │   └── demo/           完整演示：人员、合同、服务、总部、资源、知识
│   │   ├── maintenance/        一键重置、预检、地区规范
│   │   ├── index.ts            数据库连接
│   │   └── test-local.ts       唯一数据库集成执行入口
│   ├── plugins/                认证及应用插件
│   └── utils/                  共用工具
├── drizzle/                    正式迁移及 meta/
├── package.json
├── bun.lock
└── drizzle.config.ts
```

在子域内按路由、服务、仓储、校验组织；`*.test.ts` 与相关代码相邻。合同包、任务、执行、成果和档案保持独立后端业务边界，不按前端菜单机械合并。路由的注册顺序和兼容 HTTP 路径保持原样。

正式迁移与数据库模型不因源码目录重构调整；发布时以 `drizzle/meta/_journal.json` 的实际记录为准（当前 37 条，至 0036）。

## 源码与数据

- `src/app.ts` 装配应用，`src/index.ts` 启动监听。
- `src/modules/` 按业务划分，路由、业务规则和数据库访问分层；共用事务仓储直接复用。
- `src/db/schema/` 定义85张数据表，`drizzle/` 保存37份正式迁移，`src/db/data/` 保存地区字典。`src/db/seed/initialize.ts` 一次初始化权限与管理员；`src/db/seed/demo/index.ts` 编排人员、合同、服务、资源、总部及知识样例；`src/db/maintenance/reset-demo.ts` 负责清空虚构库、运行迁移及重新生成完整数据。
- 测试与模块源码相邻，命名为 `*.test.ts`；集成场景由身份集成入口统一装配。

## 后端编码约定

采用 Elysia 1.4 的[官方最佳实践](https://elysiajs.com/essential/best-practice)，按业务模块组织：

- `xxx.route.ts` 声明 HTTP 路由、参数模型及认证要求，处理请求与响应。
- `xxx.validation.ts` 承担 Model 职责，集中 TypeBox 模型，并用 `Static<typeof schema>` 推导输入类型。
- `xxx.service.ts` 接收明确的业务参数，维护规则、状态及仓储调用；`xxx.repository.ts` 负责数据库访问。
- 路由通过 `.use(createAuthentication(...))` 显式声明依赖；`auth: "active"` 要求启用账号，`auth: "restricted"` 仅用于本人资料、申请重提和退出等白名单。
- 认证 macro 在参数校验后注入类型化 `actor`；同一要求的地区路由使用 `.guard({ auth: "active" })`。动作权限、数据范围与实际职责继续由业务服务校验。
- 认证与地区模块已采用上述写法。其他模块暂沿用同一插件提供的 `authenticate()`，按确认批次迁移。

路由保持当前版本的 `method(path, handler, options)` 调用顺序。测试通过注入身份服务、仓储或测试密钥隔离依赖，使用 `app.handle(new Request(...))` 验证响应及拒绝路径。排版由现有 ESLint、Prettier 统一。

合同、执行、总部与知识附件分别使用各自配置的私有存储目录，通过受控接口访问。配置与示例见 [.env.example](.env.example)，服务器展示的附件目录可配置为版本目录之外的路径，重置时统一重建。

项目概览见[根目录说明](../README.md)，部署步骤见[部署说明](../deploy/README.md)。


### 机构管理员授权同步

使用 `bun run db:seed:institution-admin --database=目标库名` 只读预览；确认目标后加
`--apply` 事务补齐完整权限目录、内置 admin 角色的所有权限，以及启用机构管理员
（岗位 position-12、ALL 范围）所属总部组织树内启用组织的明确负责范围（排除待分配节点）。
本项目统一 swms；完整初始化已经同步机构管理员权限，通常不必单独运行。重复执行无新增时不写入。新增权限或组织后可重新执行；不会修改普通角色、人员岗位、原授权或业务记录。
机构管理员获得功能权限和机构内数据范围，不代表自动获得业务审批分派或可自审；原责任关系和流程约束继续有效。
