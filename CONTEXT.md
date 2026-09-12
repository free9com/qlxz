# 轻联协作 — 项目上下文

## 一句话
基于微信小程序的 BBS 式（Telegram 风格）外协协作聊天室，聊天内容入库；聊天中输入 "@xx" 按发布者角色触发外协工单的生成/领取/审批，四类单据走审批流，手写签名，工作内容可附图/录像取证，最终按指定格式打印为 PDF 存档。PC 端做后台与工单管理（含定时工单）。

## 已敲定决策（Round 1, 2026-08-15）

| # | 决策 | 结论 |
|---|------|------|
| Q1 | 载体 | 微信小程序 |
| Q2 | MVP 边界 | 核心闭环：聊天 + @工单 + 四类单据流转 + 手写签名 + PDF 存档 + PC 基础工单管理；**不做**可视化编排与动态表单（流程改为数据驱动：定义/节点/跳转落库，网关按条件表达式选路），定时工单在 MVP 内 |
| Q3 | 组织角色 | PC 后台管理员手工录入；外协单位为少数固定合作方 |
| Q4 | 技术栈 | 后端 NestJS（+ MySQL + Redis + 对象存储待确认）；部署待确认 |
| Q5 | 视频取证 | MVP 做录像上传（时间戳水印防篡改）；实时直播放二期 |

## 角色表（修正版, 2026-08-16）
维修班长 / 部门经理 / 副总 / 外协员工 / 外协负责人 / 业主现场代表 / 现场负责人 / **项目管理员**（PC 后台管理 + 手动派发免费工单）；**一人可多角色，一个角色可多人**。

## 两类合同流程
- 按实支付 / 零星维修：1 任务审批单 → 2 任务单 → 3 工程量确认单 → 4 完工验收单
- 定时保养 / 派发工单不产生费用：**定时器生成 或 项目管理员手动生成** 2（维修班长确认）→ 3 → 4（跳过 1）

## 四类单据审批链
1. **任务审批单**：维修班长填 → 主管部门经理 → 合同管理部门经理 → 主管部门副总 → 合同管理部门副总（依次）
2. **任务单**：维修班长填 → 外协项目负责人 + 业主现场代表/现场负责人签字（两角色可能同一人）
3. **工程量确认单**：维修班长填；实际工作内容可由甲方现场人员/外协工作人员/外协项目负责人填写（可改自己的，不能改别人的，可附图/录像）→ 外协项目负责人 + 业主现场代表/现场负责人签字
4. **完工验收单**：维修班长填 → 外协工作人员 + 外协项目负责人 + 业主现场代表/现场负责人 + 现场负责部门经理签字

## 已敲定决策（Round 2, 2026-08-15）

| # | 决策 | 结论 |
|---|------|------|
| Q6 | 小程序主体 | 已有未认证小程序，原始 ID `gh_d1ffdf155884`；**行动项：尽快完成企业认证 + 工信部备案**（订阅消息/上线的前置条件） |
| Q7 | 聊天室结构 | **每项目一群**；成员 = 该项目外协人员 + 甲方相关人员；工单归属发起时所在的群，权限按群隔离 |
| Q8 | @交互 | 输入 `@` 弹角色驱动面板 → 进表单 → 提交后以卡片消息回流聊天室，相关人点卡片处理 |
| Q9 | 提醒通道 | 订阅消息（引导用户批量订阅）+ 应用内红点 + 每日待办摘要；MVP 不接短信 |
| Q10 | 签字去重 | 同一人兼任现场代表/负责人时只签一次，PDF 两个栏位渲染同一签名图 |
| Q11 | 单据样表 | 有既定纸质格式，需 1:1 复刻为 PDF；已提供《设备外协维修改造任务审批单》样表 `G:\BaiduNetdiskDownload\设备外协维修改造任务审批单工单.doc`；其余三张样表待提供 |

## 已敲定决策（Round 3, 2026-08-16）

| # | 决策 | 结论 |
|---|------|------|
| Q12 | 驳回/撤回 | 驳回→回到发起人"草稿"态，改完重新提交、审批链从头走；无人审批时发起人可撤回；单据 3 驳回后各方已填内容保留，各自只能改自己的 |
| Q13 | 时效 | 超时 24h/48h 各催办一次（订阅消息）；无自动通过，系统只记录时间戳 |
| Q14 | 定时/免费工单 | 支持 周/月/季度/半年/年 周期，后台可配置模板；**定时器自动生成 或 项目管理员手动生成**；生成后**维修班长确认**再正式派发 |
| Q15 | PC 端 | 管理员 + 经理级可在 PC 审批/看台账；前端 **React + Ant Design** |
| Q16 | 聊天留存 | 消息永久留存；图片 ≤10MB、视频 ≤200MB；支持按群+时间+关键字检索，仅管理员和本群成员可查 |

## 已敲定决策（Round 4, 2026-08-16）—— 样表对齐

| # | 决策 | 结论 |
|---|------|------|
| Q17 | 审批单审批链（最终版） | **<5 万**：使用部门意见(=主管部门经理) → 实施部门意见(=合同管理部门经理) → 主管部门副总 → 合同管理部门副总；**≥5 万**：使用部门意见 → 实施部门意见 → 分管领导 → 总经理。PDF 栏位沿用样表名称；<5 万时两位副总签在"分管领导审批"栏（栏内两个签名），"总经理审批"栏留空 |
| Q18 | 金额阈值 | 5 万为默认阈值，后台可配置 |
| Q19 | 任务单外协签字人 | = 外协项目负责人（系统按项目自动带出）；外协单位信息从上游单据自动继承 |
| Q20 | 验收单签字 | PDF 保持样表"验收成员签字"通栏样式；系统内按角色收集签名（外协员工/外协负责人/现场代表/现场负责人/部门经理），通栏内按 外协→业主 顺序排列，每签名带角色+时间戳 |
| Q21 | 盖章件 | 验收单支持上传盖章件照片（非必填），PDF 存档时作为附件页附后 |

## 版式 Primary Source
`docs/form-templates.md`（由企业标准 QG/WS 01.01-2022 附表 2/3/8/10 解析而来，一份 .doc 含全部四张单据）

## 状态
Spec 已确认并固化：`docs/SPEC.md`（v1.0, 2026-08-16）。Tickets 已拆：`.scratch/qlxz/issues/01-09`（含 blocking 依赖）。下一步：每个 ticket 开 fresh session 执行 /implement（内部 TDD + code-review）。

### T09 · PC 管理后台（2026-08-22 完成）
- 后端：`server/src/admin/`（用户/角色/外协单位/项目/群成员/配置/跨群台账管理）、`POST /auth/password-login`（PC 账号密码登录）、用户表新增 `username`/`password_hash`、migration seed 12 角色 + 初始管理员 `admin/admin123`、CORS 启用。
- 前端：`admin-web/`（React + Vite + AntD + TS），登录 + 8 个管理页（用户/角色/外协单位/项目/群成员/工单台账/定时模板/聊天检索/系统配置）。
- 验证：后端 105 测试通过；前端 `npm run build` 通过。

### T07 补全 · 定时器自动生成工单（2026-08-31 完成）
- 接入 `@nestjs/schedule` v5.0.1（CJS 版，兼容当前 Jest 配置）：`ScheduleModule.forRoot()` 启用调度，`ScheduleService.generateScheduledTasks()` 每日 05:00（`SCHEDULE_GENERATE_CRON` 环境变量可覆盖 cron）扫描到期模板生成 ②任务单（PENDING_CONFIRM 待班长确认）。
- 复用现有 `generateFromTemplates` 的 lastGeneratedAt 周期判定，重复触发天然幂等；手动触发端点 `POST /schedule/run/generate` 保留。
- 注意：进程内调度，需服务端进程常驻；单实例部署无重复生成问题（多实例需加分布式锁）。
- 验证：ScheduleService 单测 12 通过（含新增 cron 入口测试）。

