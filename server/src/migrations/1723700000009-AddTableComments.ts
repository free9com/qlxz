import { MigrationInterface, QueryRunner } from 'typeorm';

/** 列定义：表名 → [列名, 完整列定义, 中文注释] */
type ColumnComment = [column: string, definition: string, comment: string];

/** 表注释：表名 → 中文注释 */
const TABLE_COMMENTS: Record<string, string> = {
  users: '用户表：小程序用户与 PC 后台账号',
  roles: '角色表：系统预置角色定义（审批流按角色编码判定）',
  user_roles: '用户角色关联表：一人可多角色，可按项目限定作用域',
  projects: '项目表：工单与聊天群的业务归属单元',
  contractors: '单位表：甲方（业主）与乙方（外协）合作单位',
  chat_groups: '聊天群表：每项目一群，工单按群隔离',
  group_members: '群成员表：外协人员与甲方相关人员的入群关系',
  group_read_states: '群已读状态表：记录成员最后已读消息，用于未读红点',
  messages: '聊天消息表：群聊消息永久留存，支持工单卡片消息',
  work_orders: '工单表：四类单据（任务审批单/任务单/工程量确认单/完工验收单）',
  order_segments: '工单内容段落表：工程量确认单按作者分段锁定的填写内容',
  approval_steps: '审批节点表：工单审批流各环节的处理记录与催办状态',
  signatures: '手写签名表：单据签署记录，含角色与签署时间',
  attachments: '附件表：工单的图片、录像与盖章件证据材料',
  scheduled_order_templates: '定时工单模板表：按周/月/季度/半年/年周期自动生成免费工单',
  configs: '系统配置表：键值形式的可调参数（如审批金额阈值）',
  positions: '职位表：用户可挂靠的岗位及其汇报关系',
  departments: '部门表：组织部门及其上下级层级',
};

