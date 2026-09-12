# 07 — 单据①改走引擎：提交 / 审批 / 驳回 / 撤回

**Parent:** `.scratch/qlxz/issues/10-approval-flow-engine.md`

**What to build:** 任务审批单的全部流转改由引擎驱动。维修班长提交后按定义生成审批待办，各角色依次办理，驳回回到发起人、重提时重新走完整条链，无人办理前可撤回——这些既有规则一条都不能变。同时把状态职责分清：工单状态只表达业务含义（草稿 / 待确认 / 进行中 / 已完成 / 已归档），流程走到哪一步由流程实例表达。

**Blocked by:** 06（种子定义与语义等价回归锁）

**Status:** DONE（2026-09-12）

### 已完成（2026-09-12）
- `TaskEngineService` 注入 `FlowEngineService`，`submitTask` / `approveStep` / `withdrawTask` 三个方法对单据①改走引擎；`TasksModule` 已 imports `FlowModule`。
- 引入 `businessIdOf(taskId) = 'task:<id>'` 作为工单与流程实例的关联键；引擎侧新增 `findByBusinessId` / `cancelByBusinessId` / `describe` 三个中性查询方法。
- 金额分支改为按阈值选 `FLOW_CODE.APPROVAL_BELOW` / `APPROVAL_ABOVE`，阈值仍从 `configs.fee_threshold` 读并以变量传入引擎（`approvalChainForAmount` 已从该文件移除）。
- 重提语义：提交前先 `cancelByBusinessId` 作废上一轮实例，保证审批链从头生成（Q12）。
- 流程态 → 工单业务态映射放在 `approveStep`：`COMPLETED → 已完成`、`REJECTED → 草稿`、`RUNNING → 进行中`。工单状态不再编码审批进度；`PENDING_CONFIRM` 仍是 B 线业务态，未迁入引擎。
- `approval_steps` 改为**引擎状态的投影**（`syncApprovalSteps` 每次流转后整表重建）：节点取自定义快照的 MIDDLE 节点按 seq 排序，有待办 = PENDING，有历史 = APPROVED/REJECTED；整单被驳回时未到达的节点一律标记 REJECTED（沿用「剩余节点作废」语义）。**引擎是唯一真相**，这张表只是读模型，详情与 PDF 暂不受影响，09/12 再切。
- 单据②③④ 的 `withdrawTask` 仍走旧的签名集合逻辑，等 ticket 08 迁移。
- 测试接线：新增 `server/src/flow/flow-engine.test-harness.ts`（**真实引擎 + 内存 Repository + 种子定义打桩**），两个 spec 复用它注入 `FlowEngineService`；`task-engine.service.spec.ts` 的 `stepsRepo` 补 `delete()`（投影整表重建需要）。
- 错误文案沿用旧的「当前节点需角色 X，而非 Y」，避免前端与断言失配。
- 验证：`npx tsc --noEmit` 通过；**23 套件 / 266 测试全绿**，其中既有的 20 条工单引擎断言（4 节点链、驳回回草稿+剩余作废、重提重新生成、撤回门禁、阈值可配）在真实引擎下全部仍然成立。

- [ ] 提交按定义生成审批待办，通过 / 驳回 / 撤回的语义与改造前一致
- [ ] 驳回后剩余未办节点标记为「驳回作废」，与真实办理记录可区分
- [ ] 重提时重新生成完整审批链，不复用已作废节点
- [ ] 无人办理前发起人可撤回；已有办理动作后撤回被拒绝
- [ ] 工单状态字段不再承载流程态，流程态由流程实例表达
- [ ] `PENDING_CONFIRM`（B 线班长确认）保持在工单业务态，不迁入引擎
- [ ] 小程序与后台的待办、审批交互无功能回退
- [ ] 既有的工单引擎单测全部迁移并通过
