import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 备用表：任务材料 / 技术交底 / 安全交底。
 * 三张表均可选挂到任务（task_id）。
 *
 * 注意：task_id 的外键指向的 tasks 由上游 LLM 侧建表，当前库可能尚未存在。
 * 故外键改为「表存在时才添加」，避免迁移因 1215/1146 中断；
 * 表结构（列、类型、注释）与给定 DDL 一致。
 */
const FK_REFS: Array<{ table: string; column: string; refTable: string }> = [
  { table: 'task_materials', column: 'task_id', refTable: 'tasks' },
  { table: 'task_tech_disclosure', column: 'task_id', refTable: 'tasks' },
  { table: 'task_safe_disclosure', column: 'task_id', refTable: 'tasks' },
];

const TABLES = ['task_materials', 'task_tech_disclosure', 'task_safe_disclosure'];

export class AddTaskAuxTables1723700000010 implements MigrationInterface {
  name = 'AddTaskAuxTables1723700000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`task_materials\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '任务材料ID',
        \`task_id\` int NULL COMMENT '任务ID',
        \`material_name\` varchar(255) NULL COMMENT '材料名称',
        \`quantity\` decimal(10,2) NULL COMMENT '数量',
        \`unit\` varchar(50) NULL COMMENT '单位',
        \`type\` enum('equipment','consumable','temporary') NULL COMMENT '材料类型（equipment 设备 / consumable 消耗品 / temporary 临时）',
        \`owner\` enum('party_a','party_b') NULL COMMENT '材料所有方（party_a 甲方 / party_b 乙方）',
        \`description\` text NULL COMMENT '描述',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
        PRIMARY KEY (\`id\`),
        KEY \`IDX_task_materials_task_id\` (\`task_id\`)
      ) ENGINE=InnoDB COMMENT='任务材料表'
    `);

    await queryRunner.query(`
      CREATE TABLE \`task_tech_disclosure\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '技术交底ID',
        \`task_id\` int NULL COMMENT '任务ID',
        \`content\` text NULL COMMENT '内容',
        \`disclosed_by\` int NULL COMMENT '交底人ID',
        \`disclosed\` int NULL COMMENT '被交底人ID',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
        PRIMARY KEY (\`id\`),
        KEY \`IDX_task_tech_disclosure_task_id\` (\`task_id\`)
      ) ENGINE=InnoDB COMMENT='技术交底表'
    `);

    await queryRunner.query(`
      CREATE TABLE \`task_safe_disclosure\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '安全交底ID',
        \`task_id\` int NULL COMMENT '任务ID',
        \`content\` text NULL COMMENT '内容',
        \`disclosed_by\` int NULL COMMENT '交底人ID',
        \`disclosed\` int NULL COMMENT '被交底人ID',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
        PRIMARY KEY (\`id\`),
        KEY \`IDX_task_safe_disclosure_task_id\` (\`task_id\`)
      ) ENGINE=InnoDB COMMENT='安全交底表'
    `);

    for (const { table, column, refTable } of FK_REFS) {
      if (!(await this.tableExists(queryRunner, refTable))) continue;
      await queryRunner.query(`
        ALTER TABLE \`${table}\`
          ADD CONSTRAINT \`FK_${table}_${column}\`
          FOREIGN KEY (\`${column}\`) REFERENCES \`${refTable}\` (\`id\`)
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [...TABLES].reverse()) {
      await queryRunner.query(`DROP TABLE IF EXISTS \`${table}\``);
    }
  }

  private async tableExists(queryRunner: QueryRunner, table: string): Promise<boolean> {
    const rows: Array<{ total: number }> = await queryRunner.query(
      `SELECT COUNT(*) AS total FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
      [table],
    );
    return Number(rows[0]?.total ?? 0) > 0;
  }
}