### T07 修复 · 占位系统用户（2026-08-31 完成）
- 问题：定时生成 `creatorId=0` 触发 `tasks.creator_id` 外键约束失败；`chat_messages.sender_id` 同样不允许 0。
- 修复：新 migration `1723700000015-SeedSystemUser` seed `username='system'` 占位用户（不可登录），`ScheduleService` 懒加载并缓存其 id 作为定时工单 `creatorId`（自然兼容下游 chat 消息 senderId）。
- 坑：该用户 `openid` 必须用专用值 `'system'`——`users.openid` 有唯一索引，0004 已用 `openid=''` 插入 admin，沿用 `''` 会让 `INSERT IGNORE` 静默失败（0 行，migration 却记成功）。已手动补插（id=4）。
- 部署：升级后**必须** `npm run migration:run` 应用新迁移，否则"立即生成 / 05:00 cron"会因占位用户缺失抛错。
- 验证：ScheduleService 单测 13 通过（含新增"使用占位系统用户作 creatorId"断言）；全量 124 测试 + build 全绿。

### T07 补全 · 模板操作列 + 指定生成时间（2026-08-31 完成）
- 前端定时模板表格新增每行"操作"列：**修改 / 删除 / 生成定时工单**；"修改"复用新建模板弹窗（`PATCH /schedule/templates/:id`），"删除"带二次确认（`DELETE /schedule/templates/:id`）。
- "生成定时工单"弹出弹窗**必选生成时间**（`POST /schedule/templates/:id/generate`，body `{ at }`）：该时间作为工单计划开工时间（`plannedStartAt`），并重置模板 `lastGeneratedAt` 使后续自动周期从该时间起算；手动触发不受周期到期限制。
- 后端新增 `UpdateTemplateDto` / `GenerateTemplateDto`（`at` 为 ISO 8601，缺省取当前时刻），三个端点均限项目管理员。
- 验证：ScheduleService 单测 21 通过（新增 8 条：更新/删除/指定时间生成/权限门禁）；后端 build + 前端 `npm run build` 全绿。

### T07 补全 · 定时工单列表（2026-08-31 完成）
- 定时模板页工具栏"立即生成定时工单"改为**"定时工单"**，点击弹出该项目定时工单全景列表（Segmented 切换 全部/已生成/计划生成）。
- 后端新增 `GET /schedule/tasks?projectId=`（`ListScheduledTasksQueryDto`）+ `ScheduleService.listScheduledTasks()`：合并两类数据——**已生成**（该项目 `source=SCHEDULED` 的②任务单，带编号/工单状态/生成时间/计划开工时间）+ **计划生成**（启用模板按 `lastGeneratedAt + 周期天数` 推算的下次计划，未生成过则为 null 表示下次定时扫描即生成；禁用模板不列入）。
- 原"立即生成"能力保留在弹窗内（"立即生成到期工单"，仍走 `POST /schedule/run/generate`），生成后自动刷新列表。
- 验证：ScheduleService 单测 31 通过（新增 2 条列表用例）；后端全量 134 测试 + 前端 `npm run build` 全绿。

### T07 修正 · 定时模板字段归属（2026-09-01 完成）
- 决策：**外协单位 / 合同编号 = 项目属性**（项目确定即定），模板中"保留但默认带出项目值、可覆盖"；**结算方式不进模板也不进项目**，生成工单后由维修班长在工单确认页填写；**金额估算**属单次工单估算，仍逐模板配置。
- 前端：模板弹窗移除"结算方式"；弹窗内切换"所属项目"自动带出该项目的乙方单位与合同编号（`projectDefaultsOf`），编辑模板时已存值优先、缺失回落项目值；原先"选外协单位带出单位合同编号"逻辑删除（合同编号以项目关联合同为准）。
- 后端：`AdminService.ProjectItem` / `decorateProject` 补 `contractNo`（join 关联合同）；`ScheduleService` 注入 `projectsRepository`/`contractsRepository`，新增 `applyProjectDefaults()`——模板未配置（含历史模板）时生成工单继承项目的 `contractedCompanyId` 与合同编号，`generateFromTemplates` / `generateTemplateNow` / `generateManual` 三条生成路径均生效。
- 验证：ScheduleService 单测新增 3 条项目属性兜底用例；后端全量 156 测试 + 前端 `npm run build` 全绿。
- **坑（已踩）**：给 service 新增 `@InjectRepository(X)` 时，必须同步把实体加进所在模块的 `TypeOrmModule.forFeature([...])`，否则 Nest DI 解析失败、整个后端起不来（表现为所有接口 502/登录失败）。**单测发现不了**——`Test.createTestingModule` 是手工 `useValue` 提供仓库的；`nest build` 也不报错。本次漏注册 `Project`/`Contract` 导致后端崩溃，已补。
- 另注：`nest build` 产物在 `dist/src/main.js`（不是 `dist/main.js`），后台启动时用 `node dist/src/main`。

### 单位表合并（2026-09-01 完成）
- 背景：`contractors`（单位表，甲方/乙方，有完整 CRUD + 前端页面 + Excel 导入导出）与 `companys`（公司表，仅实体 + 建表迁移，无任何代码使用）语义重复。0007 迁移注释原本写明「不新建 companys 表」，0008 却建了它。
- 决策：**保留 `companys` 作为唯一单位表，删除 `contractors`**，所有关联重定向到 `companys`。
- 迁移 `1723700000016-MergeContractorsIntoCompanys`：
  1. `companys` 补 `contract_no`、`side` 两列；2. `contractors` 数据并入（同名单位不重复插入，`contact` → `contact_person`）；3. `tasks.contractor_id` → `tasks.company_id`、`projects.contracted_company_id`/`client_company_id` 外键全部改指向 `companys(id)` 并按新 id 重映射；4. 定时模板 `payload.contractorId` → `payload.companyId`；5. 删 `contractors` 表。
- 全栈重命名：`Contractor` → `Company`、`ContractorSide` → `CompanySide`、REST `/admin/contractors` → `/admin/companies`、前端页面 `Contractors.tsx` → `Companies.tsx`（菜单「外协单位」→「单位管理」，同时管甲方/乙方）。
- **注意**：`ROLE_CODE.CONTRACTOR_WORKER` / `CONTRACTOR_LEADER`（外协员工/外协负责人）是**角色编码**，与单位表无关，保持原名未动。
- 部署：升级后**必须** `npm run migration:run` 应用 016，否则新代码（引用 `companys`）连旧库（只有 `contractors`）会全部报错。
- 验证：后端 159 测试 + 前端 `npm run build` 全绿。
- 踩坑（MySQL 8.4.11）：`UPDATE t SET x = ... WHERE JSON_EXTRACT(col, '$.k') IS NOT NULL` 会报
  ER_PARSE_ERROR 1064（同样语句换成 `SELECT` 却正常，疑似 8.4 解析器行为）。迁移里改用
  `col->'$.k'` 语法糖并拆成 JSON_SET / JSON_REMOVE 两条语句，已验证可用。
- 踩坑（synchronize）：dev 的 `synchronize: true` 会抢在迁移前改表（本库就是先把
  `tasks.contractor_id` 改成了 `company_id`、给 `companys` 补了 `contract_no`/`side`、
  并删掉了 projects 的两个外键），但**不会**删掉无实体对应的 `contractors` 表。
  迁移 016 已按"列/表存在才做"逐段守卫，两种库状态下跑都正确。

### 组织架构重新 seed · 公司领导（2026-09-02 完成）
- 背景：此前 seed 的 242 条 PENDING 用户（含旧「公司领导」6 人）与用户新提供的组织架构图不符，已按新图全量清空重来。
- 处理：新脚本 `server/seed-leadership.cjs`（沿用 `seed-org.cjs` / `seed-ops.cjs` 的干跑 + `--apply` 约定）：
  1. 写前自动备份 `users` / `user_roles` 全表到 `backup/before-leadership-reseed-<时间戳>.sql`；
  2. 删除所有 `status='PENDING'` 用户（`user_roles` 由外键 `ON DELETE CASCADE` 级联）；
  3. 复用已有部门「公司领导」(id=3) 与职位「副总经理」(id=5)，新建 4 个职位；
  4. 写入图 1 的 6 位领导，openid 用 `pending_0001..0006`，status=PENDING。
- 现状：users 只剩 3 条真实账号（id=1 微信 `yh` / id=2 `admin` / id=4 定时占位 `system`）+ 6 位 PENDING 领导（id=244~249）。
- **坑（已踩）**：备份时 `String(Date)` 会产出 `Thu Oct 04 1973 00:00:00 GMT+0800 (中国标准时间)` 这类串，MySQL 解析不了、备份等于废的。必须手工格式化成 `YYYY-MM-DD HH:mm:ss.mmm`（脚本内 `sqlLiteral()` 已处理）。
- `server/org-data.js` 的 leadership 名单已同步为新 6 人（旧名单作废），否则重跑 `seed-org.cjs` 会把旧名字写回去。**注意**：该文件的 departments 块仍是图 2 的旧数据，尚未按新图校准。
- 验证：脚本干跑/实跑均通过，无 lint 错误。

