# ADR-002 · 审批能力引擎化：Warm-Flow 式数据驱动工作流内核

- 状态：已接受（2026-09-12，T10）
- 决策：**引入 Warm-Flow 式工作流内核，审批流由数据驱动**（流程定义 / 节点 / 跳转落库，网关按条件表达式选路）；**不做**可视化编排，**不做**动态表单引擎

## 背景

SPEC §5 定义的四类单据流转（A 线 ①→②→③→④、B 线 ②→③→④），其审批能力目前完全固化在工单代码里，业务上每动一次审批链就要发一次版：

1. **流程定义是代码常量**。两条金额分支链写死在 `server/src/tasks/workflow.definition.ts` 的 `APPROVAL_CHAIN_BELOW` / `APPROVAL_CHAIN_ABOVE`，②③④ 的签署角色写死在 `SIGN_ROLES_TASK` / `SIGN_ROLES_QUANTITY` / `SIGN_ROLES_ACCEPTANCE`，分支由 `approvalChainForAmount()` 硬编码判定。加一个审批环节、把某个副总换成部门经理，必须改代码、过测试、重新部署。
2. **待办与历史混在同一张表**。`approval_steps` 既当待办（`action = PENDING`）又当历史。驳回时被批量置为 `REJECTED` 的节点并非真实办理记录，却与真实办理记录同表同结构、无法区分，「谁在什么时候真的办了什么」这条审批轨迹不可信，撑不起审计与统计。
3. **业务状态与流程状态混用**。`tasks.status` 的 `IN_PROGRESS` 同时表示「审批中」与「签署中」，流程推进到哪一步只能反查 `approval_steps` 推断。
4. **定义变更即刻影响在跑实例**。改代码即改所有进行中工单，没有版本与快照概念。

`CONTEXT.md` Q2 原文把边界写成「不做可视化工作流编排（流程代码固化）」。本决策只推翻其中的「流程代码固化」，「不做可视化编排」依然成立，故同步修订 Q2 措辞并记此 ADR。

## 决策理由

1. **改流程从「发版」变成「改数据」**。定义 / 节点 / 跳转边入库后，项目管理员在后台即可增删环节、调整顺序与驳回去向，不必开发介入。
2. **审批轨迹可审计**。待办（`flow_tasks`）与历史（`flow_his_tasks`）彻底分离；驳回作废节点在历史中以 `skip_type = REJECT` + `message` 标记「驳回作废」、`approver_id` 为空，与真实办理记录可区分。
3. **引擎与业务解耦**。流程实例通过 `business_id` 指向工单，**引擎不认识「工单」**：`server/src/flow/` 不 import 任何工单实体，对外只暴露「启动实例 / 办理待办 / 查询待办与历史」三个入口，可独立测试与替换。
4. **分支可配置且可扩展**。5 万阈值不再是唯一的硬编码 if，条件表达式 + 互斥网关可覆盖 Q17 / Q18，后续「按项目」「按单据类别」分支无需再写代码。
5. **在跑实例不受定义变更影响**。实例持有 `def_json` 定义快照与 `version`，配置变更不会让在途审批错乱。
6. **PDF 输出不退化**（硬约束，见下）。节点携带样表槽位元数据，归档时从历史任务映射回既有渲染结构。

## 引擎数据模型

**定义侧**

- `flow_definitions`：`flow_code` / `flow_name` / `version` / `is_published` / `activity_status`
- `flow_nodes`：`definition_id` / `node_code` / `node_name` / `node_type`（0 开始 / 1 中间 / 2 结束 / 3 互斥网关 / 4 并行网关）/ `permission_flag`（存 `ROLE_CODE`）/ `seq` / `node_ratio` / `ext`（样表槽位元数据）
- `flow_skips`：`definition_id` / `now_node_code` / `next_node_code` / `skip_type`（PASS / REJECT）/ `skip_condition`

**运行侧**

- `flow_instances`：`definition_id` / `business_id` / `node_code`（当前节点）/ `flow_status` / `variable`（JSON 流程变量）/ `def_json`（定义快照）
- `flow_tasks`：`instance_id` / `node_code` / `node_type` / `flow_status` / `reminded_at` / `remind_count`
- `flow_his_tasks`：`instance_id` / `task_id` / 起止节点 / `approver_id` / `skip_type` / `message` / `acted_at`

## 已放弃的替代方案

