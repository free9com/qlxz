import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 新增 contract_attachments 合同附件表。
 * 与工单证据附件表 attachments 独立：合同附件是普通文档（PDF/Word/图片），
 * 不带时间戳水印、不挂单据段落，删除合同时级联删除。
 */
export class AddContractAttachmentsTable1723700000012 implements MigrationInterface {
  name = 'AddContractAttachmentsTable1723700000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`contract_attachments\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '附件唯一标识',
        \`contract_id\` int NOT NULL COMMENT '所属合同 ID（关联 contracts.id）',
        \`file_name\` varchar(255) NOT NULL COMMENT '原始文件名',
        \`file_size\` int unsigned NOT NULL COMMENT '文件大小（字节）',
        \`mime_type\` varchar(128) NOT NULL DEFAULT '' COMMENT '文件 MIME 类型',
        \`key\` varchar(255) NOT NULL COMMENT '附件对象存储 key',
        \`uploader_id\` int NOT NULL COMMENT '上传人 ID（关联 users.id）',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '上传时间',
        PRIMARY KEY (\`id\`),
        KEY \`IDX_contract_attachments_contract_id\` (\`contract_id\`),
        CONSTRAINT \`FK_contract_attachments_contract_id\`
          FOREIGN KEY (\`contract_id\`) REFERENCES \`contracts\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB COMMENT='合同附件表：合同扫描件与相关文档'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `contract_attachments`');
  }
}
