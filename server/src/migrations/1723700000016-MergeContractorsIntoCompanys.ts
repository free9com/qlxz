import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 合并单位表：`contractors` → `companys`。
 *
 * 背景：0007 里已按「不新建 companys 表」的结论让 projects 复用 contractors，
 * 但 0008 又建了 companys，导致两张语义重复的单位表并存。本迁移统一收敛到 companys。
 *
 * 动作：
 * 1. companys 补上 contractors 特有列：`contract_no`、`side`（甲方/乙方）。
 * 2. contractors 数据并入 companys，用临时列 `legacy_contractor_id` 记录旧 id 以便重映射外键。
 *    - 同名单位不重复插入，直接把旧 id 映射到已存在的 companys 行。
 *    - contractors.contact（联系人及联系方式）落到 companys.contact_person。
 * 3. 外键重定向：
 *    - tasks.contractor_id → tasks.company_id（引用 companys）
 *    - projects.contracted_company_id / client_company_id（引用 contractors → companys）
 * 4. 定时模板 payload 里的 `contractorId` 键改名 `companyId`（存量模板一并迁移）。
 * 5. 删除 contractors 表，刷新表/列注释。
 *
 * 说明：
 * 1. dev 环境由 `synchronize: true` 建表，外键约束名是 TypeORM 生成的哈希名，
 *    与迁移里显式命名不同；因此一律查 information_schema 取真实约束名，不绑定具体命名。
 * 2. 同理，若 dev 库已被 synchronize 先行改过（例如已补列 / 已删 contractors），
 *    本迁移按"存在才做"逐段跳过，保证 `npm run migration:run` 不会因重复执行而失败。
 *    **数据不会因此丢失**——前提是先跑迁移再启动服务；反序（先启动服务）时
 *    synchronize 会直接 DROP 掉 contractors，数据无挽回。
 */

/** 表是否存在。 */
async function tableExists(queryRunner: QueryRunner, table: string): Promise<boolean> {
  const rows = await queryRunner.query(
    `SELECT 1 AS \`ok\` FROM information_schema.TABLES
      WHERE \`TABLE_SCHEMA\` = DATABASE() AND \`TABLE_NAME\` = ? LIMIT 1`,
    [table],
  );
  return rows.length > 0;
}

/** 列是否存在。 */
async function columnExists(
  queryRunner: QueryRunner,
  table: string,
  column: string,
): Promise<boolean> {
  const rows = await queryRunner.query(
    `SELECT 1 AS \`ok\` FROM information_schema.COLUMNS
      WHERE \`TABLE_SCHEMA\` = DATABASE()
        AND \`TABLE_NAME\` = ?
        AND \`COLUMN_NAME\` = ?
      LIMIT 1`,
    [table, column],
  );
  return rows.length > 0;
}

/** 查询某表某列上的外键约束名。 */
async function findForeignKeys(
  queryRunner: QueryRunner,
  table: string,
  column: string,
): Promise<string[]> {
  const rows: Array<{ name: string }> = await queryRunner.query(
    `SELECT DISTINCT kcu.\`CONSTRAINT_NAME\` AS \`name\`
       FROM information_schema.KEY_COLUMN_USAGE kcu
       JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
         ON rc.\`CONSTRAINT_SCHEMA\` = kcu.\`CONSTRAINT_SCHEMA\`
        AND rc.\`CONSTRAINT_NAME\` = kcu.\`CONSTRAINT_NAME\`
      WHERE kcu.\`TABLE_SCHEMA\` = DATABASE()
        AND kcu.\`TABLE_NAME\` = ?
        AND kcu.\`COLUMN_NAME\` = ?`,
    [table, column],
  );
  return rows.map((r) => String(r.name));
}

/** 删除某表某列上的全部外键约束。 */
async function dropForeignKeys(
  queryRunner: QueryRunner,
  table: string,
  column: string,
): Promise<void> {
  for (const name of await findForeignKeys(queryRunner, table, column)) {
    await queryRunner.query(`ALTER TABLE \`${table}\` DROP FOREIGN KEY \`${name}\``);
  }
}