const COLUMN_COMMENTS: Record<string, ColumnComment[]> = {
  users: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '用户唯一标识'],
    ['openid', 'varchar(64) NOT NULL', '微信 openid（小程序用户唯一标识；纯后台账号为空字符串）'],
    ['username', 'varchar(64) NULL', 'PC 后台登录账号（管理员手工创建时设定，小程序用户留空）'],
    ['password_hash', 'varchar(255) NULL', 'PC 后台登录密码（scrypt 哈希，格式 salt:hash）'],
    ['name', "varchar(64) NOT NULL DEFAULT ''", '姓名'],
    ['phone', "varchar(32) NOT NULL DEFAULT ''", '手机号'],
    ['nickname', "varchar(255) NOT NULL DEFAULT ''", '用户昵称（小程序展示用）'],
    ['avatar_url', 'varchar(512) NULL', '用户头像 URL'],
    ['sex', "enum('male','female','other') NULL", '性别（male 男 / female 女 / other 其他）'],
    ['birthday', 'date NULL', '生日'],
    ['email', 'varchar(255) NULL', '邮箱（唯一）'],
    ['position_id', 'int NULL', '职位 ID（关联 positions.id）'],
    ['department_id', 'int NULL', '部门 ID（关联 departments.id）'],
    ['roles', 'json NULL', '冗余角色 ID 列表（可选，以 user_roles 关联表为准）'],
    [
      'status',
      "enum('PENDING','ACTIVE','DISABLED') NOT NULL DEFAULT 'PENDING'",
      '账号状态（PENDING 待激活 / ACTIVE 已激活 / DISABLED 已停用）',
    ],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  roles: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '角色唯一标识'],
    [
      'code',
      'varchar(64) NOT NULL',
      '角色编码（稳定标识，供权限装饰器和审批流判定使用）',
    ],
    ['name', 'varchar(64) NOT NULL', '角色中文名'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  user_roles: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '关联记录唯一标识'],
    ['user_id', 'int NOT NULL', '用户 ID（关联 users.id）'],
    ['role_id', 'int NOT NULL', '角色 ID（关联 roles.id）'],
    ['project_id', 'int NULL', '角色作用域项目 ID（关联 projects.id；为空表示全局角色）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '授权时间'],
  ],
  projects: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '项目唯一标识'],
    ['name', 'varchar(128) NOT NULL', '项目名称'],
    ['description', "varchar(255) NOT NULL DEFAULT ''", '项目描述'],
    ['start_date', 'date NULL', '项目开始日期'],
    ['end_date', 'date NULL', '项目结束日期'],
    [
      'status',
      "enum('planning','ongoing','completed','suspended') NOT NULL DEFAULT 'planning'",
      '项目状态（planning 规划 / ongoing 进行中 / completed 已完成 / suspended 已暂停）',
    ],
    ['manager_id', 'int NULL', '经办人（项目负责人）ID，关联 users.id'],
    ['contracted_company_id', 'int NULL', '乙方（外协）单位 ID，关联 contractors.id'],
    ['client_company_id', 'int NULL', '甲方（业主）单位 ID，关联 contractors.id'],
    ['contract_amount', 'decimal(15,2) NULL', '项目合同金额（元）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  contractors: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '单位唯一标识'],
    ['name', 'varchar(128) NOT NULL', '单位名称'],
    [
      'contract_no',
      "varchar(128) NOT NULL DEFAULT ''",
      '合同编号（用于单据外协单位名称及合同编号栏位）',
    ],
    ['contact', "varchar(255) NOT NULL DEFAULT ''", '联系人及联系方式'],
    [
      'side',
      "enum('PARTY_A','PARTY_B') NOT NULL DEFAULT 'PARTY_B'",
      '单位性质（PARTY_A 甲方业主 / PARTY_B 乙方外协）',
    ],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  chat_groups: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '群唯一标识'],
    [
      'project_id',
      'int NOT NULL',
      '所属项目 ID（关联 projects.id，一个项目仅一个群）',
    ],
    ['name', "varchar(128) NOT NULL DEFAULT ''", '群名称'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  group_members: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '成员记录唯一标识'],
    ['group_id', 'int NOT NULL', '群 ID（关联 chat_groups.id）'],
    ['user_id', 'int NOT NULL', '用户 ID（关联 users.id）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '入群时间'],
  ],
  group_read_states: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '记录唯一标识'],
    ['group_id', 'int NOT NULL', '群 ID（关联 chat_groups.id）'],
    ['user_id', 'int NOT NULL', '用户 ID（关联 users.id）'],
    ['last_read_message_id', 'int NOT NULL DEFAULT 0', '最后已读消息 ID（0 表示未读任何消息）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  messages: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '消息唯一标识'],
    ['group_id', 'int NOT NULL', '所属群 ID（关联 chat_groups.id）'],
    ['sender_id', 'int NOT NULL', '发送人 ID（关联 users.id）'],
    [
      'type',
      "enum('TEXT','IMAGE','VIDEO','FILE','ORDER_CARD') NOT NULL DEFAULT 'TEXT'",
      '消息类型（TEXT 文本 / IMAGE 图片 / VIDEO 视频 / FILE 文件 / ORDER_CARD 工单卡片）',
    ],
    ['content', 'text NULL', '消息内容（文本消息为正文，卡片消息为 JSON）'],
    ['ref_order_id', 'int NULL', '关联工单 ID（工单卡片消息，关联 work_orders.id）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '发送时间'],
  ],
  work_orders: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '工单唯一标识'],
    [
      'type',
      "enum('1','2','3','4') NOT NULL",
      '单据类型（1 任务审批单 / 2 任务单 / 3 工程量确认单 / 4 完工验收单）',
    ],
    ['project_id', 'int NOT NULL', '所属项目 ID（关联 projects.id）'],
    ['group_id', 'int NOT NULL', '发起时所在群 ID（工单归属群，权限按群隔离）'],
    ['parent_id', 'int NULL', '上游单据 ID（2 的上游为 1，3 为 2，4 为 3）'],
    [
      'status',
      "enum('DRAFT','PENDING_CONFIRM','IN_PROGRESS','COMPLETED','ARCHIVED') NOT NULL DEFAULT 'DRAFT'",
      '工单状态（DRAFT 草稿 / PENDING_CONFIRM 待班长确认 / IN_PROGRESS 流转中 / COMPLETED 已完成 / ARCHIVED 已归档）',
    ],
    ['creator_id', 'int NOT NULL', '发起人 ID（关联 users.id，一般为维修班长）'],
    [
      'contractor_id',
      'int NULL',
      '外协单位 ID（关联 contractors.id，从上游单据或模板继承）',
    ],
    ['order_no', "varchar(64) NOT NULL DEFAULT ''", '单据编号（对应样表编号栏）'],
    ['handling_dept', "varchar(128) NOT NULL DEFAULT ''", '经办部门（样表任务审批单）'],
    ['handler_name', "varchar(64) NOT NULL DEFAULT ''", '经办人姓名（样表任务审批单）'],
    ['task_name', "varchar(255) NOT NULL DEFAULT ''", '任务名称'],
    ['task_category', "varchar(32) NOT NULL DEFAULT ''", '任务类别（维修 / 保养 / 改造）'],
    ['planned_start_at', 'datetime NULL', '计划开工时间'],
    ['site_location', "varchar(255) NOT NULL DEFAULT ''", '施工地点'],
    ['contract_no', "varchar(128) NOT NULL DEFAULT ''", '外协单位名称及合同编号'],
    [
      'settlement_method',
      "varchar(32) NOT NULL DEFAULT ''",
      '结算方式（综合计价法 / 固定单价法）',
    ],
    ['task_content', 'text NULL', '任务理由、内容及费用估算说明'],
    ['amount_estimate', 'decimal(14,2) NULL', '费用估算金额（元），用于 5 万元审批链阈值判定'],
    ['acceptance_at', 'datetime NULL', '验收时间'],
    ['construction_duration', "varchar(64) NOT NULL DEFAULT ''", '施工工期'],
    ['acceptance_content', 'text NULL', '验收内容'],
    ['defect_record', 'text NULL', '遗留缺陷记录'],
    ['acceptance_opinion', 'text NULL', '验收意见'],
    ['acceptance_conclusion', 'text NULL', '验收结论'],
    [
      'source',
      "varchar(16) NOT NULL DEFAULT 'MANUAL'",
      '工单来源（MANUAL 手工 / SCHEDULED 定时生成 / MANUAL_ADMIN 管理员生成）',
    ],
    [
      'confirmed_at',
      'datetime NULL',
      '维修班长确认时间（确认后正式派发，状态转 IN_PROGRESS）',
    ],
    ['archive_key', 'varchar(255) NULL', 'PDF 归档文件对象存储 key'],
    ['archived_at', 'datetime NULL', 'PDF 归档时间'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  order_segments: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '段落唯一标识'],
    ['order_id', 'int NOT NULL', '所属工单 ID（关联 work_orders.id）'],
    ['author_id', 'int NOT NULL', '填写人 ID（关联 users.id，只能修改自己的段落）'],
    ['content', 'text NULL', '段落内容（实际工作内容、工程量或费用）'],
    ['seq', 'int NOT NULL DEFAULT 0', '段落排序序号（升序）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  approval_steps: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '审批节点唯一标识'],
    ['order_id', 'int NOT NULL', '所属工单 ID（关联 work_orders.id）'],
    [
      'step_role',
      'varchar(64) NOT NULL',
      '节点所需角色编码（如 DEPT_MANAGER_SUPERVISING，流程代码固化）',
    ],
    ['seq', 'int NOT NULL DEFAULT 0', '节点顺序（升序依次审批）'],
    ['assignee_id', 'int NULL', '实际处理人 ID（关联 users.id）'],
    [
      'action',
      "enum('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING'",
      '审批动作（PENDING 待处理 / APPROVED 通过 / REJECTED 驳回）',
    ],
    ['comment', 'text NULL', '审批意见（驳回时填写驳回理由）'],
    ['acted_at', 'datetime NULL', '审批处理时间'],
    ['reminded_at', 'datetime NULL', '上次催办时间（超时 24 小时 / 48 小时各催办一次）'],
    ['remind_count', 'int NOT NULL DEFAULT 0', '已催办次数（最多 2 次）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  signatures: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '签名记录唯一标识'],
    ['order_id', 'int NOT NULL', '所属工单 ID（关联 work_orders.id）'],
    ['user_id', 'int NOT NULL', '签署人 ID（关联 users.id）'],
    [
      'role',
      'varchar(64) NOT NULL',
      '签署时的角色编码（一人兼任多角色时只签一次，PDF 多栏位复用同一签名图）',
    ],
    ['image_key', 'varchar(255) NOT NULL', '签名图片对象存储 key（canvas 转 PNG 上传）'],
    ['signed_at', 'datetime NOT NULL', '签署时间（随签名一同渲染到 PDF）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '记录创建时间'],
  ],
  attachments: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '附件唯一标识'],
    ['order_id', 'int NOT NULL', '所属工单 ID（关联 work_orders.id）'],
    [
      'segment_id',
      'int NULL',
      '所属内容段落 ID（关联 order_segments.id，为空表示挂在整个工单上）',
    ],
    [
      'kind',
      "enum('IMAGE','VIDEO','SEAL') NOT NULL",
      '附件类型（IMAGE 图片 / VIDEO 录像 / SEAL 盖章件）',
    ],
    ['key', 'varchar(255) NOT NULL', '附件对象存储 key'],
    ['watermarked', 'tinyint NOT NULL DEFAULT 0', '是否已添加时间戳水印（防篡改取证）'],
    ['uploader_id', 'int NOT NULL', '上传人 ID（关联 users.id）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '上传时间'],
  ],
  scheduled_order_templates: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '模板唯一标识'],
    ['project_id', 'int NOT NULL', '所属项目 ID（关联 projects.id）'],
    ['name', 'varchar(255) NOT NULL', '模板名称'],
    [
      'cycle',
      "enum('WEEKLY','MONTHLY','QUARTERLY','HALF_YEARLY','YEARLY') NOT NULL",
      '生成周期（WEEKLY 每周 / MONTHLY 每月 / QUARTERLY 每季度 / HALF_YEARLY 每半年 / YEARLY 每年）',
    ],
    ['payload', 'json NULL', '生成工单的模板内容（任务名称、内容等 JSON）'],
    ['enabled', 'tinyint NOT NULL DEFAULT 1', '是否启用（关闭后定时器不再生成工单）'],
    ['last_generated_at', 'datetime NULL', '上次生成工单时间（避免同一周期内重复生成）'],
    ['group_id', 'int NULL', '生成工单派发到的群 ID（为空时使用项目主群）'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  configs: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '配置项唯一标识'],
    ['key', 'varchar(64) NOT NULL', '配置键（如 fee_threshold 审批金额阈值）'],
    ['value', 'varchar(255) NOT NULL', '配置值'],
    ['description', "varchar(255) NOT NULL DEFAULT ''", '配置说明'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
    [
      'updated_at',
      'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      '最后更新时间',
    ],
  ],
  positions: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '职位唯一标识'],
    ['name', 'varchar(255) NULL', '职位名称'],
    ['supervisor_id', 'int NULL', '直属上级职位 ID（自关联 positions.id）'],
  ],
  departments: [
    ['id', 'int NOT NULL AUTO_INCREMENT', '部门唯一标识'],
    [
      'superdep_id',
      'int NULL',
      '上级部门 ID（自关联 departments.id，为空表示顶级部门）',
    ],
    ['name', 'varchar(255) NULL', '部门名称'],
    ['created_at', 'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)', '创建时间'],
  ],
};

