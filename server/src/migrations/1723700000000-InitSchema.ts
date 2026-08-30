import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 初始 schema：落地 SPEC §7 全部实体表。
 * 可重复执行（迁移由 typeorm_migrations 表保证只跑一次）。
 */
export class InitSchema1723700000000 implements MigrationInterface {
  name = 'InitSchema1723700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`users\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`openid\` varchar(64) NOT NULL,
        \`name\` varchar(64) NOT NULL DEFAULT '',
        \`phone\` varchar(32) NOT NULL DEFAULT '',
        \`status\` enum('PENDING','ACTIVE','DISABLED') NOT NULL DEFAULT 'PENDING',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_users_openid\` (\`openid\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`roles\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`code\` varchar(64) NOT NULL,
        \`name\` varchar(64) NOT NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_roles_code\` (\`code\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`user_roles\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`user_id\` int NOT NULL,
        \`role_id\` int NOT NULL,
        \`project_id\` int NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_user_roles_user_role_project\` (\`user_id\`, \`role_id\`, \`project_id\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_user_roles_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_user_roles_role\` FOREIGN KEY (\`role_id\`) REFERENCES \`roles\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`projects\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(128) NOT NULL,
        \`description\` varchar(255) NOT NULL DEFAULT '',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`contractors\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(128) NOT NULL,
        \`contract_no\` varchar(128) NOT NULL DEFAULT '',
        \`contact\` varchar(255) NOT NULL DEFAULT '',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`chat_groups\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`project_id\` int NOT NULL,
        \`name\` varchar(128) NOT NULL DEFAULT '',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_chat_groups_project\` (\`project_id\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_chat_groups_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`projects\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`group_members\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`group_id\` int NOT NULL,
        \`user_id\` int NOT NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_group_members_group_user\` (\`group_id\`, \`user_id\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_group_members_group\` FOREIGN KEY (\`group_id\`) REFERENCES \`chat_groups\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_group_members_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`messages\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`group_id\` int NOT NULL,
        \`sender_id\` int NOT NULL,
        \`type\` enum('TEXT','IMAGE','VIDEO','FILE','ORDER_CARD') NOT NULL DEFAULT 'TEXT',
        \`content\` text NULL,
        \`ref_order_id\` int NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        INDEX \`IDX_messages_group_created\` (\`group_id\`, \`created_at\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_messages_group\` FOREIGN KEY (\`group_id\`) REFERENCES \`chat_groups\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_messages_sender\` FOREIGN KEY (\`sender_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`work_orders\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`type\` enum('1','2','3','4') NOT NULL,
        \`project_id\` int NOT NULL,
        \`group_id\` int NOT NULL,
        \`parent_id\` int NULL,
        \`status\` enum('DRAFT','IN_PROGRESS','COMPLETED','ARCHIVED') NOT NULL DEFAULT 'DRAFT',
        \`creator_id\` int NOT NULL,
        \`contractor_id\` int NULL,
        \`order_no\` varchar(64) NOT NULL DEFAULT '',
        \`handling_dept\` varchar(128) NOT NULL DEFAULT '',
        \`handler_name\` varchar(64) NOT NULL DEFAULT '',
        \`task_name\` varchar(255) NOT NULL DEFAULT '',
        \`task_category\` varchar(32) NOT NULL DEFAULT '',
        \`planned_start_at\` datetime NULL,
        \`site_location\` varchar(255) NOT NULL DEFAULT '',
        \`contract_no\` varchar(128) NOT NULL DEFAULT '',
        \`settlement_method\` varchar(32) NOT NULL DEFAULT '',
        \`task_content\` text NULL,
        \`amount_estimate\` decimal(14,2) NULL,
        \`acceptance_at\` datetime NULL,
        \`construction_duration\` varchar(64) NOT NULL DEFAULT '',
        \`acceptance_content\` text NULL,
        \`defect_record\` text NULL,
        \`acceptance_opinion\` text NULL,
        \`acceptance_conclusion\` text NULL,
        \`source\` varchar(16) NOT NULL DEFAULT 'MANUAL',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_work_orders_project_status\` (\`project_id\`, \`status\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_work_orders_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`projects\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`FK_work_orders_group\` FOREIGN KEY (\`group_id\`) REFERENCES \`chat_groups\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`FK_work_orders_parent\` FOREIGN KEY (\`parent_id\`) REFERENCES \`work_orders\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`FK_work_orders_creator\` FOREIGN KEY (\`creator_id\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`FK_work_orders_contractor\` FOREIGN KEY (\`contractor_id\`) REFERENCES \`contractors\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`order_segments\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`order_id\` int NOT NULL,
        \`author_id\` int NOT NULL,
        \`content\` text NULL,
        \`seq\` int NOT NULL DEFAULT 0,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_order_segments_order_author\` (\`order_id\`, \`author_id\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_order_segments_order\` FOREIGN KEY (\`order_id\`) REFERENCES \`work_orders\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_order_segments_author\` FOREIGN KEY (\`author_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`approval_steps\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`order_id\` int NOT NULL,
        \`step_role\` varchar(64) NOT NULL,
        \`seq\` int NOT NULL DEFAULT 0,
        \`assignee_id\` int NULL,
        \`action\` enum('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
        \`comment\` text NULL,
        \`acted_at\` datetime NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_approval_steps_order_seq\` (\`order_id\`, \`seq\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_approval_steps_order\` FOREIGN KEY (\`order_id\`) REFERENCES \`work_orders\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_approval_steps_assignee\` FOREIGN KEY (\`assignee_id\`) REFERENCES \`users\`(\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`signatures\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`order_id\` int NOT NULL,
        \`user_id\` int NOT NULL,
        \`role\` varchar(64) NOT NULL,
        \`image_key\` varchar(255) NOT NULL,
        \`signed_at\` datetime NOT NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        INDEX \`IDX_signatures_order_user\` (\`order_id\`, \`user_id\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_signatures_order\` FOREIGN KEY (\`order_id\`) REFERENCES \`work_orders\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_signatures_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`attachments\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`order_id\` int NOT NULL,
        \`segment_id\` int NULL,
        \`kind\` enum('IMAGE','VIDEO','SEAL') NOT NULL,
        \`key\` varchar(255) NOT NULL,
        \`watermarked\` tinyint NOT NULL DEFAULT 0,
        \`uploader_id\` int NOT NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        INDEX \`IDX_attachments_order\` (\`order_id\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_attachments_order\` FOREIGN KEY (\`order_id\`) REFERENCES \`work_orders\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`FK_attachments_segment\` FOREIGN KEY (\`segment_id\`) REFERENCES \`order_segments\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`scheduled_order_templates\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`project_id\` int NOT NULL,
        \`name\` varchar(255) NOT NULL,
        \`cycle\` enum('WEEKLY','MONTHLY','QUARTERLY') NOT NULL,
        \`payload\` json NULL,
        \`enabled\` tinyint NOT NULL DEFAULT 1,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_scheduled_templates_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`projects\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);

    await queryRunner.query(`
      CREATE TABLE \`configs\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`key\` varchar(64) NOT NULL,
        \`value\` varchar(255) NOT NULL,
        \`description\` varchar(255) NOT NULL DEFAULT '',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_configs_key\` (\`key\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE \`attachments\``);
    await queryRunner.query(`DROP TABLE \`signatures\``);
    await queryRunner.query(`DROP TABLE \`approval_steps\``);
    await queryRunner.query(`DROP TABLE \`order_segments\``);
    await queryRunner.query(`DROP TABLE \`work_orders\``);
    await queryRunner.query(`DROP TABLE \`messages\``);
    await queryRunner.query(`DROP TABLE \`group_members\``);
    await queryRunner.query(`DROP TABLE \`chat_groups\``);
    await queryRunner.query(`DROP TABLE \`contractors\``);
    await queryRunner.query(`DROP TABLE \`projects\``);
    await queryRunner.query(`DROP TABLE \`user_roles\``);
    await queryRunner.query(`DROP TABLE \`roles\``);
    await queryRunner.query(`DROP TABLE \`users\``);
  }
}
