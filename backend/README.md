# 后端

Bun + Elysia + TypeScript，使用 Drizzle ORM 访问 MySQL。业务接口统一位于 `/api`，响应格式为 `{ code, message, data }`，成功码为 `0`。

## 首次运行

先创建 MySQL 数据库及应用账号，在 `backend/` 目录安装依赖：

```bash
bun install
```

复制 `.env.example` 为本地 `.env`，填写数据库连接、`JWT_SECRET` 和初始化管理员密码 `SEED_ADMIN_PASSWORD`。数据库名以下以 `swms` 为例。

```bash
bun run db:migrate
bun run db:seed:regions --database=swms
bun run db:seed:regions --database=swms --apply
bun run db:seed
bun run dev
```

地区初始化先预览，再用 `--apply` 写入；目标名必须与环境配置的数据库一致。常规初始化保留已有账号密码。已有环境升级时先备份，再应用目标版本迁移及对应的权限／地区补充脚本。

默认监听 `http://127.0.0.1:6174`，健康检查为 `/health`，接口文档为 `/docs`。

本机开发、答辩和数据库集成测试使用同一个虚构 `swms` 库；首次配置及一键重置、快捷登录见 [DEMO-DEFENSE.md](DEMO-DEFENSE.md)。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `bun run check` | 类型、代码规范、格式及常规测试 |
| `bun run db:generate` | 从 schema 生成正式迁移 |
| `bun run db:migrate` | 应用正式迁移 |
| `bun run db:preflight --database=swms` | 只读核对发布目标 |
| `bun run db:studio` | 查看数据库 |
| `bun run db:reset:defense` | 重建本机 swms 与答辩附件（清空原数据） |
| `bun run test:integration` | 串行 MySQL 集成测试，结束自动还原答辩数据 |
| `bun run test:demo-data` | 单独数据集测试，结束自动还原答辩数据 |

本机集成测试与日常演示使用相同 swms，先停止本地前后端再执行，测试结束重新启动。常规检查默认跳过写入数据库的集成用例。`db:push` 用于开发试验，正式结构变更使用迁移。

## 已有环境升级与验收

先核对目标版本的正式迁移，再预览相应缺失权限；管理跟进与质量反馈分别使用：

```bash
bun run db:seed:management-permissions
bun run db:seed:feedback-permissions
```

核对差异后给对应命令追加 `--apply`，只补缺失目录和默认角色授权。地区、资源、任务和执行权限使用各自显式脚本，保留已有账号、密码及自定义授权。

发布目标以当前 `drizzle/meta/_journal.json` 及 schema 为准。本机集成、演示重建与浏览器业务写入需串行使用 swms，重建直接清除虚构数据。实际资料部署时应在稳定窗口联合保存数据库、合同与执行附件；恢复先使用独立目标，对照原数据、审批量、权限和文件，再决定切换，步骤见部署说明。

### 发布前只读核对

完成正式迁移后，使用与目标应用相同的环境配置和运行账号，在后端目录执行：

```bash
bun run db:preflight --database=swms
bun run db:preflight --database=swms --hq-user=project_manager
```

数据库名须与 `DB_NAME` 及实际连接一致；第二条仅为本地有对应虚构账号的演示数据核对。
命令输出 JSON：动态迁移时间及哈希、预期表和列、总部与知识权限目录、样例数量及受控附件存在性和大小。
可重复传入 `--hq-user`，由原业务身份与总部列表服务计算实际角色、范围及可见项目数；无参数则跳过该项，不能据此判断总部演示可用；这只检查台账是否可见，金额及导出授权单独报告，不保证全部业务动作。可通过 `--knowledge-reader=social` 检查指定账号的阅读／下载权限和可见已发布附件资料，实际下载仍需浏览器验收。
任一失败返回非零；缺少结构会跳过后续检查。样例数量只统计（标为 skip），不要求生产环境必须有样例。空附件组通过只表示没有待查附件。
这不替代角色越权、工作流和真实浏览器验收，也不验证完整附件哈希或全部列类型/索引。
命令不会迁移、初始化、授予权限、修改数据或输出密码／私有路径。
`db:seed:headquarters-permissions` 与 `db:seed:knowledge-permissions` **执行即写入权限目录**，不分配角色或账号；不得作为预览命令。岗位及权限需单独核对。

本机虚构演示增量初始化见 [DEMO-FEATURES.md](DEMO-FEATURES.md)；答辩新库及单账号演示样例见 [DEMO-DEFENSE.md](DEMO-DEFENSE.md)。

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
│   │   ├── data/               地区字典等数据
│   │   └── *.ts                连接、种子及发布预检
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
- `src/db/schema/` 定义表结构，`drizzle/` 保存正式迁移及元数据，`src/db/data/` 保存地区字典。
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

合同、执行、总部与知识附件分别使用各自配置的私有存储目录，通过受控接口访问。配置与示例见 [.env.example](.env.example)，部署时将附件放在版本目录之外，并与数据库联合备份。

项目概览见[根目录说明](../README.md)，部署步骤见[部署说明](../deploy/README.md)。


### 机构管理员授权同步

使用 `bun run db:seed:institution-admin --database=目标库名` 只读预览；确认目标后加
`--apply` 事务补齐完整权限目录、内置 admin 角色的所有权限，以及启用机构管理员
（岗位 position-12、ALL 范围）所属总部组织树内启用组织的明确负责范围（排除待分配节点）。
真实业务库执行必须另行审批并核对授权范围；测试验收使用隔离库。重复执行无新增时不写入。新增权限或组织后可重新执行；不会修改普通角色、人员岗位、原授权或业务记录。
机构管理员获得功能权限和机构内数据范围，不代表自动获得业务审批分派或可自审；原责任关系和流程约束继续有效。