/** 索引存在才删除。 */
async function dropIndexIfExists(
  queryRunner: QueryRunner,
  table: string,
  indexName: string,
): Promise<void> {
  const rows = await queryRunner.query(
    `SELECT 1 AS \`ok\` FROM information_schema.STATISTICS
      WHERE \`TABLE_SCHEMA\` = DATABASE()
        AND \`TABLE_NAME\` = ?
        AND \`INDEX_NAME\` = ?
      LIMIT 1`,
    [table, indexName],
  );
  if (rows.length > 0) {
    await queryRunner.query(`ALTER TABLE \`${table}\` DROP INDEX \`${indexName}\``);
  }
}

export class MergeContractorsIntoCompanys1723700000016 implements MigrationInterface {
  name = 'MergeContractorsIntoCompanys1723700000016';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasContractors = await tableExists(queryRunner, 'contractors');

    // 1) companys 补齐 contractors 特有列 + 临时映射列（synchronize 已补过则跳过）
    if (!(await columnExists(queryRunner, 'companys', 'contract_no'))) {
      await queryRunner.query(`
        ALTER TABLE \`companys\`
          ADD COLUMN \`contract_no\` varchar(128) NOT NULL DEFAULT ''
            COMMENT '合同编号（用于单据外协单位名称及合同编号栏位）' AFTER \`contact_phone\`
      `);
    }
    if (!(await columnExists(queryRunner, 'companys', 'side'))) {
      await queryRunner.query(`
        ALTER TABLE \`companys\`
          ADD COLUMN \`side\` enum('PARTY_A','PARTY_B') NOT NULL DEFAULT 'PARTY_B'
            COMMENT '单位性质（PARTY_A 甲方业主 / PARTY_B 乙方外协）' AFTER \`contract_no\`
      `);
    }
    if (!(await columnExists(queryRunner, 'companys', 'legacy_contractor_id'))) {
      await queryRunner.query(`
        ALTER TABLE \`companys\`
          ADD COLUMN \`legacy_contractor_id\` int NULL
            COMMENT '迁移用临时列：来源 contractors.id' AFTER \`side\`
      `);
    }
    await queryRunner.query(
      'ALTER TABLE `companys` ADD INDEX `IDX_companys_legacy_contractor` (`legacy_contractor_id`)',
    ).catch(() => undefined); // 索引已存在（重跑场景）时忽略

    // 2) 数据并入（contractors 已被 synchronize 删除时无数据可迁，直接跳过）
    if (hasContractors) {
      // 2a) 同名单位：把旧 contractor id 映射到已存在的 companys 行（不重复插入）
      await queryRunner.query(`
        UPDATE \`companys\` k
          SET k.\`legacy_contractor_id\` = (
            SELECT c.\`id\` FROM \`contractors\` c
             WHERE c.\`name\` = k.\`name\` ORDER BY c.\`id\` LIMIT 1
          )
        WHERE k.\`legacy_contractor_id\` IS NULL
          AND EXISTS (SELECT 1 FROM \`contractors\` c2 WHERE c2.\`name\` = k.\`name\`)
      `);

      // 2b) 其余 contractors 行整行迁入 companys
      await queryRunner.query(`
        INSERT INTO \`companys\`
          (\`name\`, \`address\`, \`contact_person\`, \`contact_phone\`,
           \`contract_no\`, \`side\`, \`created_at\`, \`updated_at\`, \`legacy_contractor_id\`)
        SELECT c.\`name\`, NULL, c.\`contact\`, NULL,
               c.\`contract_no\`, c.\`side\`, c.\`created_at\`, c.\`updated_at\`, c.\`id\`
          FROM \`contractors\` c
         WHERE NOT EXISTS (
           SELECT 1 FROM (SELECT \`legacy_contractor_id\` FROM \`companys\`) k
            WHERE k.\`legacy_contractor_id\` = c.\`id\`
         )
      `);
    }

