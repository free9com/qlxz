# 10 — 催办载体迁至待办表

**Parent:** `.scratch/qlxz/issues/10-approval-flow-engine.md`

**What to build:** 超时催办的计时与累计次数原本挂在旧的审批节点上，改为挂到引擎的待办任务上。定时扫描与推送规则保持不变：24 小时与 48 小时各催一次，最多两次。用户感受到的催办行为不应有任何变化，只是数据来源换了。

**Blocked by:** 07（单据①改走引擎）

**Status:** DONE（2026-09-12）

### 已完成（2026-09-12）
- `flow_tasks` 新增 `reminded_at` / `remind_count`（实体 + 迁移 `1723700000026-FlowTaskRemindFields`，守卫式加列、可回滚）。父工单 D1 早已规划这两个字段，此前只写在规格里、未落库。
- `NotificationService.checkReminders` 改读 `flow_tasks`（`flowStatus = RUNNING`）：24h 第一次、48h 第二次、最多两次的规则逐字保留，含「未指派处理人则跳过」。
- 返回值 `ReminderResult.stepId` → `taskId`（即 `flow_tasks.id`）。该字段只在本服务内部与单测中使用，无前端/接口消费方，改名不触及对外形状。
- 幂等：先累加次数落库、再推送；重复扫描既被「已催满两次」挡住，也被第二次的 48h 门槛挡住（新增单测固化）。
- 「已办结不再催办」由表语义天然保证：办结的待办归档进 `flow_his_tasks` 并从 `flow_tasks` 删除，扫描只读待办表；另加 `flowStatus ≠ RUNNING` 过滤兜底。
- **顺带迁移每日待办摘要**（`sendDailySummary`）：它与催办同源、共用同一个仓库依赖，留在 `approval_steps` 会挡住 ticket 12 的「确认无残留读取」。计数语义不变（按 `assigneeId` 聚合待办数）。
- `ScheduleModule` 的 `forFeature` 由 `ApprovalStep` 换成 `FlowTask`——`ScheduleService` 本就不读 `ApprovalStep`，至此 `schedule` 模块与旧审批表彻底解耦。
- 测试接线：`notification.service.spec.ts` 的 mock 由 `stepsRepo` 换成 `flowTasksRepo`，`seedStep` → `seedFlowTask`。新增 6 条用例：首次催办 / 二次催办 / 达上限不再催 / 已办结跳过（非 RUNNING 与未办结混合）/ 重复扫描幂等 / 摘要不计已办结。
- 验证：`npx tsc --noEmit` 通过；**23 套件 / 272 测试全绿**（较 07 的 266 条 +6）；迁移 `1723700000026` 已执行，`flow_tasks.reminded_at` / `remind_count` 已在库且类型、注释与实体一致。

### 遗留（不在本次范围，需业务确认）
引擎待办在生产代码里**从未解析到具体办理人**：`flowEngine.start()` 只在调用方传 `participants` 时才把 `assigneeId` 落到待办上，而 `TaskEngineService.submitTask` 不传（`participants` 仅出现在 spec 中），于是待办 `assigneeId` 恒为空，催办按既有规则会全部跳过。

这不是本次迁载体引入的：改造前 `approval_steps.assignee_id` 也只在审批动作发生时写入，待办态同样为空，故两边行为一致、无回退。要让催办真正生效，需在提交时把「群内持有该节点角色的成员」作为 `participants` 传入（ticket 05 已具备该能力）。

- [x] 待办任务承载上次催办时间与已催次数
- [x] 定时扫描改读待办表，推送时机与次数规则不变
- [x] 同一待办不会因重复扫描而被重复催办
- [x] 已办结的待办不再进入催办扫描范围
- [x] 单测覆盖：首次催办、二次催办、达到上限后不再催、已办结跳过
