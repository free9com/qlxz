import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 合并 qlxz2「甲方/乙方公司区分」需求（方案 A）。
 * - contractors 表增加 side 枚举列：PARTY_A（甲方）/ PARTY_B（乙方/外协）。
 * - 存量数据默认 PARTY_B（现有 contractors 均为外协单位）。
 */
export class AddContractorSide1723700000006 implements MigrationInterface {
  name = 'AddContractorSide1723700000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`contractors\`
        ADD COLUMN \`side\` enum('PARTY_A','PARTY_B') NOT NULL DEFAULT 'PARTY_B'
          COMMENT '公司性质：甲方(PARTY_A)/乙方外协(PARTY_B)' AFTER \`contact\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`contractors\`
        DROP COLUMN \`side\`
    `);
  }
}
