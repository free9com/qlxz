# T10 · 审批流引擎化（Warm-Flow 式内核）

**Blocking**: 由 `/to-tickets` 拆分为子 ticket 后填入
**Blocked by**: T03（工单状态机与审批流引擎，已完成）、T08（PDF 生成与归档，已完成）

## Problem Statement

审批能力现在完全固化在代码里，业务上每动一次审批链都要发一次版：

1. **流程定义是代码常量**。两条金额分支链写在 `workflow.definition.ts` 的 `APPROVAL_CHAIN_BELOW` / `APPROVAL_CHAIN_ABOVE`，②③④ 的签署角色写在 `SIGN_ROLES_*`。要加一个审批环节、把某个副总换成部门经理，必须改代码、过测试、重新部署。
2. **待办与历史混在一张表**。`approval_steps` 既当待办（`action = PENDING`）又当历史。驳回时被批量置为 `REJECTED` 的节点并非真实办理记录，却和真实办理记录同表同结构，无法区分，「谁在什么时候真的办了什么」这条审批轨迹不可信，也撑不起审计与统计。
3. **业务状态与流程状态混用**。`tasks.status` 的 `IN_PROGRESS` 同时表示「审批中」与「签署中」，流程推进到哪一步只能反查 `approval_steps` 推断。
4. **分支不可配置**。5 万阈值是唯一分支维度，且判定逻辑硬编码在 `approvalChainForAmount()`；新增「按项目」「按单据类别」分支需要再写 if。
5. **定义变更影响在跑实例**。改代码即刻影响所有进行中的工单，没有版本与快照概念。

## Solution

引入一个 Warm-Flow 式的工作流内核，把审批与签名从工单代码里剥出来，由**数据**（流程定义 + 跳转条件）而非代码驱动流转。

- **定义侧**：流程定义（`flow_definitions`）→ 节点（`flow_nodes`）→ 跳转边（`flow_skips`），边带条件表达式，网关节点（互斥 / 并行）表达分支与并行。
- **运行侧**：流程实例（`flow_instances`，持有定义快照 `def_json` 与流程变量）→ 待办（`flow_tasks`）→ 历史（`flow_his_tasks`）。待办与历史彻底分离。
- **与业务解耦**：实例通过 `business_id` 指向工单，引擎不知道「工单」是什么。
- **四张单据统一走节点**：单据①是串行审批链，②③④ 是并行签名收集（会签节点 + 办理人按 user 折叠）。
- **PDF 输出不退化**：节点携带样表槽位元数据，归档时从历史任务映射回既有渲染结构，`pdf-renderer` 的对外输出逐字段不变。

一句话：改审批流程变成改数据，而不是改代码；同时审批轨迹变得可审计。

## User Stories

1. As a 项目管理员, I want 在后台维护流程定义（编码、名称、版本、发布状态）, so that 我可以管理多套流程而不动代码
2. As a 项目管理员, I want 给流程定义增删节点并设置节点顺序与类型（开始/中间/结束/网关）, so that 审批环节的增减不需要开发介入
3. As a 项目管理员, I want 给节点指定办理角色, so that 每个环节由正确的角色处理
4. As a 项目管理员, I want 配置节点之间的跳转关系（通过 / 驳回分别指向不同下一节点）, so that 驳回可以回到发起人而不是继续往下走
5. As a 项目管理员, I want 给跳转边配置条件表达式, so that 审批路径能按单据属性（如金额）自动选择
6. As a 项目管理员, I want 发布/停用流程定义并保留历史版本, so that 我可以灰度切换且能回滚
7. As a 项目管理员, I want 修改流程定义后不影响已发起的工单, so that 在途审批不会因为配置变更而错乱
8. As a 维修班长, I want 提交单据后系统按当前生效的流程定义自动生成待办, so that 我不用关心下一步该找谁
9. As a 主管部门经理, I want 在工作台看到分配给我的待办任务, so that 我知道当前需要我处理什么
10. As a 审批角色, I want 对待办执行通过/驳回并填写意见, so that 我的处理有据可查
11. As a 审批角色, I want 系统拒绝我办理不属于当前节点的任务, so that 审批不会被越权跳过
12. As a 维修班长, I want 被驳回后修改单据重新提交时审批链从头开始, so that 每个环节都重新确认（Q12）
13. As a 维修班长, I want 在无人处理前撤回单据, so that 误提交可以撤销（Q12）
14. As a 外协负责人 / 业主现场代表 / 现场负责人, I want 在签名节点完成签署, so that 单据②的签署流程走通
15. As a 兼任两个签署角色的用户, I want 只签一次且两个栏位复用同一签名, so that 不会重复签署（Q10）
16. As a 项目管理员, I want 会签节点支持配置签署比例, so that 可以表达「签够比例即通过」与「必须全部签」
17. As a 系统, I want 流程变量在启动时写入实例并在网关求值时可用, so that 条件分支有输入数据来源
18. As a 系统, I want 办完的待办自动归档为历史任务, so that 待办表只留存量待办、历史可审计
19. As a 系统, I want 历史任务记录起止节点、办理人、流转类型、意见、时间, so that 审批轨迹可完整回溯
20. As a 系统, I want 超时未办的待办触发催办并累计催办次数, so that 审批不会卡住（Q13；载体从 `approval_steps` 迁至 `flow_tasks`）
21. As a 系统, I want 归档 PDF 时从历史任务还原出与现在完全一致的样表栏位与签名落位, so that 版式 1:1 的硬约束不被破坏
22. As a 系统, I want 一次性把存量 `approval_steps` 拆解为实例/待办/历史, so that 不保留两套并行的审批数据
23. As a 开发者, I want 引擎只通过「启动实例 / 办理待办 / 查询待办与历史」三个入口对外暴露, so that 引擎可以独立测试与替换

