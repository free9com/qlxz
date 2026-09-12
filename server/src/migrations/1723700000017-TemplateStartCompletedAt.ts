import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 定时模板时间字段：
 * 1. `last_generated_at`（上次生成）改名 `start_at`（开始时间）——语义不变，
 *    仍是周期计时的起点（生成工单时写入），只是对外展示为「开始时间」。
 * 2. 新增 `completed_at`（完成时间），记录本轮定时工单的完成时间，未完成时为空。
 *
 * 说明：
 * 1. dev 环境 `synchronize: true`，若先启动服务再跑迁移，synchronize 会直接 DROP 掉
 *    `last_generated_at`（历史开始时间丢失）；因此请先执行 `npm run migration:run` 再启动服务。
 * 2. 逐段按"存在才做"判断，保证重复执行不报错。
 */

/** 列是否存在。 */
async function columnExists(
  queryRunner: QueryRunner,
  table: string,
  column: string,
): Promise<boolean> {
  const rows = await queryRunner.query(
    `SELECT 1 AS \`ok\` FROM information_schema.COLUMNS
      WHERE \`TABLE_SCHEMA\` = DATABASE()
        AND \`TABLE_NAME\` = ?
        AND \`COLUMN_NAME\` = ?
      LIMIT 1`,
    [table, column],
  );
  return rows.length > 0;
}

export class TemplateStartCompletedAt1723700000017 implements MigrationInterface {
  name = 'TemplateStartCompletedAt1723700000017';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasLegacy =
      (await columnExists(queryRunner, 'scheduled_task_templates', 'last_generated_at')) &&
      !(await columnExists(queryRunner, 'scheduled_task_templates', 'start_at'));

    if (hasLegacy) {
      await queryRunner.query(`
        ALTER TABLE \`scheduled_task_templates\`
          CHANGE \`last_generated_at\` \`start_at\` datetime NULL
          COMMENT '开始时间（周期计时起点，避免同一周期内重复生成；留空表示未开始）'
      `);
    }
    if (!(await columnExists(queryRunner, 'scheduled_task_templates', 'start_at'))) {
      await queryRunner.query(`
        ALTER TABLE \`scheduled_task_templates\`
          ADD COLUMN \`start_at\` datetime NULL
          COMMENT '开始时间（周期计时起点，避免同一周期内重复生成；留空表示未开始）'
          AFTER \`enabled\`
      `);
    }
    if (!(await columnExists(queryRunner, 'scheduled_task_templates', 'completed_at'))) {
      await queryRunner.query(`
        ALTER TABLE \`scheduled_task_templates\`
          ADD COLUMN \`completed_at\` datetime NULL
          COMMENT '完成时间（本轮定时工单的完成时间，未完成时为空）' AFTER \`start_at\`
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await columnExists(queryRunner, 'scheduled_task_templates', 'completed_at')) {
      await queryRunner.query(
        'ALTER TABLE `scheduled_task_templates` DROP COLUMN `completed_at`',
      );
    }
    if (
      (await columnExists(queryRunner, 'scheduled_task_templates', 'start_at')) &&
      !(await columnExists(queryRunner, 'scheduled_task_templates', 'last_generated_at'))
    ) {
      await queryRunner.query(`
        ALTER TABLE \`scheduled_task_templates\`
          CHANGE \`start_at\` \`last_generated_at\` datetime NULL
          COMMENT '上次生成工单时间（避免同一周期内重复生成）'
      `);
    }
  }
}