    // 3) tasks.contractor_id → tasks.company_id（重定向到 companys）
    if (await columnExists(queryRunner, 'tasks', 'contractor_id')) {
      await dropForeignKeys(queryRunner, 'tasks', 'contractor_id');
      await queryRunner.query(`
        ALTER TABLE \`tasks\`
          CHANGE \`contractor_id\` \`company_id\` int NULL
          COMMENT '外协单位 ID（关联 companys.id，从上游单据或模板继承）'
      `);
    }
    // 旧 id → 新 id；匹配不到（孤立引用）置 NULL，避免后续加外键失败。
    // 注意：与上面的列改名分开判断——dev 环境 synchronize 可能已先把列改成 company_id，
    // 此时列里存的仍是"旧 contractors id"，同样要按 legacy 映射换算。
    // hasContractors 为假说明没有写入任何 legacy 映射，此时列里已是新 id，绝不能动。
    if (hasContractors && (await columnExists(queryRunner, 'tasks', 'company_id'))) {
      await queryRunner.query(`
        UPDATE \`tasks\` t
          LEFT JOIN \`companys\` k ON k.\`legacy_contractor_id\` = t.\`company_id\`
           SET t.\`company_id\` = k.\`id\`
         WHERE k.\`id\` IS NOT NULL OR t.\`company_id\` IS NOT NULL
      `);
    }
    if (!(await findForeignKeys(queryRunner, 'tasks', 'company_id')).length) {
      await queryRunner.query(`
        ALTER TABLE \`tasks\`
          ADD CONSTRAINT \`FK_tasks_company\` FOREIGN KEY (\`company_id\`)
            REFERENCES \`companys\`(\`id\`) ON DELETE RESTRICT
      `);
    }

    // 4) projects 甲/乙方公司外键重定向到 companys
    for (const column of ['contracted_company_id', 'client_company_id'] as const) {
      await dropForeignKeys(queryRunner, 'projects', column);
      if (!hasContractors) continue;
      await queryRunner.query(`
        UPDATE \`projects\` p
          LEFT JOIN \`companys\` k ON k.\`legacy_contractor_id\` = p.\`${column}\`
           SET p.\`${column}\` = k.\`id\`
         WHERE k.\`id\` IS NOT NULL OR p.\`${column}\` IS NOT NULL
      `);
    }
    await queryRunner.query(`
      ALTER TABLE \`projects\`
        ADD CONSTRAINT \`FK_projects_contracted_company\` FOREIGN KEY (\`contracted_company_id\`)
          REFERENCES \`companys\`(\`id\`) ON DELETE SET NULL,
        ADD CONSTRAINT \`FK_projects_client_company\` FOREIGN KEY (\`client_company_id\`)
          REFERENCES \`companys\`(\`id\`) ON DELETE SET NULL
    `);

    // 5) 定时模板 payload：contractorId → companyId
    // 用 `payload`->'$.x' 而非 JSON_EXTRACT(`payload`, '$.x')：后者在 UPDATE ... WHERE 里
    // 于 MySQL 8.4 会报 ER_PARSE_ERROR（1064），拆成两条语句 + `->` 语法糖可避开。
    if (await tableExists(queryRunner, 'scheduled_task_templates')) {
      await queryRunner.query(`
        UPDATE \`scheduled_task_templates\`
           SET \`payload\` = JSON_SET(\`payload\`, '$.companyId', \`payload\`->'$.contractorId')
         WHERE \`payload\`->'$.contractorId' IS NOT NULL
      `);
      await queryRunner.query(`
        UPDATE \`scheduled_task_templates\`
           SET \`payload\` = JSON_REMOVE(\`payload\`, '$.contractorId')
         WHERE \`payload\`->'$.contractorId' IS NOT NULL
      `);
    }

    // 6) 清理临时列与 contractors 表
    await dropIndexIfExists(queryRunner, 'companys', 'IDX_companys_legacy_contractor');
    if (await columnExists(queryRunner, 'companys', 'legacy_contractor_id')) {
      await queryRunner.query('ALTER TABLE `companys` DROP COLUMN `legacy_contractor_id`');
    }
    if (hasContractors) {
      await queryRunner.query('DROP TABLE `contractors`');
    }

