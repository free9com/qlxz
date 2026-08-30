# T02 · 领域模型与组织数据

**Blocking**: T03, T04, T05
**Blocked by**: T01

## 目标
按 SPEC §7 落全部实体与迁移：User/Role/UserRole/Project/Contractor/ChatGroup/GroupMember/Message/WorkOrder/OrderSegment/ApprovalStep/Signature/Attachment/ScheduledOrderTemplate/Config。

## 验收
- 迁移可重复执行；实体关系与 SPEC 一致
- WorkOrder 支持 parent_id 串联 ①→②→③→④

## 状态：DONE（2026-08-16）
- 实体：`server/src/domain/` 下 14 个实体 + 既有 `users/user.entity.ts`，共 15 个，经 `domain.module.ts` 统一 `forFeature` 注册（`app.module.ts` 已 import）
  - 组织/用户域：`Role`(code/name，含 ROLE_CODE 常量) · `UserRole`(user/role/project_id 唯一，project_id 空=全局角色) · `Project` · `Contractor`(含 contract_no)
  - 聊天域：`ChatGroup`(project_id 唯一) · `GroupMember`(group/user 唯一) · `Message`(type 枚举含 ORDER_CARD，ref_order_id 关联工单)
  - 工单域：`WorkOrder`(type[1-4]/parent_id 串联/status 状态机/附表2+10 字段/amount_estimate) · `OrderSegment`(作者分段) · `ApprovalStep`(step_role/assignee/action) · `Signature`(role+image_key+signed_at) · `Attachment`(kind[IMAGE|VIDEO|SEAL]/segment_id 可空/watermarked) · `ScheduledOrderTemplate`(cycle) · `Config`(key/value)
- 迁移：引入 TypeORM 迁移基础设施 —— `src/data-source.ts`（CLI 数据源）、`src/migrations/1723700000000-InitSchema.ts`（全表 + 外键/索引）、npm scripts `migration:run/revert/generate`；`app.module.ts` 生产禁用 synchronize 改用迁移
- 接通 `UsersService.getRoles`（T01 遗留）：`user_roles` join `roles` 返回 code 列表，补单测
- 验证：`tsc --noEmit` 通过；21 个单测全绿（新增 users.service.spec）；data-source 加载 15 实体、迁移文件可 import
- 遗留：真实 MySQL 未连（无 `.env`），迁移仅静态/加载验证，未实跑 `migration:run`；ESLint v9 flat config 缺失为 T01 遗留项目级问题（未在本次处理）
