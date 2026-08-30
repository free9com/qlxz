import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 合同类型（合同 / 采购）。
 * - contracts 表增加 type 枚举列：CONTRACT（合同）/ PURCHASE（采购）。
 * - 存量数据默认 CONTRACT（现有登记的都是合同）。
 */
export class AddContractType1723700000013 implements MigrationInterface {
  name = 'AddContractType1723700000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`contracts\`
        ADD COLUMN \`type\` enum('CONTRACT','PURCHASE') NOT NULL DEFAULT 'CONTRACT'
          COMMENT '合同类型：合同(CONTRACT)/采购(PURCHASE)' AFTER \`name\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`contracts\`
        DROP COLUMN \`type\`
    `);
  }
}