    // 7) 刷新注释
    await queryRunner.query(
      `ALTER TABLE \`companys\` COMMENT = '单位表：甲方（业主）与乙方（外协）合作单位'`,
    );
    await queryRunner.query(`
      ALTER TABLE \`projects\`
        MODIFY COLUMN \`contracted_company_id\` int NULL
          COMMENT '乙方（外协）单位 ID，关联 companys.id',
        MODIFY COLUMN \`client_company_id\` int NULL
          COMMENT '甲方（业主）单位 ID，关联 companys.id'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 逆向：重建 contractors，把 companys 全量回灌（用临时列记录 companys.id 以便重映射）。
    await queryRunner.query(`
      CREATE TABLE \`contractors\` (
        \`id\` int NOT NULL AUTO_INCREMENT COMMENT '单位唯一标识',
        \`name\` varchar(128) NOT NULL COMMENT '单位名称',
        \`contract_no\` varchar(128) NOT NULL DEFAULT '' COMMENT '合同编号',
        \`contact\` varchar(255) NOT NULL DEFAULT '' COMMENT '联系人及联系方式',
        \`side\` enum('PARTY_A','PARTY_B') NOT NULL DEFAULT 'PARTY_B' COMMENT '单位性质',
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '创建时间',
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
          ON UPDATE CURRENT_TIMESTAMP(6) COMMENT '最后更新时间',
        \`legacy_company_id\` int NULL COMMENT '迁移用临时列：来源 companys.id',
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_contractors_legacy_company\` (\`legacy_company_id\`)
      ) ENGINE=InnoDB COMMENT='单位表：甲方（业主）与乙方（外协）合作单位'
    `);
    await queryRunner.query(`
      INSERT INTO \`contractors\`
        (\`name\`, \`contract_no\`, \`contact\`, \`side\`, \`created_at\`, \`updated_at\`, \`legacy_company_id\`)
      SELECT \`name\`, \`contract_no\`, IFNULL(\`contact_person\`, ''), \`side\`,
             \`created_at\`, \`updated_at\`, \`id\`
        FROM \`companys\`
    `);

    await dropForeignKeys(queryRunner, 'tasks', 'company_id');
    await queryRunner.query(`
      ALTER TABLE \`tasks\`
        CHANGE \`company_id\` \`contractor_id\` int NULL
        COMMENT '外协单位 ID（关联 contractors.id，从上游单据或模板继承）'
    `);
    await queryRunner.query(`
      UPDATE \`tasks\` t
        LEFT JOIN \`contractors\` c ON c.\`legacy_company_id\` = t.\`contractor_id\`
         SET t.\`contractor_id\` = c.\`id\`
    `);
    await queryRunner.query(`
      ALTER TABLE \`tasks\`
        ADD CONSTRAINT \`FK_tasks_contractor\` FOREIGN KEY (\`contractor_id\`)
          REFERENCES \`contractors\`(\`id\`) ON DELETE RESTRICT
    `);

    for (const column of ['contracted_company_id', 'client_company_id'] as const) {
      await dropForeignKeys(queryRunner, 'projects', column);
      await queryRunner.query(`
        UPDATE \`projects\` p
          LEFT JOIN \`contractors\` c ON c.\`legacy_company_id\` = p.\`${column}\`
           SET p.\`${column}\` = c.\`id\`
      `);
    }
    await queryRunner.query(`
      ALTER TABLE \`projects\`
        ADD CONSTRAINT \`FK_projects_contracted_company\` FOREIGN KEY (\`contracted_company_id\`)
          REFERENCES \`contractors\`(\`id\`) ON DELETE SET NULL,
        ADD CONSTRAINT \`FK_projects_client_company\` FOREIGN KEY (\`client_company_id\`)
          REFERENCES \`contractors\`(\`id\`) ON DELETE SET NULL
    `);

    // 同 up()：用 `->` 语法糖，避开 MySQL 8.4 下 JSON_EXTRACT 在 UPDATE ... WHERE 的解析错误
    await queryRunner.query(`
      UPDATE \`scheduled_task_templates\`
         SET \`payload\` = JSON_SET(\`payload\`, '$.contractorId', \`payload\`->'$.companyId')
       WHERE \`payload\`->'$.companyId' IS NOT NULL
    `);
    await queryRunner.query(`
      UPDATE \`scheduled_task_templates\`
         SET \`payload\` = JSON_REMOVE(\`payload\`, '$.companyId')
       WHERE \`payload\`->'$.companyId' IS NOT NULL
    `);

    await dropIndexIfExists(queryRunner, 'contractors', 'IDX_contractors_legacy_company');
    await queryRunner.query('ALTER TABLE `contractors` DROP COLUMN `legacy_company_id`');

    await queryRunner.query(`
      ALTER TABLE \`companys\`
        DROP COLUMN \`side\`,
        DROP COLUMN \`contract_no\`
    `);
    await queryRunner.query(
      `ALTER TABLE \`companys\` COMMENT = '公司表：合作公司主体信息'`,
    );
  }
}