/** 生成「ALTER TABLE … MODIFY COLUMN … COMMENT」语句；clear=true 时清空注释（down 用）。 */
function buildColumnStatements(clear: boolean): string[] {
  return Object.entries(COLUMN_COMMENTS).map(([table, columns]) => {
    const modifies = columns
      .map(
        ([column, definition, comment]) =>
          `  MODIFY COLUMN \`${column}\` ${definition} COMMENT '${clear ? '' : comment}'`,
      )
      .join(',\n');
    return `ALTER TABLE \`${table}\`\n${modifies}`;
  });
}

/**
 * 统一补齐全部业务表的中文表注释与列注释（与实体 comment 保持一致）。
 * 注释仅供 DBA/运维查表理解字段含义，不含业务逻辑，数据不受影响。
 */
export class AddTableComments1723700000009 implements MigrationInterface {
  name = 'AddTableComments1723700000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const statement of buildColumnStatements(false)) {
      await queryRunner.query(statement);
    }
    for (const [table, comment] of Object.entries(TABLE_COMMENTS)) {
      await queryRunner.query(`ALTER TABLE \`${table}\` COMMENT = '${comment}'`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table] of Object.entries(TABLE_COMMENTS)) {
      await queryRunner.query(`ALTER TABLE \`${table}\` COMMENT = ''`);
    }
    for (const statement of buildColumnStatements(true)) {
      await queryRunner.query(statement);
    }
  }
}
