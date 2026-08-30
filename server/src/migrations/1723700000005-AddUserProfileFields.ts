import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 合并 qlxz2 用户资料字段：
 * - 新建 positions（职位）、departments（部门）两张表
 * - users 表增加 nickname / avatar_url / sex / birthday / email / roles
 *   / position_id / department_id
 * 说明：password 字段不合并，继续使用现有 password_hash（scrypt）方案。
 */
export class AddUserProfileFields1723700000005 implements MigrationInterface {
  name = 'AddUserProfileFields1723700000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. 职位表
    await queryRunner.query(`
      CREATE TABLE \`positions\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(255) NULL,
        \`supervisor_id\` int NULL,
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_positions_supervisor\` FOREIGN KEY (\`supervisor_id\`)
          REFERENCES \`positions\` (\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='职位表'
    `);

    // 2. 部门表
    await queryRunner.query(`
      CREATE TABLE \`departments\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`superdep_id\` int NULL,
        \`name\` varchar(255) NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_departments_superdep\` FOREIGN KEY (\`superdep_id\`)
          REFERENCES \`departments\` (\`id\`) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='部门表'
    `);

    // 3. users 表新增资料字段
    await queryRunner.query(`
      ALTER TABLE \`users\`
        ADD COLUMN \`nickname\` varchar(255) NOT NULL DEFAULT '' AFTER \`phone\`,
        ADD COLUMN \`avatar_url\` varchar(512) NULL AFTER \`nickname\`,
        ADD COLUMN \`sex\` enum('male','female','other') NULL AFTER \`avatar_url\`,
        ADD COLUMN \`birthday\` date NULL AFTER \`sex\`,
        ADD COLUMN \`email\` varchar(255) NULL AFTER \`birthday\`,
        ADD COLUMN \`position_id\` int NULL AFTER \`email\`,
        ADD COLUMN \`department_id\` int NULL AFTER \`position_id\`,
        ADD COLUMN \`roles\` json NULL AFTER \`department_id\`,
        ADD UNIQUE KEY \`IDX_users_email\` (\`email\`),
        ADD CONSTRAINT \`FK_users_position\` FOREIGN KEY (\`position_id\`)
          REFERENCES \`positions\` (\`id\`) ON DELETE SET NULL,
        ADD CONSTRAINT \`FK_users_department\` FOREIGN KEY (\`department_id\`)
          REFERENCES \`departments\` (\`id\`) ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`users\`
        DROP FOREIGN KEY \`FK_users_department\`,
        DROP FOREIGN KEY \`FK_users_position\`,
        DROP KEY \`IDX_users_email\`,
        DROP COLUMN \`roles\`,
        DROP COLUMN \`department_id\`,
        DROP COLUMN \`position_id\`,
        DROP COLUMN \`email\`,
        DROP COLUMN \`birthday\`,
        DROP COLUMN \`sex\`,
        DROP COLUMN \`avatar_url\`,
        DROP COLUMN \`nickname\`
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS \`departments\``);
    await queryRunner.query(`DROP TABLE IF EXISTS \`positions\``);
  }
}
