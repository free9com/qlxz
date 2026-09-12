import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T10-04：流程引擎运行侧三张表（flow_instances / flow_tasks / flow_his_tasks）。
 *
 * 幂等：dev 环境 `synchronize: true` 可能抢先建表，故建表 / 建索引 / 建外键前
 * 一律先查 information_schema；`down()` 删表同样先判断存在。
 * 实体不声明 `@ManyToOne`，外键名完全由本迁移掌握。
 */
export class AddFlowRuntimeTables1723700000021 implements MigrationInterface {
  name = 'AddFlowRuntimeTables1723700000021';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await tableExists(queryRunner, 'flow_instances'))) {
      await queryRunner.query(`
        CREATE TABLE \`flow_instances\` (
          \`id\` int NOT NULL AUTO_INCREMENT COMMENT '实例唯一标识',
          \`definition_id\` int NOT NULL COMMENT '流程定义 ID（快照另存 def_json）',
          \`business_id\` varchar(64) NOT NULL COMMENT '业务单据标识（如 task:123；引擎只当不透明字符串使用）',
          \`node_code\` varchar(64) NOT NULL COMMENT '当前所在节点编码',
          \`node_name\` varchar(100) NULL COMMENT '当前所在节点名称',
          \`node_type\` tinyint NOT NULL DEFAULT 1 COMMENT '当前节点类型',
          \`flow_status\` varchar(20) NOT NULL DEFAULT 'RUNNING' COMMENT '流程状态（RUNNING/COMPLETED/REJECTED/TERMINATED）',
          \`activity_status\` tinyint(1) NOT NULL DEFAULT 1 COMMENT '激活状态（0 挂起 / 1 激活）',
          \`variable\` text NULL COMMENT '流程变量（JSON，供跳转条件求值）',
          \`def_json\` text NOT NULL COMMENT '启动时的流程定义快照（nodes + skips JSON），推进只读此列',
          \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
          \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB COMMENT='流程实例表：一次流程执行（含定义快照与流程变量）'
      `);
    }

    if (!(await tableExists(queryRunner, 'flow_tasks'))) {
      await queryRunner.query(`
        CREATE TABLE \`flow_tasks\` (
          \`id\` int NOT NULL AUTO_INCREMENT COMMENT '待办唯一标识',
          \`instance_id\` int NOT NULL COMMENT '所属流程实例 ID',
          \`definition_id\` int NOT NULL COMMENT '流程定义 ID',
          \`node_code\` varchar(64) NOT NULL COMMENT '节点编码',
          \`node_name\` varchar(100) NULL COMMENT '节点名称',
          \`node_type\` tinyint NOT NULL DEFAULT 1 COMMENT '节点类型',
          \`permission_flag\` varchar(200) NULL COMMENT '办理角色编码（来自节点 permission_flag，多个用逗号分隔）',
          \`flow_status\` varchar(20) NOT NULL DEFAULT 'RUNNING' COMMENT '任务状态（RUNNING 待办理）',
          \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '任务生成时间',
          \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB COMMENT='流程待办任务表：当前待办理的任务（办完即归档并删除）'
      `);
    }

    if (!(await tableExists(queryRunner, 'flow_his_tasks'))) {
      await queryRunner.query(`
        CREATE TABLE \`flow_his_tasks\` (
          \`id\` int NOT NULL AUTO_INCREMENT COMMENT '历史记录唯一标识',
          \`instance_id\` int NOT NULL COMMENT '所属流程实例 ID',
          \`task_id\` int NULL COMMENT '归档前对应的待办任务 ID',
          \`definition_id\` int NOT NULL COMMENT '流程定义 ID',
          \`node_code\` varchar(64) NOT NULL COMMENT '起点节点编码',
          \`node_name\` varchar(100) NULL COMMENT '起点节点名称',
          \`node_type\` tinyint NOT NULL DEFAULT 1 COMMENT '起点节点类型',
          \`target_node_code\` varchar(64) NULL COMMENT '目标节点编码（驳回时为回退到的节点）',
          \`target_node_name\` varchar(100) NULL COMMENT '目标节点名称',
          \`approver_id\` int NULL COMMENT '办理人 ID（驳回作废的节点为空）',
          \`skip_type\` varchar(16) NOT NULL COMMENT '流转类型（PASS 通过 / REJECT 驳回）',
          \`flow_status\` varchar(20) NOT NULL DEFAULT 'RUNNING' COMMENT '办理后流程所处状态',
          \`message\` text NULL COMMENT '办理意见（驳回时填驳回理由）',
          \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '任务生成时间',
          \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '办理完成时间',
          PRIMARY KEY (\`id\`)
        ) ENGINE=InnoDB COMMENT='流程历史任务表：已办理任务的流转轨迹（驳回作废亦在此留痕）'
      `);
    }

    await ensureIndex(queryRunner, 'flow_instances', 'IDX_flow_instances_business', false, '`business_id`');
    await ensureIndex(queryRunner, 'flow_tasks', 'IDX_flow_tasks_instance', false, '`instance_id`');
    await ensureIndex(
      queryRunner,
      'flow_his_tasks',
      'IDX_flow_his_tasks_instance',
      false,
      '`instance_id`',
    );

    await ensureForeignKey(
      queryRunner,
      'flow_instances',
      'FK_flow_instances_definition',
      'definition_id',
      'flow_definitions',
    );
    await ensureForeignKey(
      queryRunner,
      'flow_tasks',
      'FK_flow_tasks_instance',
      'instance_id',
      'flow_instances',
    );
    await ensureForeignKey(
      queryRunner,
      'flow_his_tasks',
      'FK_flow_his_tasks_instance',
      'instance_id',
      'flow_instances',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await dropTableIfExists(queryRunner, 'flow_his_tasks');
    await dropTableIfExists(queryRunner, 'flow_tasks');
    await dropTableIfExists(queryRunner, 'flow_instances');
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
  refTable: string,
): Promise<void> {
  if (await constraintExists(queryRunner, table, constraintName)) return;
  await queryRunner.query(
    `ALTER TABLE \`${table}\`
       ADD CONSTRAINT \`${constraintName}\`
       FOREIGN KEY (\`${column}\`) REFERENCES \`${refTable}\`(\`id\`) ON DELETE CASCADE`,
  );
}

async function dropTableIfExists(queryRunner: QueryRunner, table: string): Promise<void> {
  if (!(await tableExists(queryRunner, table))) return;
  await queryRunner.query(`DROP TABLE \`${table}\``);
}
