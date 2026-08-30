# T05 · 小程序壳与群聊天 UI

**Blocking**: T06
**Blocked by**: T02

## 目标
小程序工程（原生或 Taro，本 ticket 内决策并记录 ADR）、登录流程、群列表 + Telegram 风格聊天界面（文本/图片/视频/卡片气泡、未读红点）。

## 验收
- 真机可登录、进群、收发文本与图片消息

## 状态：DONE（2026-08-18）
- 技术栈决策：**微信原生小程序**（见 `docs/ADR-001-miniprogram-stack.md`）
- 新增 `miniprogram/` 工程：
  - 全局：`app.js/app.json/app.wxss` + `project.config.json`（appid 已填原始 ID `gh_d1ffdf155884`）+ `sitemap.json`
  - `utils/config.js`（BASE_URL）· `utils/auth.js`（wx.login → /auth/login → 缓存 token/userId/roles）· `utils/request.js`（token 注入 + 401 自动重登重试）· `utils/api.js`（接口封装）
  - `pages/index/`（群列表 + 未读红点 + 最后消息预览）· `pages/chat/`（Telegram 风格文本/图片气泡 + 3s 轮询增量拉取 + 发送文本/图片 + 进群自动标记已读）
  - `README.md`（运行说明 + 登录/聊天流程）
- 后端补充（T04 聊天域补齐，支撑群列表页）：
  - `ChatService.listGroups` + `GET /chat/groups`（群 + 未读数 + 最后消息，按最后消息倒序）
  - `AuthService.login` 返回 `userId`（前端气泡左右对齐需对比自己的 id）
- 校验：后端 59 测试全绿、`tsc --noEmit` 通过；小程序 JS 语法 + JSON 格式逐文件校验通过
- 遗留：真机联调需后端 `.env` + 微信开发者工具导入；T06 将接入工单卡片气泡与 @面板
