# ADR-001 · 小程序技术栈选型：微信原生 vs Taro

- 状态：已接受（2026-08-18，T05）
- 决策：**微信原生小程序**（非 Taro / uni-app）

## 背景

SPEC §1 将小程序技术栈列为"微信原生 / Taro（待定，ticket 阶段定）"。T05 需落地小程序壳与聊天 UI，需在 ticket 内敲定并记录。

## 决策理由

1. **已有主体直接开发**：项目已有未认证小程序（原始 ID `gh_d1ffdf155884`），原生工程即开即用，无编译链路与跨端抽象成本。
2. **MVP 界面简单**：群列表 + Telegram 风格聊天 + 表单（T06），原生 `wxml`/`wxss` 完全够用，无需引入 React/Vue 运行时。
3. **签名与取证依赖原生能力**：T06 手写签名（canvas→PNG）、图片/录像上传（时间戳水印）均深度依赖微信原生 `canvas`、`wx.chooseImage`/`wx.chooseVideo` API，原生调用最直接、无框架适配坑。
4. **真机调试直接**：原生工程用微信开发者工具即可调试，团队无跨端框架维护负担。
5. **团队规模小**：外协协作系统为单团队 MVP，无需多端复用诉求（PC 端已独立 React + Ant Design）。

## 代价（已接受）

- 若未来需覆盖其他平台（如支付宝小程序），需重写；但 MVP 明确仅微信小程序（Q1）。
- 原生无类型系统，靠 JS + 约定；通过 `utils/` 统一封装（request/api/auth）降低出错面。

## 结构约定

```
miniprogram/
  app.js / app.json / app.wxss      # 全局
  project.config.json                # 微信开发者工具配置
  sitemap.json
  utils/request.js                   # wx.request 封装（token 注入 + 401 重登）
  utils/auth.js                      # 登录流程（wx.login → /auth/login → 缓存 token）
  utils/api.js                       # 后端接口封装
  pages/index/                       # 群列表（未读红点）
  pages/chat/                        # 聊天界面（文本/图片气泡 + 轮询）
```

## 后端接口依赖

- 登录：`POST /auth/login`（code → token/roles/status）
- 群列表：`GET /chat/groups`（T05 补充，返回群 + 未读数 + 最后消息）
- 拉取消息：`GET /chat/groups/:groupId/messages?after=`
- 发送文本：`POST /chat/messages`
- 发送图片：`POST /chat/messages/media`（multipart）
- 标记已读：`POST /chat/groups/:groupId/read`
