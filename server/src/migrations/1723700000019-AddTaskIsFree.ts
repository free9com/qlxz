import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 工单新增 `is_free`（是否免费工单：免单据①审批）。
 *
 * 与 `source` 冗余：B 线（SCHEDULED / MANUAL_ADMIN）= 免费工单，A 线（MANUAL）= 付费工单。
 * 加列同时回填存量数据，保证历史工单的筛选/导出语义一致。
 *
 * 幂等：dev 环境若由 `synchronize: true` 先建出该列，则跳过 ADD COLUMN，仅执行回填。
 */
export class AddTaskIsFree1723700000019 implements MigrationInterface {
  name = 'AddTaskIsFree1723700000019';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: Array<{ c: number }> = await queryRunner.query(`
      SELECT COUNT(*) AS \`c\`
        FROM information_schema.COLUMNS
       WHERE \`TABLE_SCHEMA\` = DATABASE()
         AND \`TABLE_NAME\` = 'tasks'
         AND \`COLUMN_NAME\` = 'is_free'
    `);
    if (Number(rows[0]?.c ?? 0) === 0) {
      await queryRunner.query(`
        ALTER TABLE \`tasks\`
          ADD COLUMN \`is_free\` tinyint(1) NOT NULL DEFAULT 0
          COMMENT '是否免费工单（免单据①审批；B 线默认 1，A 线 0）'
          AFTER \`source\`
      `);
    }
    // 回填：B 线（定时生成 / 项目管理员手动生成）视为免费工单
    await queryRunner.query(`
      UPDATE \`tasks\`
         SET \`is_free\` = 1
       WHERE \`source\` IN ('SCHEDULED', 'MANUAL_ADMIN')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: Array<{ c: number }> = await queryRunner.query(`
      SELECT COUNT(*) AS \`c\`
        FROM information_schema.COLUMNS
       WHERE \`TABLE_SCHEMA\` = DATABASE()
         AND \`TABLE_NAME\` = 'tasks'
         AND \`COLUMN_NAME\` = 'is_free'
    `);
    if (Number(rows[0]?.c ?? 0) > 0) {
      await queryRunner.query('ALTER TABLE `tasks` DROP COLUMN `is_free`');
    }
  }
}