## Implementation Decisions

**架构与模块**

- 新增 `server/src/flow/` 模块（引擎内核），对外门面 `FlowEngineService`，只暴露三个能力：`start(definitionCode, businessId, variable)` / `complete(taskId, operatorId, action, message)` / 查询待办与历史。引擎**不 import 任何工单相关实体**。
- `flow_node.permission_flag` 存 `ROLE_CODE` 角色编码；办理人解析 = 群成员 ∩ `user_roles` ∩ 节点角色，解析结果落在待办上。
- **不建 `flow_user` 表**：本项目办理人可由 `group_members` + `user_roles` + `roles` 推导，再加一张表是第四份真相。转办/委派当前无需求。
- 引擎的推进结果通过返回值告知调用方（下一节点 / 已结束 / 已退回），由 `TaskEngineService` 翻译成工单状态变更——**引擎不直接写 `tasks`**。

**Schema（6 张新表）**

- `flow_definitions`：`flow_code` / `flow_name` / `version` / `is_published` / `activity_status`
- `flow_nodes`：`definition_id` / `node_code` / `node_name` / `node_type`（0 开始 / 1 中间 / 2 结束 / 3 互斥网关 / 4 并行网关）/ `permission_flag` / `node_ratio` / `ext`（样表槽位元数据）
- `flow_skips`：`definition_id` / `now_node_code` / `next_node_code` / `skip_type`（PASS / REJECT）/ `skip_condition`
- `flow_instances`：`definition_id` / `business_id` / `node_code`（当前节点）/ `flow_status` / `variable`（JSON）/ `def_json`（定义快照）
- `flow_tasks`：`instance_id` / `node_code` / `node_type` / `flow_status` / `reminded_at` / `remind_count`
- `flow_his_tasks`：`instance_id` / `task_id` / 起止节点 / `approver_id` / `skip_type` / `message` / `acted_at`

**D1 · 条件表达式求值**：自研极简求值器，语法限定为 `变量 比较符 常量` 的组合，支持 `AND` / `OR`，变量走白名单（初期只有 `amount`、`feeThreshold`、`taskType`、`projectId`）。不引入第三方表达式库——避免 `eval` 类安全风险与额外依赖体积。表达式非法时**拒绝推进并报错**，不静默降级。

**D2 · PDF 样表栏位映射**：`flow_nodes.ext` 存 `{ pdfSlot, pdfRow }`，例如 `<5万` 链上「主管部门副总」与「合同管理部门副总」共享同一 `pdfSlot`、行号不同，从而复刻「两位副总签在同一栏」的版式（Q17）。归档装配层负责把 `flow_his_tasks` 映射回既有的 `ApprovalRender[]`，**`pdf-renderer.service.ts` 本身不改**。验收标准是 PDF 逐字段输出与改造前一致。

**D3 · 状态拆分**：`tasks.status` 只保留业务态（DRAFT / PENDING_CONFIRM / IN_PROGRESS / COMPLETED / ARCHIVED），流程态迁至 `flow_instances.flow_status`。`PENDING_CONFIRM` 是 B 线班长确认，属业务态，保留在 `tasks`。

