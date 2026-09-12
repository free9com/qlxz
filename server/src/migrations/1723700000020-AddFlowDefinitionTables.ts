import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T10-03：流程引擎定义侧三张表（flow_definitions / flow_nodes / flow_skips）。
 *
 * 幂等：dev 环境 `synchronize: true` 可能抢先把表建出来（但不会建索引/外键），
 * 故建表、建索引、建外键前一律先查 information_schema；`down()` 删表同样先判断存在。
 *
 * 注：实体不声明 `@ManyToOne` 关系，外键名完全由本迁移掌握，
 * 规避 CONTEXT.md 记录的「synchronize 与手写外键名打架」坑。
 */
export class AddFlowDefinitionTables1723700000020 implements MigrationInterface {
  name = 'AddFlowDefinitionTables1723700000020';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await tableExists(queryRunner, 'flow_definitions'))) {
      await queryRunner.query(`
        CREATE TABLE \`flow_definitions\` (
          \`id\` int NOT NULL AUTO_INCREMENT COMMENT '流程定义唯一标识',
          \`flow_code\` varchar(64) NOT NULL COMMENT '流程编码（引擎按编码查找定义，同一编码可并存多个版本）',
          \`flow_name\` varchar(100) NOT NULL COMMENT '流程名称',
          \`version\` varchar(20) NOT NULL DEFAULT '1' COMMENT '版本号（同一流程编码下可并存多版本，默认 1）',
          \`is_published\` tinyint(1) NOT NULL DEFAULT 0 COMMENT '是否已发布（未发布的定义不可用于启动实例）',
          \`activity_status\` tinyint(1) NOT NULL DEFAULT 1 COMMENT '激活状态（0 挂起 / 1 激活；挂起的定义不被新实例采用）',
          \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
          \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
          PRIMARY KEY (\`id\`),
          KEY \`IDX_flow_definitions_code\` (\`flow_code\`)
        ) ENGINE=InnoDB COMMENT='流程定义表：审批/签署流程的定义（编码 + 版本 + 发布态）'
      `);
    }

    if (!(await tableExists(queryRunner, 'flow_nodes'))) {
      await queryRunner.query(`
        CREATE TABLE \`flow_nodes\` (
          \`id\` int NOT NULL AUTO_INCREMENT COMMENT '节点唯一标识',
          \`definition_id\` int NOT NULL COMMENT '所属流程定义 ID（关联 flow_definitions.id，删除定义时级联）',
          \`node_code\` varchar(64) NOT NULL COMMENT '节点编码（同一定义内唯一，跳转边通过编码引用节点）',
          \`node_name\` varchar(100) NULL COMMENT '节点名称',
          \`node_type\` tinyint NOT NULL DEFAULT 1 COMMENT '节点类型（0 开始 / 1 中间 / 2 结束 / 3 互斥网关 / 4 并行网关）',
          \`permission_flag\` varchar(200) NULL COMMENT '办理角色编码（ROLE_CODE 的值，多个用逗号分隔；空表示不限角色）',
          \`seq\` int NOT NULL DEFAULT 0 COMMENT '展示与遍历顺序（路由以 flow_skips 的边为准，此列仅供展示与 PDF 排序）',
          \`node_ratio\` decimal(6,3) NULL COMMENT '会签通过比例（0~1，留待会签节点使用；空表示需全部通过）',
          \`ext\` text NULL COMMENT '节点扩展属性（JSON 字符串，留待存 PDF 样表槽位元数据）',
          \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
          \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB COMMENT='流程节点表：流程定义下的节点（开始/中间/结束/网关）'
      `);
    }

    if (!(await tableExists(queryRunner, 'flow_skips'))) {
      await queryRunner.query(`
        CREATE TABLE \`flow_skips\` (
          \`id\` int NOT NULL AUTO_INCREMENT COMMENT '跳转唯一标识',
          \`definition_id\` int NOT NULL COMMENT '所属流程定义 ID（关联 flow_definitions.id，删除定义时级联）',
          \`now_node_code\` varchar(64) NOT NULL COMMENT '起点节点编码',
          \`next_node_code\` varchar(64) NOT NULL COMMENT '终点节点编码',
          \`skip_type\` varchar(16) NOT NULL DEFAULT 'PASS' COMMENT '流转类型（PASS 通过 / REJECT 驳回）',
          \`skip_condition\` varchar(500) NULL COMMENT '跳转条件表达式（空表示无条件；语法见 condition-expression）',
          \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
          \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB COMMENT='流程节点跳转表：节点之间的流转边（通过/驳回各指向不同去向）'
      `);
    }

    // 表可能由 synchronize 先建出来（此时索引/外键缺失），故单独守卫补齐。
    await ensureIndex(
      queryRunner,
      'flow_nodes',
      'IDX_flow_nodes_definition_node_code',
      true,
      '`definition_id`, `node_code`',
    );
    await ensureIndex(
      queryRunner,
      'flow_skips',
      'IDX_flow_skips_definition_now_node',
      false,
      '`definition_id`, `now_node_code`',
    );
    await ensureForeignKey(queryRunner, 'flow_nodes', 'FK_flow_nodes_definition', 'definition_id');
    await ensureForeignKey(queryRunner, 'flow_skips', 'FK_flow_skips_definition', 'definition_id');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 子表先删，避免外键拦住。
    await dropTableIfExists(queryRunner, 'flow_skips');
    await dropTableIfExists(queryRunner, 'flow_nodes');
    await dropTableIfExists(queryRunner, 'flow_definitions');
  }
}

