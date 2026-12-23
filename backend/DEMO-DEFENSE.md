# 答辩演示数据（仅虚构本机环境）

## 适用范围

此入口生成一套可继续操作的全新虚构数据，不从日常业务库复制、不清空现有库、不部署公网。所有正式审批、执行登记、成果及回款状态均通过实际业务 API 或已有业务服务生成，年度和合同服务日期以初始化当天的 UTC+8 业务日期为基准。原 `db:seed:demo:reset` 的行为不变；新入口走 `freshOnly`，不执行删除已有数据的路径，也不创建旧版总部占位。

## 初始化一个新展示库

1. 在本机 MySQL 上准备一个**新建且专用**的 `swms_test_defense_*` 库，并以仅该库访问授权的应用账号连接。不得使用已经有业务数据的库。
2. 从后端目录配置 `DB_HOST`（只能是回环地址）、`DB_PORT`、`DB_NAME`、`DB_USER`、`DB_PASSWORD`、`JWT_SECRET`。显式提供两个仅供虚构账号的密码 `DEMO_DATA_ADMIN_PASSWORD`、`DEMO_DATA_PASSWORD`，不要在命令历史或 Git 中保存。
3. 配置独立附件目录，例如 PowerShell 中（下列库名仅为示例，需先创建新库）：

```powershell
$env:NODE_ENV = "test"
$env:DB_NAME = "swms_test_defense_example"
$env:DEMO_DELEGATION_DATABASE = $env:DB_NAME
$env:DEMO_DATA_ROOT = Join-Path $env:TEMP "swms-defense-example"
$env:UPLOAD_DIR = Join-Path $env:DEMO_DATA_ROOT "contracts"
$env:EXECUTION_UPLOAD_DIR = Join-Path $env:DEMO_DATA_ROOT "execution"
$env:HEADQUARTERS_UPLOAD_DIR = Join-Path $env:DEMO_DATA_ROOT "headquarters"
$env:KNOWLEDGE_UPLOAD_DIR = Join-Path $env:DEMO_DATA_ROOT "knowledge"
```

资料根目录也允许位于当前用户目录下（`$HOME/swms-defense-*`），如需长期保留展示数据，避免使用可能被系统清理的临时目录；要求独立、绝对、非符号链接路径，且四类附件目录为空，不含其它旧内容。保持本机和库名精确匹配，要求正式迁移哈希全部一致、所有业务表均为空。

```powershell
bun run db:migrate
bun run db:seed:demo:defense "--database=$env:DB_NAME"
bun run db:seed:demo:defense "--database=$env:DB_NAME" --apply
bun run db:preflight "--database=$env:DB_NAME" --hq-user=project_manager --knowledge-reader=supervisor
```

默认命令只读检查，不写入。显式 `--apply` 才初始化。失败时保留已完成的真实业务记录，输出阶段和错误，不清理、不回退整个库、不自动重复生成。需要重新构建时请准备另一全新虚构库与四类附件目录。完成后在资料根目录产生 `summary.json` 和无密码／密码哈希的 `accounts.json`；启动所需密码由本机私有配置管理，不写入这两个文件。所有受控 PDF 检查实际文件大小、有 PDF 头，合同／执行附件同时核对 SHA256。

## 单会话演示

只需在**独立本机虚构测试站**的后端额外明确配置：

```dotenv
NODE_ENV=test
DEMO_DELEGATION_ENABLED=1
DEMO_DELEGATION_DATABASE=swms_test_defense_example
DEV_SUPERADMIN_USERNAME=admin
```

实际 DB_NAME 必须一致，登录账号还须启用并持有启用 admin 角色。生产环境不能使用演示代办。前端连接真实 API；若启用快捷账号填入，仅填写虚构用户密码（VITE_* 会进入浏览器，绝不填写数据库、服务密码、真实账号或真实业务凭证）。仅登录 admin，一次会话内通过页头演示身份切换到正常业务责任人，再恢复管理员，不需要重新登录或将目标角色的密码提供给浏览器。代办只改变实际业务责任人，不改变原权限及审批责任；审计仍区分真实登录管理员和有效责任人。