### 清理 id>249 的用户（2026-09-02 完成）
- 背景：leadership reseed 之后又按另一张组织架构图写进了 55 条 PENDING 用户（id=250~304，部门为
  协调与服务 / 委管综合管理处 / 维修一班 / 维修二班 / 信息组 / 综合班组），本轮不需要。
- 处理：备份到 `backup/before-delete-users-after249-2026-09-02T17-24-39.sql`（users 55 条 /
  user_roles 0 条），随后删除这 55 条。9 张外键子表（user_roles / group_members / messages /
  signatures / approval_steps / tasks / task_segments / projects / group_read_states）命中均为 0 行，
  无业务数据受累。
- 现状：users 9 条 = 3 条真实账号（id=1 微信 `yh` / id=2 `admin` / id=4 `system`）+ 6 位 PENDING
  领导（id=244~249）。删除时建的部门/职位未清理（留待确认）。

### 设备部 seed（2026-09-02 完成）
- 脚本 `server/seed-equipment.cjs`（沿用干跑 + `--apply` + 写前备份约定），写入 58 人。
- 部门树：绍兴柯桥水务集团有限公司 → **设备部**(id=42) → 能源智慧管控中心(id=43, 16 人) /
  **维修中心**(id=37, 直属 1 人) → 维修一班(38, 17) / 维修二班(39, 10) / 信息班(40, 3) / 综合组(41, 5)；
  设备部直属 6 人。
- 复用/调整已有部门：维修中心原本直挂根部门，已改挂到设备部下；空部门「信息组」→「信息班」、
  「综合班组」→「综合组」（保留 id，不动外键）。
- openid 用 `pending_0100`~`pending_0157`（避开已用过的 0001~0061 段），users 现共 67 条
  （PENDING 64 条）。备份：`backup/before-equipment-seed-2026-09-02T17-34-47.sql`。
- **图实差 2 人**：图标注设备部 60 人、维修二班 12 人，但维修二班只列出 10 个姓名，故实写 58 人。
- 未标职位的 沈红军 / 金伟强 按同班补为「维修一班(机修工)」；吴张典 按原图标注为「维修三班(机修工)」。

### 定时模板表格：项目外键列 + 开始/完成时间（2026-09-03 完成）
- PC 后台 `/templates` 模板表格：新增常驻「项目」列（模板 `project_id` 外键指向 projects，展示项目名；原先仅在"全选所有项目"视图出现）；「上次生成」列改名「开始时间」；新增「完成时间」列。
- 后端字段：`scheduled_task_templates.last_generated_at` → `start_at`（开始时间，语义不变，仍是周期计时起点、生成工单时写入），新增 nullable 的 `completed_at`（完成时间）。迁移 `1723700000017-TemplateStartCompletedAt`。
- **注意**：dev 环境 `synchronize: true`，必须先跑迁移再启动服务，否则 synchronize 会直接 DROP 掉 `last_generated_at`（历史开始时间丢失）。
- 全栈同步：实体 + 迁移 + `CreateTemplateDto`/`UpdateTemplateDto`（`IsDateString`，传 null 清空）+ `ScheduleService`（创建/修改/生成/列表；`ScheduledTaskItem.lastGeneratedAt` → `startAt` 并补 `completedAt`）+ Excel 导入导出新增「开始时间」「完成时间」两列（新增 `parseDateTimeCell`，兼容 Date / Excel 序列号 / `YYYY-MM-DD[ HH:mm[:ss]]` 字符串）+ 前端类型与模板弹窗（两个 DatePicker，留空即清空）。
- 验证：后端全量 159 测试通过；前后端 `tsc --noEmit` 全绿。

### 定时工单：按区间批量生成 + 开工前一周提醒（2026-09-03 完成）
- **批量生成**：PC 后台 `/templates` 每行「生成定时工单」由「生成 1 个」改为「按区间批量生成」——弹窗带出模板的开始/完成时间作为区间（可临时调整，**不写回模板**），按周期推出区间内每一期，各生成一个 ②任务单（`plannedStartAt` = 该期时间点，状态 `PENDING_CONFIRM`）。
  - 新端点 `POST /schedule/templates/:id/generate-range`（`GenerateTemplateRangeDto`：`from`/`until`/`notifyLeadDays`），`ScheduleService.generateTemplateRange()`；原单条端点 `POST /:id/generate` 保留。
  - **幂等**：按「模板 + 计划开工时间」判重，已存在的期次计入 `skipped`，重复点击不会刷出重复工单。判重依赖新增的 `tasks.template_id`。
  - 区间无终点（模板没填完成时间且未传 `until`）→ 400；`until < from` → 400；期次上限 1000（防御误填超大区间）。
  - 生成后把模板 `startAt` 推进到**本批最后一期**，否则 cron 会把已批量生成的区间再生成一遍。
- **开工前提醒**：新表 `scheduled_task_reminders`（task_id 唯一，notify_at / sent_at / recipient_count / sent_count）。
  - 生成工单时写入 `notifyAt = plannedStartAt - notifyLeadDays`（默认 7 天，可在模板弹窗按模板配置，新列 `scheduled_task_templates.notify_lead_days`）。**已过提醒窗口的期次不写提醒**（不补发过期提醒）。
  - `NotificationService.sendUpcomingTaskReminders(now)` + `@Cron` 每天 09:00（`SCHEDULE_REMINDER_CRON` 可覆盖）扫描「未发且到期」记录，向工单所在群内 **维修班长/主管部门经理/外协负责人/业主现场代表/现场负责人/项目管理员**（`UPCOMING_NOTIFY_ROLES`）推送订阅消息，发后写 `sentAt`（幂等）。手动触发端点 `POST /schedule/run/upcoming-reminders`。
  - 接收人按 `group_members` ∩ `user_roles` ∩ 提醒角色三表查询，按 user_id 去重（一人多角色只推一次）。
  - 微信新增订阅模板类型 `UPCOMING_TASK` → 环境变量 `WECHAT_TEMPLATE_UPCOMING`（未配置则静默降级为不发送，不阻断业务）。
- **已知边界**：`generateFromTemplates`（每日 05:00 cron）是「到期当天才生成」，当期工单没有提前提醒；提前提醒只对**批量生成 / 指定未来时间生成**的未来期次生效。批量区间走完后，后续由 cron 生成的工单同理不再有提前提醒（如需覆盖，可再批量生成一次后续区间）。
- 前端：定时工单列表新增「开工前提醒」列（提醒时间 + 已推送/待推送标签），弹窗工具栏新增「立即发送开工提醒」；定时模板 Excel 导入导出新增「开工前提醒(天)」列。
- 迁移 `1723700000018-ScheduledTaskReminders`（`tasks.template_id` + FK、`notify_lead_days`、提醒表）。**部署必须 `npm run migration:run`**。
- 验证：后端全量 179 测试通过（新增 15 条：批量生成 10 + 提醒 5）；前后端 `tsc --noEmit` + `npm run build` 全绿。

### 坑（已踩）：迁移手写外键名 ≠ TypeORM 自动生成的名字 → dev 的 synchronize 起不来
- **现象**：`tasks` 加了 `@ManyToOne` 关系后，后端起不来、无限重试
  `QueryFailedError: Cannot drop index 'FK_tasks_template_id': needed in a foreign key constraint`。
  前端表现为 vite 代理报 `ECONNREFUSED 127.0.0.1:3000`，`/admin/*` 全部 502。
- **原因**：迁移里手写的外键名（`FK_tasks_template_id`）与 TypeORM 按「表名+列名」哈希出的名字
  （如 `FK_ebc3a360…`）不一致。MySQL 会自动为外键建同名索引，TypeORM 因为不认识这个名字
  就试图 DROP 该索引，MySQL 又以外键仍在用为由拒绝 → 死循环。
- **修法**：在实体里用 `@JoinColumn({ name: 'x_id', foreignKeyConstraintName: '迁移里那个名字' })`
  **显式指定外键名**，让迁移与 synchronize 用同一个名字。新增外键关系时一并检查 `scheduled_task_reminders`
  这类新表——本库 dev 是 `synchronize: true`，表往往先被 synchronize 建出来（带哈希名），
  迁移的 `hasTable` 判断会直接跳过建表，于是两边更不一致。
