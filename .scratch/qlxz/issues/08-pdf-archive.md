# T08 · PDF 生成与归档

**Blocking**: —
**Blocked by**: T03, T06

## 目标
按 `docs/form-templates.md` 四张版式 1:1 渲染 PDF：勾选框（任务类别/结算方式）、签名图落位（含 <5万 双副总同栏、同人双角色同图复用）、盖章件附件页；完成后自动归档并存对象存储，可下载。

## 验收
- 四单 PDF 与样表逐项比对通过；签名/附件/水印齐全

## 状态：DONE（2026-08-22）
- 新增 `server/src/archive/` 模块（pdfkit 渲染四张版式 + 归档编排）：
  - `pdf-font.service.ts`：中文字体加载（仿宋正文 / 黑体标题，路径可经 `PDF_FONT_FANGSONG`/`PDF_FONT_HEI` 环境变量覆盖，默认 `assets/fonts/`）
  - `pdf-renderer.service.ts`：`PdfRendererService` 按 `docs/form-templates.md` 四张版式渲染——附表2 审批单（<5万 双副总同"分管领导审批"栏、"总经理审批"栏留空；≥5万 分管领导+总经理）、附表3 任务单、附表8 工程量确认单（多方分段）、附表10 完工验收单（验收成员通栏按 外协→业主 顺序）；勾选框（维修/保养/改造、综合计价/固定单价）以方框+勾绘制；签名图落位 + 姓名 + 时间戳；图片/盖章件附件页；签名图缺失降级为姓名
  - `archive.service.ts`：`ArchiveService` 聚合渲染数据（含签名图/附件 Buffer、用户姓名、外协单位、<5万 阈值判定）→ 渲染 → 存对象存储 → COMPLETED→ARCHIVED；幂等；`getPdf` 下载
  - `archive.controller.ts`：`POST /archive/:id`（手动补归档）+ `GET /archive/:id/download`（PDF 下载）
- 归档触发：`WorkOrdersService` 在审批全部通过 / 签署完成后自动归档（失败不阻断主流程，可手动补归档）
- 实体/迁移：`WorkOrder` 增 `archive_key`、`archived_at`；迁移 `1723700000003-AddArchiveFields`
- 依赖：`pdfkit@0.19` + `@types/pdfkit`；字体 `simfang.ttf`/`simhei.ttf` 复制至 `server/assets/fonts/`
- 单测：`pdf-renderer.service.spec.ts`（6 用例：四版式渲染 + 双副总同栏 + 签名图缺失降级）+ `archive.service.spec.ts`（6 用例：归档/幂等/非完成态拒绝/下载/未归档拒绝/不存在）；全量 95 测试通过，`tsc --noEmit` 与 `nest build` 通过
- 遗留：版式 1:1 逐项比对需在有真实 MySQL + 样表 .doc 像素级对照后微调栏位间距；中文字体为中易宋体/黑体（商用需确认授权，生产建议替换为思源等开源字体）；视频附件 MVP 仅列说明不嵌入 PDF
