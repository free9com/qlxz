import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * T04 聊天服务：新增群已读状态表（未读数/红点）。
 * 记录每个群成员的最后已读消息 id，未读数 = 群内 id > last_read_message_id 的消息数。
 */
export class AddGroupReadState1723700000001 implements MigrationInterface {
  name = 'AddGroupReadState1723700000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`group_read_states\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`group_id\` int NOT NULL,
        \`user_id\` int NOT NULL,
        \`last_read_message_id\` int NOT NULL DEFAULT 0,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_group_read_states_group_user\` (\`group_id\`, \`user_id\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_group_read_states_group\` FOREIGN KEY (\`group_id\`) REFERENCES \`chat_groups\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_group_read_states_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE \`group_read_states\``);
  }
}