**D4 · 驳回作废节点语义**：驳回时剩余未办节点生成 `skip_type = REJECT` 的历史任务，并在 `message` 标记「驳回作废」，与真实办理记录区分；`approver_id` 为空。这样既不丢轨迹，也不会被误读为真实办理。

**并行签名与去重**：②③④ 建模为并行网关 + 会签节点，`node_ratio` 控制通过比例。生成待办时**按 user 折叠办理人**——兼任多角色的用户只生成一条待办、签署后该用户的所有角色栏位复用同一签名（Q10）。

**迁移（一次性）**：迁移脚本按 `task_id` 分组把 `approval_steps` 拆为实例 + 待办 + 历史：`PENDING` → `flow_tasks`；`APPROVED` → `flow_his_tasks`（`skip_type=PASS`）；`REJECTED` 且无 `assignee_id` → `flow_his_tasks`（`skip_type=REJECT`，标记驳回作废）；`REJECTED` 且有 `assignee_id` → 真实驳回办理记录。<5万 / ≥5万 分别按 `amount_estimate` 与阈值判定归属哪条定义。迁移前先整表备份为 `approval_steps_bak`，验证通过后再删。

**种子定义**：迁移同时写入四条 `flow_definitions`（①<5万、①≥5万、②、③、④ 实际为五条），把现有 `APPROVAL_CHAIN_*` 与 `SIGN_ROLES_*` 的语义完整翻译成定义数据，作为回归基准。

## Testing Decisions

- **只测外部行为**：给定一份流程定义 + 一组变量，启动实例 → 依次办理 → 断言最终状态与生成的历史序列。不测引擎内部私有方法。
- **一个主 seam**：`FlowEngineService` 门面（`start` / `complete` / 查询）。用内存 Repository 驱动，不依赖数据库。这是本次优先保证的唯一 seam。
- **一个 adapter seam**：`ArchiveService` 中「`flow_his_tasks` → `ApprovalRender[]`」的装配层。用同一批 fixture 在新旧两条路径下渲染，断言输出逐字段一致，作为 PDF 版式不回归的锁。
- 测试模块：`flow` 引擎内核单测（定义解析、网关求值、并行会签、办理人去重、驳回回退、撤回）、迁移脚本的 dry-run 断言、PDF 装配层的 golden 比对。
- Prior art：`server/src/tasks/task-engine.service.spec.ts`（状态机与审批链）、`server/src/archive/pdf-renderer.service.spec.ts`（双副总同栏等版式断言）。

## Out of Scope

- **可视化流程设计器**：不做拖拽编排。本次是「数据驱动 + 条件表达式」，不是「图形化编排」；`CONTEXT.md` Q2 的边界仍需按本 spec 更新表述。
- **转办 / 委派 / 加签 / 减签**：Warm-Flow 的 `flow_user` 与 `cooperate_type` 不实现。
- **多租户、逻辑删除**：`tenant_id` / `del_flag` 不引入。
- **催办调度逻辑本身**：属 T07，本次只迁数据载体（从 `approval_steps` 到 `flow_tasks`）。
- **表单引擎**：Warm-Flow 的 `form_custom` / `form_path` 不引入，表单仍由工单类型固定字段承载。
- **工单台账与 @面板的 UI 改版**：接口数据形状不变的前提下尽量复用，UI 重构不在本 spec。

## Further Notes

- **与 `CONTEXT.md` Q2 的冲突**：Q2 原文为「不做可视化工作流编排（流程代码固化）」。本 spec 把「流程固化」改为「流程数据化」，但仍明确不做可视化设计器。落地时应同步修订 Q2 措辞，并记一条 ADR（该决策难以逆转、无上下文会令人困惑、且确实存在替代方案，符合 ADR 三条标准）。
- **历史锚点**：早期设计 `qlxz2.sql` 曾有 `approval_flows` / `approval_flows_inst` / `approval_nodes` / `approval_node_inst` / `form_elements` / `form_element_val` 六表，后被砍成一张 `approval_steps`。本次相当于在吸取 Warm-Flow 模型后重新走回这条路，但不再引入动态表单（`form_elements`）。
- **风险排序**：① PDF 版式回归（硬约束，最容易翻车）→ ② 并行签名办理人按 user 折叠（Q10 语义）→ ③ 存量迁移的驳回语义判定 → ④ 条件表达式求值器的安全边界。
- **推进顺序建议**：先建表 + 种子定义 + 引擎内核（不动任何现有读路径）→ 再切 `TaskEngineService` 与 `ArchiveService` 的读 → 最后执行存量迁移并下线 `approval_steps`。每一步都应可独立验证。
