# T03 · 工单状态机与审批流引擎

**Blocking**: T06, T07, T08
**Blocked by**: T01, T02

## 目标
实现 SPEC §5.3 状态机 + 两类流程线（A: ①②③④ / B: ②③④）+ 金额分支（阈值可配）+ 驳回/撤回规则 + 单据③分段锁定权限 + 同人兼角色去重签名逻辑。流程代码固化（无编排引擎）。

## 验收
- 单测覆盖：A 线 <5万/≥5万 两条审批链、B 线、驳回重提、撤回、越权改他人段落被拒、同人双角色只签一次

## 状态：DONE（2026-08-18）
- 新增 `server/src/workorders/` 模块（纯领域引擎层，无 HTTP controller，留待 T06/T08 接 controller）：
  - `workflow.definition.ts`：审批链/签署角色定义 —— ① 审批单两条金额分支链（<5万 vs ≥5万）、②③④ 签署角色集合；`approvalChainForAmount` 按阈值选链
  - `work-order-engine.service.ts`：`WorkOrderEngineService` 实现 SPEC §5.3 状态机 —— 发起(草稿)/提交(生成审批链或进入签署)/审批(串行推进+角色校验)/驳回(回草稿+剩余节点作废)/重提(从头生成链)/撤回(无动作前)/签名(同人兼角色去重 order+user 唯一)/完成签署(角色齐备判定)/单据③分段锁定(改自己段落,越权改他人被拒)；金额阈值读 `configs.fee_threshold`（默认 5 万）
  - `workorders.module.ts`：`forFeature` 注册 WorkOrder/ApprovalStep/Signature/OrderSegment/Config，已 import 进 `app.module.ts`
- 单测：`work-order-engine.service.spec.ts` 16 个用例全绿，覆盖验收全部场景；全量 37 测试通过，`tsc --noEmit` 通过
- 遗留：审批节点的 assignee 解析（角色→具体用户）未在此实现，属 T02 角色数据与 T06 交互层；B 线定时器生成/维修班长确认派发逻辑属 T07