- **副作用**：多个 `nest start --watch` 实例同时跑会各自跑 synchronize，把表结构反复改写、
  日志刷屏。排查时先 `Get-CimInstance Win32_Process -Filter "Name='node.exe'"` 确认只有一个后端实例。
- 遗留待删：`server/dev-out.log`、`server/dev-err.log`（排查时重定向产生的，删命令被审批拦下未成功）。

### 项目列表：点击群名进入群聊（2026-09-07 完成）
- `/projects` 的「群」列由静态 `群 #id` 标签改为**可点击链接**，文案取真实群名（`listGroups()` 建 groupId→name 映射，取不到时回落 `群 #id`），点击跳 `/groups/:groupId`。
- 新增群聊页 `admin-web/src/pages/GroupChat.tsx`：群信息（名称/群 ID/所属项目）+ 两个 Tab——**聊天记录**（`GET /chat/groups/:groupId/messages` 倒序取最近 100 条，可"加载更早"翻页；支持关键字 + 日期范围检索走 `/search`；工单卡片消息可点进 `/tasks/:id`）、**群成员**（`/admin/groups/:groupId/members`）。
- 前端 `api/admin.ts` 新增 `listGroupMessages()`；`App.tsx` 注册 `/groups/:groupId` 路由；`AppLayout` 中 `/groups` 菜单高亮归到「项目管理」。
- 权限说明：这两个 chat 端点受 `GroupMemberGuard` 保护，但 `ChatService.assertMember` 对**项目管理员**放行，PC 后台 admin 可访问。
- 验证：前端 `npm run build` 全绿。

### 工单性质：免费 / 付费（2026-09-10 完成）
- 术语澄清：**「免费工单」= 免单据①审批（走 B 线 ②→③→④）**，与金额是否为 0 **无关**；B 线工单同样可以带金额估算。
  「付费工单」= A 线，必须走 ① 审批链；审批链长短才由 `amount_estimate` 与 `fee_threshold` 决定。
- 决策（三选一，选 C）：新增显式布尔列 `tasks.is_free`，与 `source` **刻意冗余**，换取台账筛选 / Excel 导出 / PDF 统计能直接命中一列，不必每次写 `source IN ('SCHEDULED','MANUAL_ADMIN')`。
- 判定规则：`source ∈ {SCHEDULED, MANUAL_ADMIN}` → `isFree = true`；`MANUAL`（默认）→ `false`。由 `TaskEngineService.createTask()` 按 source 自动置位，调用方可用 `isFree` 显式覆盖（导出 `isBLineSource()`）。
- 迁移 `1723700000019-AddTaskIsFree`：加列 + **回填存量**（`source IN (...)` → 1）。已按仓库惯例守卫「列存在才 ADD」，因为 dev 的 `synchronize: true` 会抢先把列建出来（本次即如此，未守卫会报 `ER_DUP_FIELDNAME` 且迁移不落库、回填不执行）。
- 全栈：实体 + 迁移 + 台账 `GET /admin/tasks?isFree=true|false` + Excel 导出新增「是否免费工单」列 + PC 台账筛选下拉与列表列 + PC/小程序详情页展示。查询串是字符串，DTO 用 `@Transform` 转布尔（否则 `'false'` 会被判真）。
- **部署必须 `npm run migration:run`**（019），否则新代码查 `is_free` 直接报错。
- 验证：后端全量 192 测试通过（新增 4 条 isFree 置位用例）；前端 `npm run build` 全绿。

### T10-02 · 流程条件表达式求值器（2026-09-12 完成）
- 新增 `server/src/flow/condition-expression.ts`（引擎内核第一块，纯函数、无 I/O、无 Nest 模块）：
  `evaluateCondition(expression, variables)` 手写词法 + 递归下降解析，**不使用 `eval` / `new Function`**。
- 语法：`操作数 比较符 操作数`，`AND` / `OR` 连接，`AND` 优先于 `OR`，**不支持括号**（写了会抛错，不会静默选分支）。
- 白名单变量仅 `amount` / `feeThreshold` / `taskType` / `projectId`；未授权变量、缺取值、类型不匹配、语法错、空表达式一律抛 `ConditionError`——**宁可阻断推进，也不静默选错分支**。
- **不短路**：`AND` / `OR` 两侧都先求值。否则左侧已定局时右侧的「缺变量」会被掩盖，配置错误就查不出来了（已有测试锁定该行为）。
- 未做 `validateCondition()`：当前没有调用方（定义编辑页要等 T10-03），需要时再加，避免在 seam 上放未被使用的 API。
- 验证：`condition-expression.spec.ts` 14 用例全绿（真/假/AND/OR/优先级/字符串/未授权/缺值/语法错/类型不匹配/空串/未闭合/不短路）；`tsc --noEmit` 通过；全量 20 套件 206 测试通过。

### T10-01 · 决策记录：Q2 修订 + ADR-002（2026-09-12 完成）
- `CONTEXT.md` Q2 由「不做可视化工作流编排（流程代码固化）」改为「不做可视化编排与动态表单（流程改为数据驱动：定义/节点/跳转落库，网关按条件表达式选路）」。
- 新增 `docs/ADR-002-approval-flow-engine.md`：记录采用 Warm-Flow 式内核的理由、三个已放弃方案（Flowable/Camunda、代码固化小修、第三方表达式库）、四项明确不做（可视化设计器、动态表单、独立办理人表、转办委派加签）、以及「PDF 版式 1:1」硬约束。

### T10-03 · 流程定义侧三表与后台维护（2026-09-12 完成）
- 新表 `flow_definitions` / `flow_nodes` / `flow_skips`，实体放在 **`server/src/flow/`**（不是 `domain/`）——引擎是独立内核，六张引擎表后续都放这里，不放进业务 `domain/`。
- 迁移 `1723700000020-AddFlowDefinitionTables`，**守卫式**：建表 / 建索引 / 建外键前一律查 `information_schema`，因为 dev `synchronize: true` 会抢先建表（本库即如此）。
- **实体不声明 `@ManyToOne`**，只有 `definitionId` 列 + 显式索引名，外键完全由迁移维护——规避 CONTEXT.md 记的「手写外键名 ≠ TypeORM 哈希名 → synchronize 死循环 DROP INDEX」坑。
- 定义维护逻辑放在新建的 `FlowDefinitionService`（`server/src/flow/`，由 `FlowModule` 导出、`AdminModule` imports），**没有**塞进 `AdminService`：后者有 `admin.service.spec.ts`，加构造依赖会让既有套件的 `Test.createTestingModule` DI 失败。
- 接口：`GET/POST /admin/flow-definitions`、`GET/PUT/DELETE /admin/flow-definitions/:id`、`POST /:id/publish`，全部限项目管理员。PUT 在**一个事务里整体替换** nodes 与 skips；只传 nodes 时旧 skips 一并清空，避免留下悬空边。
- `findPublishedByCode()` 只命中「已发布且激活」的定义，同编码多版本取最新——ticket 04 启动实例时用它。
- 前端：新增 `FlowDefinitions.tsx`（定义列表 + 弹窗内 Form.List 编辑节点与跳转，角色下拉复用已有 `listRoles()`），路由 `/flow-definitions`，菜单「流程定义」。未新增任何依赖。
- 验证：`flow-definition.service.spec.ts` 13 用例（含级联清理、整体替换、发布态过滤、悬空边拒绝）；后端 21 套件 219 测试通过；`tsc --noEmit` 与前端 `npm run build` 通过；迁移已在库上执行。
- **已知缺口**：`skip_condition` 只做长度与 trim，未做语法校验（没有 `validateCondition` 入口）；`node_ratio`、`ext` 已建列但 UI 不暴露，留给 05 / 09。