1. **引入成熟工作流引擎（Flowable / Camunda 等）** —— 过重。二者绑定 Java 生态与 Spring 体系，与本项目现有 NestJS + MySQL 栈不匹配；其配套的表单、身份、历史服务体系本决策本就明确不采用，属于「为了 20% 能力背上 100% 复杂度」。
2. **保留代码固化，只做小修（如把常量抽成配置表）** —— 不解决「改流程要发版」这个核心问题。抽配置只能缓解常量散落，节点顺序、并行会签、驳回回退、分支选路依然要靠代码解释，最终会演化成又一个私有的、无模型的半吊子引擎。
3. **引入第三方表达式库（expr-eval / jsep 系）** —— 体积与执行安全不可控，多数实现本质是 `eval` / `new Function` 家族。改为**自研极简求值器**，已落地 `server/src/flow/condition-expression.ts`：手写词法 + 递归下降解析；变量走白名单（`amount` / `feeThreshold` / `taskType` / `projectId`）；`AND` 优先于 `OR`，不支持括号；**不短路求值**（否则左侧已定局时右侧的缺变量会被掩盖）；语法错 / 未授权变量 / 缺值 / 类型不匹配一律抛 `ConditionError` 拒绝推进，不静默降级。

## 明确不做

- **可视化拖拽设计器**：本次是「数据驱动 + 条件表达式」，不是「图形化编排」。定义通过后台表单与种子数据维护。
- **动态表单引擎**：Warm-Flow 的 `form_elements` / `form_path` / `form_custom` 不引入。表单仍由工单类型固定字段承载（早期 `qlxz2.sql` 的 `form_elements` / `form_element_val` 历史锚点本次不再走回）。
- **独立办理人表 `flow_user`**：办理人由 `group_members` ∩ `user_roles` ∩ 节点角色三表推导，再加一张表是第四份真相。
- **转办 / 委派 / 加签 / 减签**：对应 Warm-Flow 的 `flow_user` 与 `cooperate_type`，当前无需求。
- **多租户、逻辑删除**：`tenant_id` / `del_flag` 不引入。
- **催办调度逻辑本身**：属 T07，本次只迁移数据载体（从 `approval_steps` 到 `flow_tasks`）。

## 硬约束

**PDF 输出必须 1:1 复刻纸质样表，引擎改造不得改变任何既有 PDF 字段落位。**

- 特别包括 Q17 的版式规则：**金额小于阈值（默认 5 万）时，主管部门副总与合同管理部门副总两位签在同一栏「分管领导审批」（栏内两个签名，按 `pdfRow` 区分行号），「总经理审批」栏留空**；≥ 阈值时走「分管领导 → 总经理」分支。
- 该元数据落在 `flow_nodes.ext` 的 `{ pdfSlot, pdfRow }`；归档装配层负责把 `flow_his_tasks` 映射回既有的 `ApprovalRender[]`，**`pdf-renderer.service.ts` 本身不改**。验收标准是同一批 fixture 在新旧两条路径下渲染输出逐字段一致。

## 影响

- **必须修订 `CONTEXT.md` Q2**：原表述「流程代码固化」与新决策冲突，本次已改。`CONTEXT.md` 其余段落不动。
- 新增 6 张引擎表；`tasks.status` 收窄为纯业务态，流程态迁至 `flow_instances.flow_status`。
- 需要一次性存量迁移：按 `task_id` 把 `approval_steps` 拆为实例 / 待办 / 历史，迁移前整表备份为 `approval_steps_bak`；同时写入种子定义，把现有 `APPROVAL_CHAIN_*` / `SIGN_ROLES_*` 的语义完整翻译成定义数据作为回归基准。
- 推进顺序：先建表 + 种子定义 + 引擎内核（不动任何现有读路径）→ 再切 `TaskEngineService` 与 `ArchiveService` 的读 → 最后执行存量迁移并下线 `approval_steps`。每一步独立可验证。
- 风险排序：① PDF 版式回归 → ② 并行签名办理人按 user 折叠（Q10 语义）→ ③ 存量迁移的驳回语义判定 → ④ 条件表达式求值器的安全边界。

## 代价（已接受）

- 流转多一层间接，定位「为什么卡在这一步」需要同时看定义数据与运行数据，调试链路变长。
- 存量 `approval_steps` 迁移是不可逆的一次性操作，语义判定错了无法自动回滚，只能依赖备份。
- 定义配错（节点成环、跳转边缺失、表达式非法）会让流程直接卡住或报错——这是**刻意选择**：宁可阻断推进，也不静默选错分支。代价是在后台补齐前置校验之前，配置错误的暴露时机偏晚。
