# T04 · 聊天服务

**Blocking**: T06
**Blocked by**: T02

## 目标
项目群消息收发（轮询或 WebSocket，实现时定）、消息类型含工单卡片、未读数、按群+时间+关键字检索、文件上传限制（图10MB/视频200MB）、群成员权限校验。

## 验收
- 非群成员读写被拒；超限文件被拒；检索仅管理员/本群成员

## 状态：DONE（2026-08-18）
- 新增 `server/src/chat/` 模块（HTTP 轮询方案，WebSocket 留待二期）：
  - `chat.service.ts`：`ChatService` 发消息（文本/工单卡片/媒体）、列消息（after 增量轮询 / before 翻页游标）、未读数（不含自己发的）、标记已读、检索（关键字 LIKE + 时间范围）
  - `file-limits.ts`：大小限制常量与校验（图 ≤10MB、视频 ≤200MB，超限抛 400）
  - `storage.service.ts`：对象存储封装（MVP 本地磁盘实现，接口对齐 COS，T06/T08 可替换为 COS 实现）
  - `group-member.guard.ts`：群成员权限守卫（非成员 403）
  - `chat.controller.ts`：HTTP 端点（JWT + 群成员守卫），媒体上传经 multer FileInterceptor
  - `chat.dto.ts`：DTO（class-validator 校验 + transform）
- 领域：新增 `GroupReadState` 实体（`group_id + user_id` 唯一，`last_read_message_id`）+ 迁移 `1723700000001-AddGroupReadState`；注册进 `domain.module.ts` / `data-source.ts`
- `UsersService.hasRole`：轻量角色判定（供管理员跨群检索）
- 单测：`chat.service.spec.ts`（16 用例）+ `file-limits.spec.ts`（6 用例）全绿；全量 57 测试通过，`tsc --noEmit` 与 `nest build` 通过
- 依赖：新增 `@types/multer`（devDependency）
- 遗留：对象存储为本地磁盘实现，COS 对接属 T06/T08；WebSocket 实时推送属二期，MVP 用轮询