### T10-04 · 引擎运行侧：实例 / 待办 / 历史（2026-09-12 完成）
- 新表 `flow_instances` / `flow_tasks` / `flow_his_tasks`，迁移 `1723700000021-AddFlowRuntimeTables`（同样守卫式）。至此六张引擎表齐了：定义侧 3 张（03）+ 运行侧 3 张。
- 引擎门面 `FlowEngineService`（`server/src/flow/flow-engine.service.ts`）对外**只有四个入口**：`start(flowCode, businessId, variable)` / `complete(taskId, operatorId, approve, message, role)` / `listTasks(instanceId)` / `listHistory(instanceId)`。
- **推进一律读实例里的 `def_json` 快照，不读实时定义表**——这是「改定义不影响在途审批」的实现方式，已有测试锁定（启动后改实时定义，实例仍按快照走）。
- **办理人校验只比对角色编码**：待办携带 `permission_flag`（来自节点），`complete` 传 `role` 校验。引擎**不碰** `group_members` / `user_roles`，与业务的唯一联系是 `businessId` 这个不透明字符串——守住「引擎不认识工单」。
- 流转语义：PASS 推进到下一节点，走到 END 节点则实例 COMPLETED；REJECT 退回目标节点、实例置 REJECTED、**不生成新待办**（重提由调用方重新 `start`）。待办办完即归档进历史并从 `flow_tasks` 删除，待办表只留存量。
- 多条分支同时成立时**报错而不是随便挑一条**（网关选路属 ticket 05），避免静默走错分支。
- 验证：`flow-engine.service.spec.ts` 9 用例（串行链全生命周期 / 归档 / 越权拒绝 / 驳回回退 / 快照隔离 / 条件不成立）；后端 22 套件 228 测试通过，`tsc --noEmit` 通过；迁移已在库上执行。
- **注意**：`flow_tasks` 尚未建 `reminded_at` / `remind_count`，那是 ticket 10 的事。

### T10-05 · 互斥网关与并行会签（2026-09-12 完成）
- 迁移 `1723700000022-AddFlowAssigneeFields`：`flow_tasks.assignee_id`（待办归属人）+ `flow_instances.participants`（参与者名单 JSON `[{userId, roles}]`）。
- **互斥网关**（`node_type=3`）：**恰好一条**分支的条件成立才走；0 条 → 报错（**不静默走默认分支**）；多条 → 报错（无法唯一定位）。网关节点**自身不产生待办**，引擎穿过它直到落在真正的办理节点或结束节点（`resolveThroughGateways`，带成环检测）。
- **并行 = 会签节点**（不是 BPMN 的 fork/join）：一个节点 `permission_flag` 配多个角色，按参与者名单展开为**一人一条待办**；`node_ratio` 控制通过比例（空或 ≥1 = 需全部通过）。
- **兼任多角色只签一次**（Q10 的引擎侧实现）：`dedupeByUser` 按 userId 去重，合并其命中的角色写进该待办的 `permission_flag`——签一次即覆盖其所有角色，PDF 栏位复用同一签名（ticket 09 接）。
- **会签语义**：达到比例才推进，剩余未签待办归档为 `skip_type=NONE`「会签已达比例，无需签署」并删除；**驳回不看比例**，一人驳回即整单退回，其余归档为 `REJECT`「已被驳回，无需再签」。
- **办理人校验加固**：待办带了 `assignee_id` 时必须是本人办理，非本人 `Forbidden`；无归属人时才退回按角色校验。
- 参与者由**调用方**以名单传入，引擎只做角色匹配与去重——仍然不碰 `group_members` / `user_roles`，「引擎不认识工单」这条没破。
- 验证：`flow-engine.service.spec.ts` 共 18 用例（04 的 9 条 + 网关 3 条 + 会签 6 条）；后端 22 套件 237 测试通过，`tsc --noEmit` 通过；迁移已在库上执行。
- **没做的事**：BPMN 式的 fork/join（成对分叉/汇合网关分到不同分支再汇聚）未实现——四类单据没有这个需求，②③④ 的并行签名用会签节点已覆盖。真需要时再扩。

### T10-06 · 种子定义与语义等价回归锁（2026-09-12 完成）
- 种子数据**单一数据源**放在 `server/src/flow/flow-definitions.seed.ts`（TS 模块），迁移 `1723700000023-SeedFlowDefinitions` 直接 import 它写入——**没有**在 SQL 里再抄一份，避免两份真相漂移。迁移经 ts-node 运行，可以 import TS 模块。
- 五条定义（全部已发布）：`TASK_APPROVAL_BELOW` / `TASK_APPROVAL_ABOVE` / `TASK_SIGN` / `QUANTITY_SIGN` / `ACCEPTANCE_SIGN`。① 的两条链靠 **flowCode 区分**而不是靠条件表达式（对应旧的 `approvalChainForAmount()`，由调用方按金额选码）。
- **金额阈值不进定义**：种子里没有任何金额数字，仍从 `configs.fee_threshold` 读——已用测试锁住「任何 skip_condition 都不出现 4 位以上数字」。
- 每个审批节点都带一条 REJECT 边指回 start，对应既有「驳回回草稿、整链作废」语义；签署节点不配 `node_ratio` = 需全部签署。
- **回归锁** `flow-definitions.seed.spec.ts` 29 用例：五条定义与旧 `APPROVAL_CHAIN_BELOW/ABOVE`、`SIGN_ROLES_TASK/QUANTITY/ACCEPTANCE` 逐条等价；外加完整性（唯一开始/结束节点、节点编码唯一、跳转两端存在、start 可达 end）。**旧常量在该测试通过前不得删除**（ticket 12 才清）。
- 验证：后端 23 套件 266 测试通过，`tsc --noEmit` 通过；迁移已在库上执行（5 条定义 / 21 节点 / 24 跳转）。
- 下一步 07 可以直接 `start({ flowCode: 'TASK_APPROVAL_BELOW', businessId: 'task:123', participants: [...] })`。

### T10-07 · 单据①审批改走引擎（2026-09-12 完成）
- **第一次真正切换业务读写路径**。`TaskEngineService` 注入 `FlowEngineService`，`submitTask` / `approveStep` / `withdrawTask` 三个方法对单据①改调引擎；`TasksModule` imports `FlowModule`。
- 关联键 `businessIdOf(taskId) = 'task:<id>'`。引擎侧新增三个中性查询：`findByBusinessId` / `cancelByBusinessId` / `describe`。
- 金额分支改为按阈值选 `FLOW_CODE.APPROVAL_BELOW` / `APPROVAL_ABOVE`（阈值仍从 `configs.fee_threshold` 读、以流程变量传入）；`approvalChainForAmount` 已从工单引擎移除。
- 流程态 → 业务态映射集中在 `approveStep`：`COMPLETED→已完成`、`REJECTED→草稿`、`RUNNING→进行中`。**工单状态不再编码审批进度**；`PENDING_CONFIRM` 是 B 线业务态，未迁入引擎。
- 重提语义：提交前先 `cancelByBusinessId` 作废上一轮实例 → 审批链从头生成（Q12）。撤回：引擎有历史即拒绝，否则作废实例回草稿。
- **`approval_steps` 改为引擎状态的投影**：`syncApprovalSteps()` 每次流转后整表重建，节点取自定义快照的 MIDDLE 节点按 seq 排序；有待办 = PENDING，有历史 = APPROVED/REJECTED，整单被驳回时未到达节点一律 REJECTED（沿用「剩余节点作废」）。**引擎是唯一真相**，这张表退化为读模型，`getDetail` 与 PDF 暂不受影响，09/12 再切。
- **测试工具**：新增 `server/src/flow/flow-engine.test-harness.ts` —— 真实引擎 + 内存 Repository + 种子定义打桩，两个工单 spec 复用。**刻意不用 no-op mock**，否则「生成 4 个审批节点」这类断言等于没验证到引擎。
- 坑：`syncApprovalSteps` 会 `delete()` 整表重建，旧 `stepsRepo` mock 没有 `delete`，需补。错误文案沿用旧的「当前节点需角色 X，而非 Y」以免前端/断言失配。
- 验证：23 套件 / 266 测试全绿，既有 20 条工单引擎断言（4 节点链、驳回回草稿+剩余作废、重提重新生成、撤回门禁、阈值可配）在真实引擎下全部仍然成立；`tsc --noEmit` 通过。

### T10-08 · 单据②③④签署改走引擎（2026-09-12 完成）
- **关键语义修正**：②③④ 的签署定义从「单个会签节点」改为「**每个签署角色一个节点、按 PDF 渲染顺序串联**」（`TASK_SIGN`/`QUANTITY_SIGN` 各 3 个签署节点，`ACCEPTANCE_SIGN` 5 个）。
  - 原因：既有语义是「**每个角色都有人签**」，而 05 的会签是「**每个有资格的人都得签**」——某角色若有两个人持有，会签会要求两人都签，属回归。按角色拆节点与旧行为完全等价。
  - 附带好处：节点顺序天然对齐 Q20 的「外协 → 业主」PDF 渲染顺序。
  - 迁移 `1723700000024-ReseedSignatureDefinitions` 重建这三条定义的节点与跳转（当时尚无实例引用，安全替换）。