async function tableExists(queryRunner: QueryRunner, table: string): Promise<boolean> {
  const rows: Array<{ c: number }> = await queryRunner.query(
    `SELECT COUNT(*) AS \`c\`
       FROM information_schema.TABLES
      WHERE \`TABLE_SCHEMA\` = DATABASE()
        AND \`TABLE_NAME\` = ?`,
    [table],
  );
  return Number(rows[0]?.c ?? 0) > 0;
}

async function indexExists(
  queryRunner: QueryRunner,
  table: string,
  indexName: string,
): Promise<boolean> {
  const rows: Array<{ c: number }> = await queryRunner.query(
    `SELECT COUNT(*) AS \`c\`
       FROM information_schema.STATISTICS
      WHERE \`TABLE_SCHEMA\` = DATABASE()
        AND \`TABLE_NAME\` = ?
        AND \`INDEX_NAME\` = ?`,
    [table, indexName],
  );
  return Number(rows[0]?.c ?? 0) > 0;
}

async function constraintExists(
  queryRunner: QueryRunner,
  table: string,
  constraintName: string,
): Promise<boolean> {
  const rows: Array<{ c: number }> = await queryRunner.query(
    `SELECT COUNT(*) AS \`c\`
       FROM information_schema.TABLE_CONSTRAINTS
      WHERE \`CONSTRAINT_SCHEMA\` = DATABASE()
        AND \`TABLE_NAME\` = ?
        AND \`CONSTRAINT_NAME\` = ?`,
    [table, constraintName],
  );
  return Number(rows[0]?.c ?? 0) > 0;
}

async function ensureIndex(
  queryRunner: QueryRunner,
  table: string,
  indexName: string,
  unique: boolean,
  columns: string,
): Promise<void> {
  if (await indexExists(queryRunner, table, indexName)) return;
  await queryRunner.query(
    `ALTER TABLE \`${table}\` ADD ${unique ? 'UNIQUE ' : ''}INDEX \`${indexName}\` (${columns})`,
  );
}

async function ensureForeignKey(
  queryRunner: QueryRunner,
  table: string,
  constraintName: string,
  column: string,
): Promise<void> {
  if (await constraintExists(queryRunner, table, constraintName)) return;
  await queryRunner.query(
    `ALTER TABLE \`${table}\`
       ADD CONSTRAINT \`${constraintName}\`
       FOREIGN KEY (\`${column}\`) REFERENCES \`flow_definitions\`(\`id\`) ON DELETE CASCADE`,
  );
}

async function dropTableIfExists(queryRunner: QueryRunner, table: string): Promise<void> {
  if (!(await tableExists(queryRunner, table))) return;
  await queryRunner.query(`DROP TABLE \`${table}\``);
}
