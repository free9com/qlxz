import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 完善 projects 表：增加项目管理字段。
 * - start_date / end_date：起止日期
 * - status：项目状态（planning/ongoing/completed/suspended）
 * - manager_id：经办人（引用 users）
 * - contracted_company_id：乙方（外协）公司（引用 companys）
 * - client_company_id：甲方（业主）公司（引用 companys）
 * - contract_amount：项目金额
 *
 * 说明：甲方/乙方公司复用单位表（side 区分甲方/乙方）。历史上该表名为 contractors，
 * 另有一张语义重复的 companys 表；016 迁移已把 contractors 并入 companys 并重定向外键，
 * 详见 1723700000016-MergeContractorsIntoCompanys。新增字段均 nullable，
 * 保证存量项目与现有创建逻辑不受影响。
 */
export class AddProjectManagementFields1723700000007 implements MigrationInterface {
  name = 'AddProjectManagementFields1723700000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`projects\`
        ADD COLUMN \`start_date\` date NULL COMMENT '项目开始日期' AFTER \`description\`,
        ADD COLUMN \`end_date\` date NULL COMMENT '项目结束日期' AFTER \`start_date\`,
        ADD COLUMN \`status\` enum('planning','ongoing','completed','suspended')
          NOT NULL DEFAULT 'planning' COMMENT '项目状态' AFTER \`end_date\`,
        ADD COLUMN \`manager_id\` int NULL COMMENT '经办人ID' AFTER \`status\`,
        ADD COLUMN \`contracted_company_id\` int NULL COMMENT '乙方(外协)公司ID' AFTER \`manager_id\`,
        ADD COLUMN \`client_company_id\` int NULL COMMENT '甲方(业主)公司ID' AFTER \`contracted_company_id\`,
        ADD COLUMN \`contract_amount\` decimal(15,2) NULL COMMENT '项目金额' AFTER \`client_company_id\`
    `);

    await queryRunner.query(`
      ALTER TABLE \`projects\`
        ADD CONSTRAINT \`FK_projects_manager\` FOREIGN KEY (\`manager_id\`)
          REFERENCES \`users\`(\`id\`) ON DELETE SET NULL,
        ADD CONSTRAINT \`FK_projects_contracted_company\` FOREIGN KEY (\`contracted_company_id\`)
          REFERENCES \`contractors\`(\`id\`) ON DELETE SET NULL,
        ADD CONSTRAINT \`FK_projects_client_company\` FOREIGN KEY (\`client_company_id\`)
          REFERENCES \`contractors\`(\`id\`) ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`projects\`
        DROP FOREIGN KEY \`FK_projects_manager\`,
        DROP FOREIGN KEY \`FK_projects_contracted_company\`,
        DROP FOREIGN KEY \`FK_projects_client_company\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`projects\`
        DROP COLUMN \`contract_amount\`,
        DROP COLUMN \`client_company_id\`,
        DROP COLUMN \`contracted_company_id\`,
        DROP COLUMN \`manager_id\`,
        DROP COLUMN \`status\`,
        DROP COLUMN \`end_date\`,
        DROP COLUMN \`start_date\`
    `);
  }
}
