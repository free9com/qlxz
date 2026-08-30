import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 新增 contracts 合同表，并给 projects 表添加 contract_id 外键（多对一）。
 * - 一个合同可关联多个项目（projects.contract_id → contracts.id）
 * - 删除合同时项目的 contract_id 置为 NULL（不级联删除项目）
 */
export class AddContractsTable1723700000011 implements MigrationInterface {
  name = 'AddContractsTable1723700000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`contracts\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '合同唯一标识',
        \`contract_no\` varchar(128) NOT NULL COMMENT '合同编号',
        \`name\` varchar(128) NOT NULL COMMENT '合同名称',
        \`party_a\` varchar(255) NOT NULL DEFAULT '' COMMENT '甲方（业主）',
        \`party_b\` varchar(255) NOT NULL DEFAULT '' COMMENT '乙方（外协）',
        \`amount\` decimal(15,2) NULL COMMENT '合同金额（元）',
        \`sign_date\` date NULL COMMENT '签订日期',
        \`start_date\` date NULL COMMENT '合同开始日期',
        \`end_date\` date NULL COMMENT '合同结束日期',
        \`description\` varchar(1000) NOT NULL DEFAULT '' COMMENT '备注',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`UQ_contracts_contract_no\` (\`contract_no\`)
      ) ENGINE=InnoDB COMMENT='合同表：项目可多对一关联的合同'
    `);

    // projects 表增加 contract_id 外键（多对一，删除合同时置 NULL）。
    await queryRunner.query(`
      ALTER TABLE \`projects\`
        ADD COLUMN \`contract_id\` int NULL COMMENT '关联合同ID，关联 contracts.id（多对一）' AFTER \`contract_amount\`,
        ADD CONSTRAINT \`FK_projects_contract_id\` FOREIGN KEY (\`contract_id\`) REFERENCES \`contracts\`(\`id\`) ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `projects` DROP FOREIGN KEY `FK_projects_contract_id`');
    await queryRunner.query('ALTER TABLE `projects` DROP COLUMN `contract_id`');
    await queryRunner.query('DROP TABLE `contracts`');
  }
}
