import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T08：PDF 归档字段。
 * - work_orders 增加 archive_key（PDF 对象存储 key）、archived_at（归档时间）
 */
export class AddArchiveFields1723700000003 implements MigrationInterface {
  name = 'AddArchiveFields1723700000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`work_orders\`
        ADD COLUMN \`archive_key\` varchar(255) NULL AFTER \`confirmed_at\`,
        ADD COLUMN \`archived_at\` datetime NULL AFTER \`archive_key\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`work_orders\`
        DROP COLUMN \`archived_at\`,
        DROP COLUMN \`archive_key\`
    `);
  }
}
