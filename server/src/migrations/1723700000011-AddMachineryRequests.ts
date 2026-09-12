import { MigrationInterface, QueryRunner } from 'typeorm';

/** 新增施工车辆/机械使用申请台账表。 */
export class AddMachineryRequests1723700000011 implements MigrationInterface {
  name = 'AddMachineryRequests1723700000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`machinery_requests\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '申请唯一标识',
        \`project_id\` int NOT NULL COMMENT '所属项目 ID（关联 projects.id）',
        \`item_name\` varchar(255) NOT NULL COMMENT '申请项目（具体施工事项）',
        \`planned_date\` date NOT NULL COMMENT '计划使用时间',
        \`planned_duration\` varchar(32) NOT NULL DEFAULT '' COMMENT '计划使用时长（半天/一天/两天/四天等）',
        \`vehicle_model\` varchar(64) NOT NULL COMMENT '车辆型号（如 25T吊机 / 60挖机）',
        \`vehicle_type\` varchar(32) NOT NULL DEFAULT '' COMMENT '车辆类型（吊机/运输车辆/挖机等）',
        \`purpose\` varchar(255) NOT NULL DEFAULT '' COMMENT '使用用途',
        \`hours\` double NOT NULL COMMENT '时长（按台账口径，小时/台班）',
        \`remark\` varchar(255) NULL COMMENT '备注',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
        INDEX \`IDX_machinery_requests_project_date\` (\`project_id\`, \`planned_date\`),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`FK_machinery_requests_project\` FOREIGN KEY (\`project_id\`) REFERENCES \`projects\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB COMMENT='机械使用申请表：施工车辆/机械租赁项目下的用车申请台账'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `machinery_requests`');
  }
}
