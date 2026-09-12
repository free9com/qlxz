import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T07 补全：定时器生成的工单没有自然人 creator。
 * 之前代码传 creatorId=0，DB 外键约束 users.id 报错。
 * 修复：seed 一个 username='system' 的占位用户，定时器用其 id 作为 creatorId / 消息 senderId。
 * 该用户不可登录（password_hash 留空）。
 */
export class AddSystemUserForScheduledTasks1723700000015 implements MigrationInterface {
  name = 'AddSystemUserForScheduledTasks1723700000015';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // openid 用专用值 'system'（微信 openid 为 28 位随机串，不会冲突）；
    // 不能沿用 ''，否则与 0004 里 admin 用户 openid='' 的唯一索引冲突导致 INSERT IGNORE 静默失败。
    await queryRunner.query(
      `INSERT IGNORE INTO \`users\`
        (\`openid\`, \`username\`, \`password_hash\`, \`name\`, \`phone\`, \`status\`)
        VALUES ('system', 'system', NULL, '系统（定时任务）', '', 'ACTIVE')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM \`users\` WHERE \`username\` = 'system'`);
  }
}