- `submitTask` 对②③④ 启动签署链（`flowCodeForType`：`TASK_SIGN` / `QUANTITY_SIGN` / `ACCEPTANCE_SIGN`），提交前同样先作废上一轮实例。
- `signTask`：仍写 `signatures` 表（**签名图是取证材料，引擎不关心**），然后调 `advanceSigning()` 推进引擎，完成本次签署人命中的**所有**签署节点。
- **修掉一个既有隐患**：Q10「兼任多角色只签一次」——旧实现虽然只留一条签名记录，但 `role` 被写成最后签的那个，导致另一个角色在齐备判定里永不覆盖（旧代码其实签不满）。现在 `SignInput.roles` 可传操作者全部角色，一次签署覆盖其所有角色节点，齐备判定正确通过。
- `completeSigning` 增加幂等：引擎在最后一次签署时已转完成态时直接返回（否则会因状态不是 IN_PROGRESS 而抛错）。
- 单据③分段锁定与越权拦截未受影响（与引擎无关）；待办查询四张单据口径统一走 `listTasks`。
- 验证：23 套件 / 266 测试全绿，既有「签署齐备后完成」「同一人签署两个角色只保留一条签名记录」等断言在真实引擎下仍成立；`tsc --noEmit` 通过；迁移已执行（签名定义 5/5/7 节点）。
- **遗留**：`signatures` 表仍是签名图的唯一存储，未做成引擎投影（引擎不承载取证材料，这是刻意的）；09 做 PDF 映射时直接读它即可。

### T10-09 · PDF 落位元数据与装配层映射（2026-09-12 完成）
- 节点扩展属性 `flow_nodes.ext` 存 PDF 落位 `{ slot, row }`（Q17）：使用部门意见 `USING_DEPT` / 实施部门意见 `IMPL_DEPT` / 分管领导审批 `DIVISION_LEADER` / 总经理审批 `GENERAL_MANAGER`。低于阈值时两位副总**同 slot 不同 row**（栏内两个签名），总经理栏不被占用。迁移 `1723700000025-SeedFlowPdfSlotMeta`（只填空值，不覆盖人工调整）。
- `ArchiveService.buildArchiveData` 的审批链数据**改从流程引擎读取**：`buildApprovalRenders()` 取定义快照的办理节点按 `seq` 排序，已办理的取办理人/意见/时间，未办理的留空。输出的 `ApprovalRender[]` 形状与改造前完全一致——**`pdf-renderer.service.ts` 一行未改**。
- `ArchiveModule` imports `FlowModule`；`archive.service.spec.ts` 复用 `flow-engine.test-harness` 注入真实引擎。
- 回归：种子定义新增 Q17 落位断言（两位副总同栏不同行、低额链不含 `GENERAL_MANAGER`），均取自 SPEC Q17 这一已知真值，不是从代码反推。
- **签名图仍读 `signatures` 表**，没做成引擎投影——签名图是取证材料，引擎不承载，这是刻意的边界。
- 验证：23 套件 / 269 测试通过，`tsc --noEmit` 通过；迁移 0025 已执行（8 个节点带上落位元数据）。
- **尚未验证的部分**：真正的「新旧两路渲染逐字段一致」golden 对比还没做（需要真实字体 + 同一批 fixture 跑两遍 PDF 并比对）。当前只能保证装配层输出的 `ArchiveData` 结构不变；PDF 字节级回归建议在有样表可对照时补一个 golden 测试。

### T10-10 · 催办载体迁至待办表（2026-09-12 完成）
- 超时催办的「上次催办时间 / 已催次数」从 `approval_steps` 迁到 `flow_tasks`（新增 `reminded_at` / `remind_count`，迁移 `1723700000026`，守卫式）。规则不变：24h 第一次、48h 第二次、最多两次、未指派处理人跳过。
- `NotificationService.checkReminders` / `sendDailySummary` 均改读 `flow_tasks`（`flowStatus=RUNNING`）；`ReminderResult.stepId` → `taskId`（无外部消费方）。`ScheduleModule` 的 `forFeature` 由 `ApprovalStep` 换成 `FlowTask`。
- 「已办结不再催办」由表语义保证：办结即归档进 `flow_his_tasks` 并从 `flow_tasks` 删除。
- **遗留（已解决）**：引擎待办在生产代码里从未解析到具体办理人（`TaskEngineService.submitTask` 不传 `participants`，`assignee_id` 恒为空），导致催办与每日摘要在真实数据下不会触发。当时登记的修法「提交时把群内同角色成员作为 `participants` 传入」**经复核是错的**——那会把审批变成会签、要求同角色所有人全签；实际修法见下文「催办真正生效」一节。

### T10-11 · 存量回填（2026-09-12 跳过）
- 前置检查确认无存量可迁：`approval_steps` **0 行**、`tasks` 中零条单据①、MySQL 仅 `qlxz` 一个 schema、`backup/*.sql` 九份转储也无审批数据。原因：07 之后该表已是引擎投影的读模型，且本库从未走过单据①审批。
- 经确认**跳过**，直接执行 12。若将来确有环境存有旧版 `approval_steps`，需先补回填再执行 027。

### T10-12 · 下线旧审批节点表（2026-09-12 完成）
- **审批数据只剩一套真相**。删除 `approval_steps` 实体与表（迁移 `1723700000027`，守卫式 DROP；`down()` 按 000+002+009+010 的规范形状重建 12 列空表，**已实测 revert → run 往返可用**）。
- 读点改为**引擎现场投影**：新增 `server/src/tasks/approval-steps.view.ts`（`ApprovalAction` / `ApprovalStepView` / `projectApprovalSteps` / `currentPendingStep`）。`TaskDetail.steps` 字段形状与改造前逐字一致（`id/taskId/stepRole/seq/assigneeId/action/comment/actedAt/remindedAt/remindCount/createdAt/updatedAt`），**前端零改动**；`id` 改为按链序 1 起，比旧的自增 id 更稳定（PC 端 `Table rowKey="id"`）。
- 4 处读点改投影：详情、@面板待办、面板待办映射、PDF 装配（09 已改读引擎，本次仅删掉冗余查询）。
- **按单据类型设门禁**：审批链只属于单据①；②③④ 是承接上游数据的**下游单据**，其引擎流程是签署链（节点同为 MIDDLE），投影返回空数组——与改造前「只有 ① 会写 `approval_steps`」一致。未设该门禁会让 PC 端给 ②③④ 凭空渲染出「审批链」卡片。
- 写入路径 `syncApprovalSteps` 整段删除；顺带删掉 `withdrawTask` 里 ②③④ 分支的 `totalSteps/actedCount` 死门禁（②③④ 从不写该表、`totalSteps` 恒 0，`git show` 确认改造前即如此，删除行为不变）。**刻意未**移植为引擎历史判定——那会引入「②③④ 签署后不可撤回」的行为变更。
- 旧常量清理：移除已死的 `APPROVAL_CHAIN_BELOW/ABOVE` / `approvalChainForAmount` / `ApprovalNode`；`flow-definitions.seed.spec.ts` 的等价锁期望改为字面量。`SIGN_ROLES_*` / `rolesForType()` **仍在用**（`signRolesFor` 校验、@面板待签），保留待签署链也迁引擎后再删。
- 验证：`tsc --noEmit` 0 error；24 套件 / 288 测试（新增 `approval-steps.view.spec.ts` 11 条契约断言 + `tasks.service.spec.ts` 2 条详情断言）；`npm run build` 成功；构建产物在 3100 端口启动冒烟 `/health` 200、无 DI 报错。
- **待人工**：后台与小程序的关键流程手工冒烟（本库无单据①，且 `admin` 不在任何工作群、仅 `PROJECT_ADMIN` 角色）。

