import { MigrationInterface, QueryRunner } from 'typeorm';

const CYCLE_DEFINITION =
  "enum('WEEKLY','MONTHLY','QUARTERLY','HALF_YEARLY','YEARLY') NOT NULL";
const CYCLE_COMMENT =
  '生成周期（WEEKLY 每周 / MONTHLY 每月 / QUARTERLY 每季度 / HALF_YEARLY 每半年 / YEARLY 每年）';

/**
 * 定时模板周期扩展：在周/月/季度之外增加「每半年」「每年」。
 * 仅放宽枚举取值，存量数据不受影响。
 */
export class AddScheduleCycleHalfYearYearly1723700000014 implements MigrationInterface {
  name = 'AddScheduleCycleHalfYearYearly1723700000014';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`scheduled_task_templates\`
        MODIFY COLUMN \`cycle\` ${CYCLE_DEFINITION} COMMENT '${CYCLE_COMMENT}'
    `);
    await queryRunner.query(`
      ALTER TABLE \`scheduled_task_templates\`
        COMMENT = '定时工单模板表：按周/月/季度/半年/年周期自动生成免费工单'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`scheduled_task_templates\`
        MODIFY COLUMN \`cycle\` enum('WEEKLY','MONTHLY','QUARTERLY') NOT NULL
        COMMENT '生成周期（WEEKLY 每周 / MONTHLY 每月 / QUARTERLY 每季度）'
    `);
    await queryRunner.query(`
      ALTER TABLE \`scheduled_task_templates\`
        COMMENT = '定时工单模板表：按周/月/季度周期自动生成免费工单'
    `);
  }
}
