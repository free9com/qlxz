# 轻联协作 — 微信小程序

外协协作系统的小程序端（原生）。本目录用微信开发者工具打开即可运行。

## 技术栈

微信原生小程序（见 `docs/ADR-001-miniprogram-stack.md`）。

## 目录结构

```
miniprogram/
  app.js / app.json / app.wxss      # 全局
  project.config.json                # 开发者工具配置（appid 已填原始 ID）
  sitemap.json
  utils/
    config.js                        # BASE_URL 后端地址
    auth.js                          # 登录（wx.login → /auth/login → 缓存 token/userId）
    request.js                       # wx.request 封装（token 注入 + 401 重登）
    api.js                           # 后端接口封装
  pages/
    index/                           # 群列表（未读红点）
    chat/                            # 聊天界面（文本/图片气泡 + 3s 轮询）
```

## 运行前提

1. 后端已启动（`server/`，默认 `http://127.0.0.1:3000`）。
2. 微信开发者工具导入本目录。
3. 开发阶段 `project.config.json` 已设 `urlCheck: false`，可请求本地后端；真机预览请将 `utils/config.js` 的 `BASE_URL` 改为局域网 IP 或正式域名，并开启开发者工具「不校验合法域名」。

## 登录流程

- `app.js onLaunch` 静默 `ensureLogin()`。
- 首次进入：`wx.login` 取 code → `POST /auth/login` → 返回 `{ token, status, roles, userId }`。
- `status === 'ACTIVE'` 缓存 token + userId；`status === 'PENDING'` 表示待管理员激活，无 token。

## 聊天

- 群列表 `GET /chat/groups`（含未读数 + 最后消息）。
- 进入聊天页：先 `GET /chat/groups/:id/messages?limit=50` 拉历史，之后每 3s `?after=lastId` 增量轮询。
- 发送文本 `POST /chat/messages`；发送图片走 `wx.uploadFile` → `POST /chat/messages/media`。
- 未读红点在群列表展示，进入聊天页自动 `POST /chat/groups/:id/read` 清除。

## 验收对应（T05）

- 真机可登录：`ensureLogin` 流程 + token 缓存。
- 进群：群列表 → 聊天页。
- 收发文本与图片：文本 `sendText`、图片 `chooseImage` + 上传。
