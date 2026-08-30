# T01 · 后端骨架与认证

**Blocking**: T02, T03
**Blocked by**: —

## 目标
NestJS 项目骨架可跑通：配置管理、MySQL（TypeORM/Prisma 二选一，实现时定）、Redis、对象存储客户端封装；微信小程序登录（code→openid→User 绑定）；JWT 会话；角色中间件（一人多角色）。

## 验收
- 小程序端调用登录接口返回 JWT 与角色列表
- 未绑定用户首次登录进入待激活态（由管理员在后台关联）
- 健康检查 + 基础日志/错误格式统一

## 状态：DONE（2026-08-16）
- 工程：`server/`（NestJS 11 + TypeORM + MySQL + Redis 配置 + Jest）
- 19 个单测全绿，`tsc --noEmit` 通过
- 交付：env.validation、AuthService(login code→openid→User 绑定/待激活)、JwtStrategy、RolesGuard/Roles 装饰器、WechatService、UsersService、HealthController、AllExceptionsFilter、formatError
- 遗留（属 T02）：`UsersService.getRoles` 暂返回空数组，待 UserRole 关联落地；对象存储仅配置，上传逻辑在 T06/T08
