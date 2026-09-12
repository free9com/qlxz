import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T10-12（Contract）：下线旧审批节点表 `approval_steps`。
 *
 * 前置条件（均已确认）：
 * - 读取方 —— 详情 / @面板 / 面板待办映射 / PDF 装配 —— 全部改由流程引擎
 *   现场投影（`tasks/approval-steps.view.ts`），不再落库；
 * - 写入方 —— 流转后的 `syncApprovalSteps` 投影 —— 已随本 ticket 移除；
 * - 存量数据 —— 经核查该表为 0 行（ticket 11 的前置检查），无需回填、无备份表。
 *
 * 此后审批数据只有一套真相：`flow_definitions / flow_nodes / flow_skips`（定义）
 * 与 `flow_instances / flow_tasks / flow_his_tasks`（运行）。
 *
 * 守卫式：dev 的 `synchronize: true` 可能已把表删掉。
 */
export class DropApprovalSteps1723700000027 implements MigrationInterface {
  name = 'DropApprovalSteps1723700000027';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await tableExists(queryRunner, 'approval_steps')) {
      await queryRunner.query('DROP TABLE `approval_steps`');
    }
  }

  /**
   * 回滚：按迁移 000（建表）+ 002（催办字段）+ 009（注释）+ 010（task_id 改名与约束名）
   * 声明过的形状重建**空表**。原表数据不可恢复——下线前已核实为 0 行。
   */
  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await tableExists(queryRunner, 'approval_steps')) return;
    await queryRunner.query(`
      CREATE TABLE \`approval_steps\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '审批节点唯一标识',
        \`task_id\` int NOT NULL COMMENT '所属工单 ID（关联 tasks.id）',
        \`step_role\` varchar(64) NOT NULL COMMENT '节点所需角色编码（如 DEPT_MANAGER_SUPERVISING，流程代码固化）',
        \`seq\` int NOT NULL DEFAULT 0 COMMENT '节点顺序（升序依次审批）',
        \`assignee_id\` int NULL COMMENT '实际处理人 ID（关联 users.id）',
        \`action\` enum('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING' COMMENT '审批动作（PENDING 待处理 / APPROVED 通过 / REJECTED 驳回）',
        \`comment\` text NULL COMMENT '审批意见（驳回时填写驳回理由）',
        \`acted_at\` datetime NULL COMMENT '审批处理时间',
        \`reminded_at\` datetime NULL COMMENT '上次催办时间（超时 24 小时 / 48 小时各催办一次）',
        \`remind_count\` int NOT NULL DEFAULT 0 COMMENT '已催办次数（最多 2 次）',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
        INDEX \`IDX_approval_steps_task_seq\` (\`task_id\`, \`seq\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_approval_steps_task\` FOREIGN KEY (\`task_id\`) REFERENCES \`tasks\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_approval_steps_assignee\` FOREIGN KEY (\`assignee_id\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB COMMENT='审批节点表：工单审批流各环节的处理记录与催办状态（已下线，仅回滚用）'
    `);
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