### 单据链路展示 · 上下游跳转（2026-09-12 完成）
- 背景：`parent_id` 串联 A 线 ①→②→③→④ 与 B 线 ②→③→④，但此前**详情页没有任何上下游入口**。
- `TaskDetail` 新增 `upstream`（单个，null 表示无上游）/ `downstream`（可能多条），摘要只含 `id/type/orderNo/taskName/status`；**仅同群返回**（防跨群 `parent_id` 越权看到别群单据编号）。
- 小程序：详情页新增「单据链路」卡片（上游/下游各一行，点击 `navigateTo` 跳详情）；PC：`TaskDetail.tsx` 新增同名卡片，点击 `navigate('/tasks/:id')`。
- **PDF 未加**：版式硬约束为 1:1 沿用纸质样表，样表无「上游/下游单据」栏，故只做详情页。
- 验证：后端全量 288 测试（新增 3 条链路用例：①→② 双向、B 线无上游、跨群不暴露）；PC `npm run build` 全绿。

### ②③④ 继承链打通（2026-09-12 完成）
- **入口**：小程序详情页新增「生成②任务单 / 生成③工程量确认单 / 生成④完工验收单」按钮（按单据类型推导下一环，`NEXT_TYPE`），仅**维修班长**且**本单已完成（含已归档）**时出现；点击带 `parentId` 跳表单页。表单页 `onLoad` 若带 `parentId`，调 `getTask(parentId)` 把可继承字段**预先带出**（用户可见可改），失败静默不阻断手填。
- **后端继承规则统一**：②③④ 一律从**直接上游**继承「外协单位 / 合同编号 / 任务名称 / 任务类别 / 任务内容 / 实施地点 / 计划实施时间」，**本单已填的优先（空值才继承）**；逐级承接使 ①→②→③→④ 全链数据一致（Q19）。原先「合同编号仅 ② 继承」的特例一并放开到 ③④——合同编号是合同级属性，整条链同一合同。
- **上游类型校验**：`② 的上游必须是 ①`、`③ 必须是 ②`、`④ 必须是 ③`（B 线同链），不符报 400。新增 `UPSTREAM_TYPE` 常量表。
- **顺带修掉一个隐患**：表单未填日期会以空串上传，`@Type(() => Date)` 把它转成 **Invalid Date**，原样落库会报 `Incorrect datetime value`。现在 `createTask` 先经 `validDateOrUndefined()` 把非法日期清成 `undefined`，再由继承规则兜底。
- **刻意未做**：表单字段集合保持原样（② 无「实施地点」、③ 无「任务内容」、④ 无任务描述类字段）——预填只覆盖表单里存在的字段，其余由后端继承补齐；**金额估算 / 经办信息（部门/经办人/结算方式）未纳入继承**（用户未选，保持逐单填写）；PC 后台未加该入口（发起单据是班长的动作，且 PC 取得不到角色上下文，加了多数用户只会拿到 403）。
- 验证：后端全量 294 测试（新增 6 条：②承接①、③逐级承接、已填优先、上游类型不符、非法日期走继承、无上游不写脏值）；服务端与 PC `npm run build` 全绿。
### @面板权限修正 · ③ 工程量确认单的发起项（2026-09-12 完成）
- 现象：`getPanel` 曾对「外协负责人 / 外协员工 / 甲方现场人员」（`QUANTITY_EDITOR_ROLES`）额外挂一个 `kind=CREATE, taskType=QUANTITY` 的「填写工程量确认单」项，但 `createTask` 的 `assertCanCreate` 对四类单据**一律要求 `REPAIR_LEADER`**——这些用户点进去必然 403，是一条死路。
- 判定依据：`docs/SPEC.md` §5.1③ 与 `CONTEXT.md`「四类单据审批链 3.」都写明**③ 由维修班长发起**；其余角色（甲方现场人员 / 外协员工 / 外协负责人）的职责是给**已存在**的 ③ 填写自己那一段，走 `assertQuantityEditor` 校验，入口在 ③ 详情页的分段编辑区。
- 处理：**移除该面板项**，而不是放开 ③ 的创建权限——放开会偏离 SPEC，且是实质扩权。移除后 `QUANTITY_EDITOR_ROLES` 仍被 `assertQuantityEditor` 使用，未变孤儿。
- 到达路径：外协负责人 / 业主现场代表 / 现场负责人经「待签待办」进入 ③；**外协员工不是 ③ 的签署人，没有待办**，只能从「我的」列表进入。若要让外协员工有更醒目的入口，需另议。
- 验证：`tasks.service.spec.ts` 新增 1 条（外协负责人不再出现 ③ 发起项）；后端全量 295 测试全绿，`npm run build` 成功。

### 催办真正生效 · 收件人解析 + 定时入口（2026-09-12 完成）
- **两个叠加的失效原因**，缺一个都催不到人：
  1. **收件人恒为空**：引擎待办只带 `permission_flag`（角色编码），`assignee_id` 只在**传 `participants` 时**才由参与者名单展开——而生产代码从不传，于是 `checkReminders` 里的 `if (assigneeId == null) continue` 把**所有真实待办都跳过了**。
  2. **压根没有定时入口**：全库只有两个 `@Cron`（定时生成工单、开工前提醒）。催办与每日摘要只能靠 `POST /schedule/run/reminders` / `run/summary` 手动触发，而 `ScheduleModule` 的注释却把两者列为定时任务。
- **复核结论：不能用「提交时传 `participants`」的办法修**。`flowEngine.start()` 的参与者名单经 `createTasksFor()` 展开成**一人一条**待办，而 ① 审批节点的 `node_ratio` 为 `null`（= 需全部通过）——一旦传入，审批就从「任一持有该角色者办理即可」变成「同角色所有人全签」，是实质回归（ticket 08 已为签署链避过同一个坑）。
- **正解：不动引擎**。新增 `NotificationService.recipientsOf(flowTask)`：
  - 会签类待办已有归属人（`assignee_id`）→ 只推给他；
  - 按角色生成的待办 → 由 `instance_id` → `flow_instances.business_id`(`task:<id>`) → 单据 → `group_id` 反查工作群，再取**群内持有该角色（支持逗号分隔的多角色，命中任一即可）的全部成员**，逐一推送（用户 2026-09-12 确认「全部推送」）。
  - 原有 `findRecipientIds()` 泛化为 `findGroupMemberIds(groupId, roleCodes)`，开工前提醒改为传 `UPCOMING_NOTIFY_ROLES`，两处共用同一套「群成员 ∩ 角色」查询。
- **计数仍记在待办上**：`remind_count` / `reminded_at` 属于 `flow_tasks`，一个节点最多催两次，**不因收件人是多人而提速**。
- **催不到人不计数**：角色在群里无人 / 待办既无归属人也无角色 / 反查不到单据时，跳过且**不累加次数**——等角色补上后仍能催，避免把「催不到人」记成已催。
- **补定时入口**：`@Cron(REMIND_CHECK_CRON)` 每小时催一次（扫描频率须高于 24h / 48h 门槛），`@Cron(SUMMARY_CRON)` 每天 08:00 推摘要；两者均可用环境变量覆盖（`REMIND_CHECK_CRON` / `DAILY_SUMMARY_CRON`）。手动触发端点保留。
- **每日摘要同步改口径**（与催办一致）：按角色生成的待办计入该角色在本群内的全部成员。文案由「您有超时未处理的**审批**待办」改为「您有超时未处理的待办」——②③④ 的待办是签署而非审批。
- **踩坑（又踩一次）**：给 `NotificationService` 新增 `@InjectRepository(FlowInstance)` 时只加了 import、**忘了往 `ScheduleModule` 的 `forFeature([...])` 里加实体**，后端起不来（`Nest can't resolve dependencies of the NotificationService (..., FlowInstanceRepository, ...)`）。单测与 `nest build` 都发现不了，是**启动冒烟**抓到的——与 2026-09-01 那条记的完全同一个坑。
- 验证：`tsc --noEmit` 0 error；后端全量 302 测试（新增 7 条：按角色推给群内全部成员、多角色逗号分隔命中任一、角色无人不催、反查不到实例不催、催不到人不计数、摘要按角色计数、两个 cron 入口）；`npm run build` 成功；构建产物 3100 端口启动冒烟 `/health` 200、无 DI 报错。
- **仍未端到端验证**：真实待办 → 用户实际收到订阅消息（本库 `flow_tasks` 为空，需先走一遍 ① 审批产生待办）。另注意订阅消息需用户先授权，模板 ID 未配置时 `sendSubscribeMessage` 静默降级为不发送。