| 身份 | 实际岗位和用途 |
| --- | --- |
| admin | 机构管理员；系统、跨范围授权统计、管理风险来源与资源合并归档 |
| project_manager / department | 李项目总监／周部门总监，服务部；立项、变更、结项及到账更正独立复核 |
| supervisor | 王高级主任兼督导；总部成员与材料、知识资料维护、质量分析 |
| leader / social | 孙团队主任／张社工；团队任务安排、直接主管审批、执行登记 |
| manager_b / department_b / senior_director | 另一部门的总监、部门总监和高级主任；独立权限及组织隔离 |
| leader_b / other_social | 冯团队主任／刘社工；人工档案变更历史的正常业务责任人 |
| intern / pending / rejected / disabled / left | 原身份或账号状态边界的回归样例；普通账号不具代办能力 |

以上姓名及机构、合作单位、服务对象均为虚构。用户 ID 和项目 ID 不固定，按实际 `summary.json` 和名称定位。

## 现场演示路线

1. **系统管理。** admin 查看组织、人员及注册申请，选择待审人员进行角色、岗位和直属主管分配；原普通角色不被全局修改。若另建合同包，可新建或审核一名未占用合同包归属的虚构员工后配置成员，不能把已有同期成员同时加入另一合同包。
2. **合同包与任务。** 代办 project_manager，查看“馨守护·社区未成年人支持（测试）”合同、附件、服务点、分配目标及阶段计划。进入现成计划，也可复制计划以当前/未来有效日期发布新版本。代办 leader 创建/复制/取消或维护任务；“长者服务问询日常联系”已有三项周期任务，“亲子阅读与陪伴活动”已有可继续登记的历史安排。
3. **负责人与审批。** 代办 social，打开既有待登记任务，填报服务时间、相应指标、服务对象、工时并上传虚构 PDF；提交后切换 leader 查看审批预览、退回，再切换 social 修改重提，最后切换 leader 批准。前后累计区别应来自正式来源。
4. **典型统计。** 两场“社区互助”历史任务（同一对象和人员，13:00–15:00／14:00–16:00）已有已批准档案，两个统计层级均为 1 人、3 小时；单场明细各 1 人、2 小时。项目“馨守护”的“志愿者支持”仍保留原 15 人次基准，适合现场增加 2.37、更正为 4、撤销、恢复；“馨起点”的“志愿参与累计变更示例”已完成该全过程，正式累计经过 15→17.37→19→15→19，待审批阶段未计入。
5. **质量及管理跟进。** 已完成服务有 3 份有效反馈（满意 2、一般 1），按任务覆盖率与样本满意率分别展示。admin 或 supervisor 核对来源；普通服务管理跟进已有完成和待处理两条，展示处理历史。
6. **总部项目。** 代办 project_manager，从“馨生·社区文化伙伴行动”草稿补齐、提交立项，切换 department 批准；其他已经存在待立项、筹备、执行中、待变更、待结项、已归档和已终止。项目经理维护计划及成果，成员可登记成果由经理确认；经理本人登记由部门总监独立确认。展示已有 4 场退回→5 场确认→6 场更正以及 20→10 目标变更，正式完成率 60%。材料责任人 supervisor 上传、department 核对，退回与补传有历史。
7. **财务与结项。** “馨守护·儿童友好社区共建”已有合同应收 100000→到账 58000→更正50000→结项调整90000、归档→补收40000→余额零；“馨起点·新就业群体同行计划”已有 40000.01+59999.99 精确结清；另外有逾期/部分到账、超收、多期应收记录。“社区共治与志愿力量培育”可继续完成待结项验收；“馨生活·居家长者安全守护”已有终止历史。恢复 admin 查看分析与偏差，已完成成果跟进及待办逾期回款跟进可从工作台进入。
8. **资源与知识。** 已有跨合同/总部的资源关联、联系人、合作阶段、已评价事项、历史合并及归档。海棠社区两条独立未关联资源可合并、归档。代办 supervisor 创建或修改知识草稿、提交直属 project_manager 确认。已发布、待审批、退回、草稿及真实两版历史样例可直接查询，已验证发布版本 PDF 下载记录。恢复 admin 查看操作日志。
9. **管理价值。** 展示不同业务来源下钻、筛选、Excel 导出及角色差异。正常数据角色回归、真实浏览器操作、并发及 Excel 仍以本轮验收证据为准；种子执行本身不替代浏览器验收。

此样例集合优先覆盖当前管理主线，不为已后置的历史 LEGACY 签到／设备能力伪造不存在的现场记录。日期和统计按业务真实记录计算。生成操作有正常的责任人和批准历史，不代表真实机构数据或实际服务成果。
