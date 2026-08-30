# T06 · "@"面板与四类单据表单 + 手写签名

**Blocking**: T08
**Blocked by**: T03, T04, T05

## 目标
@角色驱动面板；四类单据的填写/审批/签字页面（字段严格按 `docs/form-templates.md`）；签名 canvas→PNG 上传；单据③多人分段编辑 UI（他人段落只读）；图片/录像上传（时间戳水印）；提交后卡片回流聊天室。

## 验收
- 四单完整走通填写→签署→完成；越权编辑被 UI+接口双重拦截

## 状态：DONE（2026-08-19）

### 后端（`server/src/workorders/` 交互层，复用 T03 引擎）
- `workorders.controller.ts`：HTTP 端点（全部 JWT）—— `GET /panel`（@面板）、`POST /`（创建）、`GET /:id`（详情）、`POST /:id/submit|approve|withdraw|sign|complete`、`POST /:id/segments` + `PUT /segments/:segmentId`（③分段，越权拒绝）、`POST /:id/attachments`（图片/录像/盖章件）、`POST /signatures/upload`（签名图）
- `workorders.service.ts`：`WorkOrdersService` 编排层 —— @面板（角色→操作映射 + 待办收集，待办置顶）；创建（发起角色校验：仅维修班长可发起四单；②③④从上游继承外协单位/合同编号）；提交自动生成单据编号并回流卡片（ORDER_CARD）；审批/签名前校验群成员 + 用户角色（接口层拦截，引擎层二次拦截）；单据③分段 author 越权双拦截；盖章件仅验收单可传
- `workorders.dto.ts`：DTO（class-validator，与四类单据字段对齐）
- `watermark.service.ts`：图片时间戳水印（sharp 叠加右下角时间戳；失败降级原图）；录像 MVP 记录时间戳元数据不逐帧
- `workorders.module.ts`：注册 controller/service/水印，import ChatModule + UsersModule
- 依赖：新增 `sharp`
- 单测：`workorders.service.spec.ts` 6 用例全绿（@面板角色映射、非成员拒绝、发起角色校验、分段越权拦截、签名上传）；全量 66 测试通过，`tsc --noEmit` 与 `nest build` 通过

### 小程序（`miniprogram/`）
- `utils/api.js`：工单接口封装（panel/createOrder/getOrder/submit/approve/withdraw/sign/complete/upsertSegment/updateSegment/uploadSignature/uploadAttachment）
- `utils/roles.js`：角色/单据类型/状态 中文名映射
- `pages/chat/`：@按钮 + 键入 `@` 弹角色驱动面板（待办置顶 + 发起操作）；工单卡片气泡（标题 + 状态），点击进详情
- `pages/order-form/`：四类单据动态表单（字段按 `form-templates.md` 驱动，picker/date/textarea），保存草稿后跳详情
- `pages/order-detail/`：单据详情（基本信息 + 审批链 + 签署列表 + ③分段编辑[自己的可编辑/他人只读] + 附件取证上传 + 操作按钮按角色/状态动态显示）
- `components/sign-canvas/`：手写签名组件（canvas 手写 → 导出 PNG → 上传 → sign）
- `app.json`：注册 order-form / order-detail 页面
- 校验：JS 语法 + JSON 格式逐文件通过

### 遗留
- 真机联调需后端 `.env` + 微信开发者工具；签名/附件的对象存储为本地磁盘（COS 替换属 T08）
- 单据③段落级附件（segment_id）后端已支持，UI 暂只挂工单级附件
- 审批节点 assignee 解析（角色→具体用户）与 B 线定时器生成/维修班长确认派发属 T07
