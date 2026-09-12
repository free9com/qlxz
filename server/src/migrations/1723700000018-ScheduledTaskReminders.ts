import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 定时工单批量生成 + 开工前提醒：
 * 1. `tasks` 增加 `template_id`（来源定时模板；批量生成按「模板 + 计划开工时间」去重）
 * 2. `scheduled_task_templates` 增加 `notify_lead_days`（开工前提醒提前天数，默认 7 天）
 * 3. 新建 `scheduled_task_reminders`（定时工单开工前提醒：notify_at / sent_at / 发送统计）
 *
 * 说明：
 * 1. dev 环境 `synchronize: true` 会自动建表建列；本迁移按"存在才做"逐段守卫，
 *    两种库状态下执行都正确（升级生产库请先 `npm run migration:run` 再启动服务）。
 * 2. 外键按 constraint 名判重，避免重复执行报错。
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

/** 外键约束是否已存在。 */
async function fkExists(queryRunner: QueryRunner, name: string): Promise<boolean> {
  const rows = await queryRunner.query(
    `SELECT 1 AS \`ok\` FROM information_schema.TABLE_CONSTRAINTS
      WHERE \`CONSTRAINT_SCHEMA\` = DATABASE()
        AND \`CONSTRAINT_NAME\` = ?
        AND \`CONSTRAINT_TYPE\` = 'FOREIGN KEY'
      LIMIT 1`,
    [name],
  );
  return rows.length > 0;
}

export class ScheduledTaskReminders1723700000018 implements MigrationInterface {
  name = 'ScheduledTaskReminders1723700000018';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await columnExists(queryRunner, 'tasks', 'template_id'))) {
      await queryRunner.query(`
        ALTER TABLE \`tasks\`
          ADD COLUMN \`template_id\` int NULL
          COMMENT '来源定时模板 ID（关联 scheduled_task_templates.id；批量生成按此去重）'
          AFTER \`source\`
      `);
    }
    if (
      (await columnExists(queryRunner, 'tasks', 'template_id')) &&
      (await queryRunner.hasTable('scheduled_task_templates')) &&
      !(await fkExists(queryRunner, 'FK_tasks_template_id'))
    ) {
      await queryRunner.query(`
        ALTER TABLE \`tasks\`
          ADD CONSTRAINT \`FK_tasks_template_id\`
          FOREIGN KEY (\`template_id\`) REFERENCES \`scheduled_task_templates\` (\`id\`)
          ON DELETE SET NULL
      `);
    }

    if (!(await columnExists(queryRunner, 'scheduled_task_templates', 'notify_lead_days'))) {
      await queryRunner.query(`
        ALTER TABLE \`scheduled_task_templates\`
          ADD COLUMN \`notify_lead_days\` int NULL DEFAULT 7
          COMMENT '开工前提醒的提前天数（默认 7 天）' AFTER \`completed_at\`
      `);
    }

    if (!(await queryRunner.hasTable('scheduled_task_reminders'))) {
      await queryRunner.query(`
        CREATE TABLE \`scheduled_task_reminders\` (
          \`id\` int NOT NULL AUTO_INCREMENT,
          \`task_id\` int NOT NULL COMMENT '工单 ID（关联 tasks.id）',
          \`notify_at\` datetime NOT NULL COMMENT '计划提醒时间（工单计划开工时间 - 提前天数）',
          \`sent_at\` datetime NULL COMMENT '实际发送时间（为空表示待发送）',
          \`recipient_count\` int NOT NULL DEFAULT 0 COMMENT '目标人数（群内命中提醒角色的成员数，去重）',
          \`sent_count\` int NOT NULL DEFAULT 0 COMMENT '实际推送成功人数',
          \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
          \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`IDX_scheduled_task_reminders_task_id\` (\`task_id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
          COMMENT='定时工单开工前提醒表：到期向群内相关角色推送订阅消息，sentAt 标记已发'
      `);

      if (!(await fkExists(queryRunner, 'FK_scheduled_task_reminders_task_id'))) {
        await queryRunner.query(`
          ALTER TABLE \`scheduled_task_reminders\`
            ADD CONSTRAINT \`FK_scheduled_task_reminders_task_id\`
            FOREIGN KEY (\`task_id\`) REFERENCES \`tasks\` (\`id\`) ON DELETE CASCADE
        `);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await fkExists(queryRunner, 'FK_scheduled_task_reminders_task_id')) {
      await queryRunner.query(
        'ALTER TABLE `scheduled_task_reminders` DROP FOREIGN KEY `FK_scheduled_task_reminders_task_id`',
      );
    }
    if (await queryRunner.hasTable('scheduled_task_reminders')) {
      await queryRunner.query('DROP TABLE `scheduled_task_reminders`');
    }
    if (await columnExists(queryRunner, 'scheduled_task_templates', 'notify_lead_days')) {
      await queryRunner.query(
        'ALTER TABLE `scheduled_task_templates` DROP COLUMN `notify_lead_days`',
      );
    }
    if (await fkExists(queryRunner, 'FK_tasks_template_id')) {
      await queryRunner.query('ALTER TABLE `tasks` DROP FOREIGN KEY `FK_tasks_template_id`');
    }
    if (await columnExists(queryRunner, 'tasks', 'template_id')) {
      await queryRunner.query('ALTER TABLE `tasks` DROP COLUMN `template_id`');
    }
  }
}