### 外协员工填工程量的入口 · @面板新增「待填工程量」待办（2026-09-12 完成）
- 问题：单据③ 可由多方填段落（SPEC §5.1③：甲方现场人员 / 外协员工 / 外协负责人），但**外协员工不在 ③ 的签署角色集合内**（③ 的签署方是外协负责人 / 业主现场代表 / 现场负责人），因此他既没有签署待办、也没有其它推送入口，只能从「我的」列表里翻出那张 ③。
- 处理：`collectTodos` 新增第三类待办 `kind=FILL_SEGMENT`——③ 处于进行中、且**我可填段落但尚未写过任何段落**时，出现一条「待填写工程量」，点击直接进 ③ 详情页（该页已有分段编辑区，写段落走 `assertQuantityEditor` 校验）。
  - 判重口径与签署待办一致：写过就不再提示（对应「已签过则不再作为待办」）。
  - 可填角色取 `QUANTITY_EDITOR_ROLES`（班长 / 外协负责人 / 外协员工 / 业主现场代表 / 现场负责人），因此班长也会看到这条——他同样要填自己那段。
- `PanelTodo` 新增 `kind: 'APPROVE' | 'SIGN' | 'FILL_SEGMENT'`；`role` 保留，`FILL_SEGMENT` 时为空串（填段落不绑定单一角色）。
- **顺带修一处前端失效**：`chat.wxml` 原写 `{{typeLabel(item.taskType)}}`，而 `typeLabel` 是 **Page 方法**——WXML 表达式不支持函数调用（全小程序仅此一处这么写，其它页面一律预拼字段，如 `detail._typeLabel`），所以那一段大概率一直渲染成空。改为在 `chat.js` 的 `openPanel` 里预拼 `title` / `subLabel` 后渲染，行为确定。
- 同时把待办副标题由**原始角色码**改为中文（`待审批 · 主管部门经理` / `待签署 · 外协负责人` / `待填写工程量`）——此前面板把 `DEPT_MANAGER_SUPERVISING` 这样的编码直接显示给用户；顺带删掉已无引用的 `typeLabel` Page 方法。
- 验证：`tsc --noEmit` 0 error；后端全量 305 测试（新增 3 条：外协员工看到 FILL 且无 SIGN、写过段落不再提示、签署待办 `kind=SIGN` 回归）；`npm run build` 成功。
- **未验证**：小程序端渲染需在微信开发者工具里目视确认（无法在此运行小程序）。若 `typeLabel` 那处原本其实能工作，改动后输出等价。

### 人工冒烟 · A 线全链路 + 催办 + 面板项（2026-09-12 完成）
- 方式：临时给群 2 的几位用户补角色 + 把班长（338 金伟祥）拉进群 2，用 `POST /auth/dev-login` 分别扮演 5 个身份跑完整条 A 线。跑完已**完整还原**：权限、群成员、单据全部复原，DB 与冒烟前一致（`tasks` 仅剩 4 条原始 B 线单据，`flow_instances`/`flow_tasks`/`flow_his_tasks`/`signatures`/`task_segments` 全为 0）。改动前的两表备份留在 `backup/before-smoke-20260912-173102.sql`。
- **通过项**：
  - ① 提交 → 详情 `steps` = 引擎投影的 4 个有序 PENDING 节点；四节点依次审批 → 已完成；`steps` 全部 APPROVED（**验证 T10-12 投影**）
  - ② 从 ① 承接「任务名称/类别/实施地点/合同编号」；③ 从 ②、④ 从 ③ 逐级承接（**验证继承链**）
  - 单据链路：① `downstream→②` 且无 `upstream`；② `upstream→①`（**验证链路展示**）
  - ③ 面板出现 `FILL_SEGMENT` 待办（`role=''`）并与 3 条 `SIGN` 待办共存；写段落后该待办消失（**验证新增入口**）
  - ②③④ 以 3/3/5 位**不同**用户签署齐备 → 已完成
  - 催办：把真实待办回填 25h → 命中 1 条，`remind_count=1`、`recipients=[360,338]`（节点角色 `OWNER_SITE_REP` 在群内的**全部**持有者）；同一待办再扫不重复催（**验证 T10-10 收件人解析 + 定时入口**）
  - 每日摘要：按角色计入群内全部同角色成员 ✓
- **🔴 冒烟发现的阻断性 bug（已修，见下节「签署按角色各存一行」）—— 一人兼多个签署角色时，单据永远签不完**：
  - 位置：`TaskEngineService.signTask`。当 `(task_id, user_id)` 已有签名记录时，它只更新该行 `role` 后**直接 return，不调用 `advanceSigning`**；于是同一用户的第二次签署不推进引擎，只有**第一次**生效。
  - 连带：`completeSigning` 依据 `signatures.role` 判齐备，而那唯一一行的 `role` 会被后续签署**覆盖** → 报「缺少签署角色：X」。
  - 取证：以同一用户（360）连签 `CONTRACTOR_LEADER`/`OWNER_SITE_REP`/`SITE_LEADER` → `signatures` 只剩 1 行（`role=SITE_LEADER`），引擎停在 `sign_owner_site_rep`，`complete` 返回 400。
  - **真实数据即会触发**：袁昊（360）同时持有 `OWNER_SITE_REP` + `SITE_LEADER`，而 ②③ 的签署方正是「外协负责人 + 业主现场代表 + 现场负责人」→ ②③ 会卡死。
  - 附带：ticket 08 为此新增的 `SignInput.roles`（一次签署覆盖本人全部角色）此前**无人调用**——`SignTaskDto` 只有 `role`/`imageKey`，小程序 `api.signTask(id, role, key)` 也只传单个角色，该修法在 HTTP 层不可达。

### 签署按角色各存一行 · 修掉「一人兼多角色签不完」（2026-09-12 完成）
- 选定方案 **B**（用户拍定）：**放弃「同人只留一条签名记录」，改为按角色各存一行**。
- `TaskEngineService.signTask`：
  - 按 `(taskId, userId, role)` 查重写入——每个角色一条记录；同一角色重复签署只刷新签名图与时间（幂等，不新增行）；
  - **不再早返回**，每次都调 `advanceSigning`（原来「已有记录就直接 return」是签不完的直接原因）；
  - 返回值由 `Signature` 改为 `Signature[]`（无外部消费方）。
- `advanceSigning` 重写为**循环重读视图**：签署节点在定义里按顺序串联，任一时刻只有一个待办；每办完一个就重读，让「同一人持有多个角色」把当前可办的节点一次办完。同一 `nodeCode` 每次只办一条，避免把会签节点的其它参与者也一并签掉。
  - 顺带修一个隐患：原来对**所有**目标节点都传 `input.role`，而引擎 `assertAssignee` 按**节点自己的角色**校验办理人——多目标时必有一个被拒。改为传命中该节点的角色（`matchingRole()`）。
- `TasksService.signTask`：由服务端从库里取操作者在**本单**的全部签署角色（`getRoles` ∩ `rolesForType`）传给引擎，客户端仍只提交「当前点的那个角色」——`SignInput.roles` 这才真正被用上，也避免客户端伪造签署角色。
- `collectTodos`：签署待办由「该用户签过就整体跳过」改为**按角色判重**。原逻辑会让兼任两角色的人签完第一个后收不到第二个角色的待办（与签不完的同源问题）。
- `signatures` 表**无需改结构**：`(task_id, user_id)` 本来就是非唯一索引。实体类注释与 `signTask` / `advanceSigning` 文档同步更新（列注释未动，避免与库中注释漂移）。
- **Q10 仍然成立**：一次签署动作覆盖其名下所有角色节点；PDF 各栏位按角色各取一条记录，渲染同一张签名图。
- 验证：`tsc --noEmit` 0 error；全量 **307** 测试（新增回归用例：一人兼两角色 → 两行签名 + 两个节点都被推进 + 工单已完成；同角色重复签署幂等；兼任路径经 `TasksService` 的集成用例）；`npm run build` 成功。
- **未做**：修后未再重跑端到端冒烟（上次冒烟需临时授权 + 造数，成本较高）。单测用的是**真实引擎 + 种子定义**，已覆盖签名落库、节点推进、齐备判定与状态流转；HTTP 层与真实库未再跑一遍。

## 行动项（用户侧）
1. 完成小程序企业认证 + 工信部备案（原始 ID `gh_d1ffdf155884`）
