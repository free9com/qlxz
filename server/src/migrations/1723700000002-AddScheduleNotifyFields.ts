import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T07：定时工单与催办字段。
 * - work_orders 增加 PENDING_CONFIRM 状态、confirmed_at 字段
 * - scheduled_order_templates 增加 last_generated_at、group_id
 * - approval_steps 增加 reminded_at、remind_count（催办追踪）
 */
export class AddScheduleNotifyFields1723700000002 implements MigrationInterface {
  name = 'AddScheduleNotifyFields1723700000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`work_orders\`
        MODIFY \`status\` enum('DRAFT','PENDING_CONFIRM','IN_PROGRESS','COMPLETED','ARCHIVED') NOT NULL DEFAULT 'DRAFT'
    `);
    await queryRunner.query(`
      ALTER TABLE \`work_orders\`
        ADD COLUMN \`confirmed_at\` datetime NULL AFTER \`source\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`scheduled_order_templates\`
        ADD COLUMN \`last_generated_at\` datetime NULL AFTER \`enabled\`,
        ADD COLUMN \`group_id\` int NULL AFTER \`last_generated_at\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`approval_steps\`
        ADD COLUMN \`reminded_at\` datetime NULL AFTER \`acted_at\`,
        ADD COLUMN \`remind_count\` int NOT NULL DEFAULT 0 AFTER \`reminded_at\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`approval_steps\`
        DROP COLUMN \`remind_count\`,
        DROP COLUMN \`reminded_at\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`scheduled_order_templates\`
        DROP COLUMN \`group_id\`,
        DROP COLUMN \`last_generated_at\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`work_orders\`
        DROP COLUMN \`confirmed_at\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`work_orders\`
        MODIFY \`status\` enum('DRAFT','IN_PROGRESS','COMPLETED','ARCHIVED') NOT NULL DEFAULT 'DRAFT'
    `);
  }
}
