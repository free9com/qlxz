import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T10-05：会签需要的两个字段。
 * - `flow_instances.participants`：启动时的参与者名单（JSON `[{userId, roles}]`），
 *   引擎据此解析每个节点的办理人并按 userId 去重。
 * - `flow_tasks.assignee_id`：待办归属的具体用户（会签时一人一条）。
 *
 * 守卫式：dev 的 `synchronize: true` 可能已加列。
 */
export class AddFlowAssigneeFields1723700000022 implements MigrationInterface {
  name = 'AddFlowAssigneeFields1723700000022';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await columnExists(queryRunner, 'flow_instances', 'participants'))) {
      await queryRunner.query(`
        ALTER TABLE \`flow_instances\`
          ADD COLUMN \`participants\` text NULL
          COMMENT '参与者名单（JSON [{userId, roles}]，供会签办理人解析与去重）'
          AFTER \`variable\`
      `);
    }
    if (!(await columnExists(queryRunner, 'flow_tasks', 'assignee_id'))) {
      await queryRunner.query(`
        ALTER TABLE \`flow_tasks\`
          ADD COLUMN \`assignee_id\` int NULL
          COMMENT '待办归属用户 ID（会签一人一条；按角色生成的待办为空）'
          AFTER \`permission_flag\`
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await columnExists(queryRunner, 'flow_tasks', 'assignee_id')) {
      await queryRunner.query('ALTER TABLE `flow_tasks` DROP COLUMN `assignee_id`');
    }
    if (await columnExists(queryRunner, 'flow_instances', 'participants')) {
      await queryRunner.query('ALTER TABLE `flow_instances` DROP COLUMN `participants`');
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
