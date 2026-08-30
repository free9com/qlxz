import { randomBytes, scryptSync } from 'crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T09：PC 管理后台。
 * - users 表增加 username（登录账号）、password_hash（scrypt 哈希）
 * - seed 12 个系统角色（roles 表预置）
 * - seed 初始项目管理员账号 admin / admin123（首次登录后请立即改密）
 */
export class AddAdminAuthFields1723700000004 implements MigrationInterface {
  name = 'AddAdminAuthFields1723700000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`users\`
        ADD COLUMN \`username\` varchar(64) NULL AFTER \`openid\`,
        ADD COLUMN \`password_hash\` varchar(255) NULL AFTER \`username\`
    `);

    // 预置角色（SPEC §2 角色表）。
    const roles: Array<[string, string]> = [
      ['REPAIR_LEADER', '维修班长'],
      ['DEPT_MANAGER_SUPERVISING', '主管部门经理'],
      ['DEPT_MANAGER_CONTRACT', '合同管理部门经理'],
      ['VP_SUPERVISING', '主管部门副总'],
      ['VP_CONTRACT', '合同管理部门副总'],
      ['DIVISION_LEADER', '分管领导'],
      ['GENERAL_MANAGER', '总经理'],
      ['CONTRACTOR_WORKER', '外协员工'],
      ['CONTRACTOR_LEADER', '外协负责人'],
      ['OWNER_SITE_REP', '业主现场代表'],
      ['SITE_LEADER', '现场负责人'],
      ['PROJECT_ADMIN', '项目管理员'],
    ];

    for (const [code, name] of roles) {
      await queryRunner.query(
        `INSERT IGNORE INTO \`roles\` (\`code\`, \`name\`) VALUES (?, ?)`,
        [code, name],
      );
    }

    // seed 初始管理员（admin / admin123，openid 空，纯后台账号）。
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync('admin123', salt, 64).toString('hex');
    await queryRunner.query(
      `INSERT IGNORE INTO \`users\`
        (\`openid\`, \`username\`, \`password_hash\`, \`name\`, \`phone\`, \`status\`)
        VALUES ('', 'admin', ?, '系统管理员', '', 'ACTIVE')`,
      [`${salt}:${hash}`],
    );
    await queryRunner.query(`
      INSERT IGNORE INTO \`user_roles\` (\`user_id\`, \`role_id\`, \`project_id\`)
      SELECT u.id, r.id, NULL
      FROM \`users\` u
      JOIN \`roles\` r ON r.code = 'PROJECT_ADMIN'
      WHERE u.username = 'admin'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`users\`
        DROP COLUMN \`password_hash\`,
        DROP COLUMN \`username\`
    `);
  }
}
