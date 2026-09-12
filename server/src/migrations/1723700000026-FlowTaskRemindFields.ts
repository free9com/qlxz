import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T10-10：催办载体从 `approval_steps` 迁至 `flow_tasks`。
 *
 * 超时催办的「上次催办时间 / 已催次数」原挂在旧审批节点上，改挂引擎待办；
 * 催办规则本身不变（24 小时催第一次、48 小时催第二次，最多两次）。
 *
 * 守卫式：dev 的 `synchronize: true` 可能已加列。
 */
export class FlowTaskRemindFields1723700000026 implements MigrationInterface {
  name = 'FlowTaskRemindFields1723700000026';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await columnExists(queryRunner, 'flow_tasks', 'reminded_at'))) {
      await queryRunner.query(`
        ALTER TABLE \`flow_tasks\`
          ADD COLUMN \`reminded_at\` datetime NULL
          COMMENT '上次催办时间（超时 24 小时 / 48 小时各催办一次）'
          AFTER \`flow_status\`
      `);
    }
    if (!(await columnExists(queryRunner, 'flow_tasks', 'remind_count'))) {
      await queryRunner.query(`
        ALTER TABLE \`flow_tasks\`
          ADD COLUMN \`remind_count\` int NOT NULL DEFAULT 0
          COMMENT '已催办次数（最多 2 次）'
          AFTER \`reminded_at\`
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await columnExists(queryRunner, 'flow_tasks', 'remind_count')) {
      await queryRunner.query('ALTER TABLE `flow_tasks` DROP COLUMN `remind_count`');
    }
    if (await columnExists(queryRunner, 'flow_tasks', 'reminded_at')) {
      await queryRunner.query('ALTER TABLE `flow_tasks` DROP COLUMN `reminded_at`');
    }
  }
}

async function columnExists(
  queryRunner: QueryRunner,
  table: string,
  column: string,
): Promise<boolean> {
  const rows: Array<{ c: number }> = await queryRunner.query(
    `SELECT COUNT(*) AS \`c\`
       FROM information_schema.COLUMNS
      WHERE \`TABLE_SCHEMA\` = DATABASE()
        AND \`TABLE_NAME\` = ?
        AND \`COLUMN_NAME\` = ?`,
    [table, column],
  );
  return Number(rows[0]?.c ?? 0) > 0;
}
