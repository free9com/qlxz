import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 新增 companys 公司表。
 * - id：公司唯一标识（自增主键）
 * - name：公司名称
 * - address：公司地址
 * - contact_person：联系人
 * - contact_phone：联系电话
 * - created_at / updated_at：创建时间 / 最后更新时间
 */
export class AddCompanyTable1723700000008 implements MigrationInterface {
  name = 'AddCompanyTable1723700000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`companys\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '公司唯一标识',
        \`name\` varchar(255) NOT NULL COMMENT '公司名称',
        \`address\` varchar(255) NULL COMMENT '公司地址',
        \`contact_person\` varchar(255) NULL COMMENT '联系人',
        \`contact_phone\` varchar(50) NULL COMMENT '联系电话',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB COMMENT='公司表'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `companys`');
  }
}
