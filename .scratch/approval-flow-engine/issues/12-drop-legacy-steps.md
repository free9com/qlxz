# 12 — Contract：下线旧审批节点表

**Parent:** `.scratch/qlxz/issues/10-approval-flow-engine.md`

**What to build:** 确认没有任何代码再读取或写入旧的审批节点表后，删除其实体定义与数据表，清理残留引用。这一步完成后，系统里只剩一套审批数据，不再有两套并行的真相。属于 expand–contract 的收尾，必须在所有迁移批次都绿之后才执行。

**Blocked by:** 11（存量数据一次性迁移与备份）

**Status:** DONE（2026-09-12）

### 与 ticket 11 的关系
ticket 11 的前置检查确认 `approval_steps` 为 **0 行**，全库（MySQL 仅 `qlxz` 一个 schema）与 `backup/*.sql` 九份转储均无存量审批记录，经确认**跳过 11**、直接执行本 ticket。因此不存在「备份表需要保留」的问题；回滚能力由迁移 027 的 `down()` 提供。

### 已完成（2026-09-12）
- **新增投影视图** `tasks/approval-steps.view.ts`：`ApprovalAction`（对外契约枚举）、`ApprovalStepView`（形状与旧实体逐字一致）、`projectApprovalSteps()`（引擎视图 → 审批节点）、`currentPendingStep()`。
- **按单据类型设门禁**：审批链只属于单据①；②③④ 的引擎节点是签署节点，投影返回空数组——与改造前「只有 ① 才会写 `approval_steps`」完全一致。
- **4 处读点全部改读引擎投影**：`TasksService.getDetail`（`TaskDetail.steps`）、`collectTodos`（@面板待办）、面板待办映射、`ArchiveService`（PDF 审批栏位——该处 ticket 09 已改读引擎，本次仅删掉已冗余的 `steps` 查询与姓名收集）。
- **写入路径移除**：`TaskEngineService.syncApprovalSteps` 整段删除（含 3 个调用点），`stepsRepository` 依赖随之移除。
- **顺带删除一处死门禁**：`withdrawTask` 里 ②③④ 分支的 `totalSteps > 0 && actedCount !== totalSteps` 检查。核实改造前 `approval_steps` 也只由单据①写入（`git show 28c2af1` 确认），故该分支恒不触发、删除后行为不变。刻意**未**移植为「引擎历史」判定——那会引入「②③④ 签署后不可撤回」的行为变更，超出本 ticket 的「去掉旧表、不动行为」范围。
- **实体与注册清理**：删除 `domain/approval-step.entity.ts`；从 `data-source.ts`、`domain.module.ts`、`tasks.module.ts`、`archive.module.ts` 移除注册。
- **迁移 027** `DropApprovalSteps1723700000027`：守卫式 `DROP TABLE`；`down()` 按迁移 000+002+009+010 声明过的形状（12 列 + 2 外键 + 1 索引，规范名 `FK_approval_steps_task` / `FK_approval_steps_assignee` / `IDX_approval_steps_task_seq`）重建空表。**已实测 `revert` → `run` 往返可用**。
- **旧常量清理**：移除已死的 `APPROVAL_CHAIN_BELOW` / `APPROVAL_CHAIN_ABOVE` / `approvalChainForAmount` / `ApprovalNode`。`flow-definitions.seed.spec.ts` 的等价锁改为字面量期望（锁的语义保留，引用从旧常量换为 `ROLE_CODE` 列表）。
- **测试**：新增 `approval-steps.view.spec.ts`（11 条，锁住字段集合、列表 key 唯一性、排序、各状态映射、类型门禁）；`tasks.service.spec.ts` 新增 2 条，直接断言详情接口返回的 `steps`（①为 4 个待办节点、②③④为空）。
- **验证**：`tsc --noEmit` 0 error；**24 套件 / 285 测试全绿**（较 ticket 10 的 272 条 +13）；`npm run build` 成功；构建产物在 3100 端口启动冒烟 `/health` 200、无 DI 报错；迁移 027 已在库执行，`approval_steps` 已消失、`flow_*` 六表完好。

### 遗留
- **签署角色常量保留**：`SIGN_ROLES_TASK/QUANTITY/ACCEPTANCE` 与 `rolesForType()` **仍在使用**（`TaskEngineService.signRolesFor` 校验签署角色、@面板判断待签角色），不满足「无残留引用」前提，故未随本 ticket 删除。待签署链也改为从引擎定义读取后再行移除（属 ticket 08 的收尾）。
- **人工冒烟未执行**：当前库 `tasks` 表只有 4 条 B 线任务、无任何单据①，且 `admin` 不在任何工作群、只持有 `PROJECT_ADMIN` 全局角色。脚本化造数需临时改动群成员与角色授权，代价与风险不划算，故留给人工。

- [x] 全库检索确认无残留的读取、写入与实体引用（`stepsRepository` / `ApprovalStep` / `approval_steps` 在生产代码中均为 0）
- [x] 旧代码常量（审批链）连同其回归测试的引用一并移除，新定义的等价锁已覆盖其语义
- [x] 实体与数据表删除，纳入迁移且可回滚（revert → run 已实测）
- [x] 备份表：无（存量 0 行，ticket 11 跳过）
- [x] 全量构建与测试通过
- [ ] 后台与小程序的关键流程手工冒烟通过 ← **待人工**
