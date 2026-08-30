import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 术语统一：工单表 `work_orders` → `tasks`，内容段落表 `order_segments` → `task_segments`。
 * 引用侧外键列同步改名：`order_id` → `task_id`、`messages.ref_order_id` → `ref_task_id`。
 *
 * 说明：
 * 1. 不改写 000~009 的历史迁移（已执行过的迁移必须保持幂等）。本迁移对新建库同样适用：
 *    InitSchema 先建旧名 → 002/003/009 正常执行 → 本迁移统一改名为新名。
 * 2. dev 环境若由 `synchronize: true` 建表，约束名是 TypeORM 生成的哈希名，
 *    与 InitSchema 里的显式命名不同；因此这里一律查 information_schema 取真实约束名，
 *    不绑定具体命名，保证两种建库方式都能跑通。
 */

/** 查询某表某列上的外键约束名（可能不止一个）。 */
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

/** 索引存在才改名（元数据操作，INSTANT，代价极低）。 */
async function renameIndexIfExists(
  queryRunner: QueryRunner,
  table: string,
  oldName: string,
  newName: string,
): Promise<void> {
  const rows = await queryRunner.query(
    `SELECT 1 AS \`ok\` FROM information_schema.STATISTICS
      WHERE \`TABLE_SCHEMA\` = DATABASE()
        AND \`TABLE_NAME\` = ?
        AND \`INDEX_NAME\` = ?
      LIMIT 1`,
    [table, oldName],
  );
  if (rows.length > 0) {
    await queryRunner.query(
      `ALTER TABLE \`${table}\` RENAME INDEX \`${oldName}\` TO \`${newName}\``,
    );
  }
}

/** tasks 表自身的外键：列名 → 引用目标（ON DELETE 策略与 InitSchema 保持一致）。 */
const TASK_FOREIGN_KEYS: Array<{
  column: string;
  refTable: string;
  constraint: string;
  onDelete: 'RESTRICT' | 'CASCADE' | 'SET NULL';
}> = [
  { column: 'project_id', refTable: 'projects', constraint: 'FK_tasks_project', onDelete: 'RESTRICT' },
  { column: 'group_id', refTable: 'chat_groups', constraint: 'FK_tasks_group', onDelete: 'RESTRICT' },
  { column: 'parent_id', refTable: 'tasks', constraint: 'FK_tasks_parent', onDelete: 'RESTRICT' },
  { column: 'creator_id', refTable: 'users', constraint: 'FK_tasks_creator', onDelete: 'RESTRICT' },
  {
    column: 'contractor_id',
    refTable: 'contractors',
    constraint: 'FK_tasks_contractor',
    onDelete: 'RESTRICT',
  },
];

export class RenameWorkOrdersToTasks1723700000010 implements MigrationInterface {
  name = 'RenameWorkOrdersToTasks1723700000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1) 重命名表。MySQL 会自动把指向这几张表的外键定义改写为新表名。
    await queryRunner.query('RENAME TABLE `work_orders` TO `tasks`');
    await queryRunner.query('RENAME TABLE `order_segments` TO `task_segments`');
    await queryRunner.query(
      'RENAME TABLE `scheduled_order_templates` TO `scheduled_task_templates`',
    );

    // 2) messages.ref_order_id → ref_task_id（无外键、无索引，直接改名）
    await queryRunner.query(`
      ALTER TABLE \`messages\`
        CHANGE \`ref_order_id\` \`ref_task_id\` int NULL
        COMMENT '关联工单 ID（工单卡片消息，关联 tasks.id）'
    `);

    // 3) 引用侧外键列 order_id → task_id：先删外键，改名后重建（含索引改名）
    const refs: Array<{
      table: string;
      constraint: string;
      oldIndex: string;
      newIndex: string;
      indexColumns: string;
      comment: string;
    }> = [
      {
        table: 'task_segments',
        constraint: 'FK_task_segments_task',
        oldIndex: 'IDX_order_segments_order_author',
        newIndex: 'IDX_task_segments_task_author',
        indexColumns: '`task_id`, `author_id`',
        comment: '所属工单 ID（关联 tasks.id）',
      },
      {
        table: 'approval_steps',
        constraint: 'FK_approval_steps_task',
        oldIndex: 'IDX_approval_steps_order_seq',
        newIndex: 'IDX_approval_steps_task_seq',
        indexColumns: '`task_id`, `seq`',
        comment: '所属工单 ID（关联 tasks.id）',
      },
      {
        table: 'signatures',
        constraint: 'FK_signatures_task',
        oldIndex: 'IDX_signatures_order_user',
        newIndex: 'IDX_signatures_task_user',
        indexColumns: '`task_id`, `user_id`',
        comment: '所属工单 ID（关联 tasks.id）',
      },
      {
        table: 'attachments',
        constraint: 'FK_attachments_task',
        oldIndex: 'IDX_attachments_order',
        newIndex: 'IDX_attachments_task',
        indexColumns: '`task_id`',
        comment: '所属工单 ID（关联 tasks.id）',
      },
    ];

    for (const ref of refs) {
      await dropForeignKeys(queryRunner, ref.table, 'order_id');
      await queryRunner.query(`
        ALTER TABLE \`${ref.table}\`
          CHANGE \`order_id\` \`task_id\` int NOT NULL COMMENT '${ref.comment}'
      `);
      await renameIndexIfExists(queryRunner, ref.table, ref.oldIndex, ref.newIndex);
      await queryRunner.query(`
        ALTER TABLE \`${ref.table}\`
          ADD CONSTRAINT \`${ref.constraint}\` FOREIGN KEY (\`task_id\`)
            REFERENCES \`tasks\`(\`id\`) ON DELETE CASCADE
      `);
    }

    // 4) 补齐缺失的索引（若原库索引名与预期不同，RENAME INDEX 未命中时在此兜底）
    for (const ref of refs) {
      const rows = await queryRunner.query(
        `SELECT 1 AS \`ok\` FROM information_schema.STATISTICS
          WHERE \`TABLE_SCHEMA\` = DATABASE()
            AND \`TABLE_NAME\` = ?
            AND \`INDEX_NAME\` = ?
          LIMIT 1`,
        [ref.table, ref.newIndex],
      );
      if (rows.length === 0) {
        await queryRunner.query(
          `ALTER TABLE \`${ref.table}\` ADD INDEX \`${ref.newIndex}\` (${ref.indexColumns})`,
        );
      }
    }

    // 5) tasks 表自身的索引与外键改名
    await renameIndexIfExists(
      queryRunner,
      'tasks',
      'IDX_work_orders_project_status',
      'IDX_tasks_project_status',
    );
    const statusIdx = await queryRunner.query(
      `SELECT 1 AS \`ok\` FROM information_schema.STATISTICS
        WHERE \`TABLE_SCHEMA\` = DATABASE()
          AND \`TABLE_NAME\` = 'tasks'
          AND \`INDEX_NAME\` = 'IDX_tasks_project_status'
        LIMIT 1`,
    );
    if (statusIdx.length === 0) {
      await queryRunner.query(
        'ALTER TABLE `tasks` ADD INDEX `IDX_tasks_project_status` (`project_id`, `status`)',
      );
    }

    for (const fk of TASK_FOREIGN_KEYS) {
      await dropForeignKeys(queryRunner, 'tasks', fk.column);
      await queryRunner.query(`
        ALTER TABLE \`tasks\`
          ADD CONSTRAINT \`${fk.constraint}\` FOREIGN KEY (\`${fk.column}\`)
            REFERENCES \`${fk.refTable}\`(\`id\`) ON DELETE ${fk.onDelete}
      `);
    }

    // 6) 刷新表注释与列注释里的旧表名
    await queryRunner.query(`
      ALTER TABLE \`tasks\` COMMENT = '工单表（tasks）：四类单据（任务审批单/任务单/工程量确认单/完工验收单）'
    `);
    await queryRunner.query(`
      ALTER TABLE \`task_segments\` COMMENT = '工单内容段落表：工程量确认单按作者分段锁定的填写内容'
    `);
    await queryRunner.query(`
      ALTER TABLE \`attachments\`
        MODIFY COLUMN \`segment_id\` int NULL
        COMMENT '所属内容段落 ID（关联 task_segments.id，为空表示挂在整个工单上）'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 逆向：先回滚列与外键，再回滚表名。
    const refs: Array<{
      table: string;
      constraint: string;
      newIndex: string;
      oldIndex: string;
      indexColumns: string;
    }> = [
      {
        table: 'task_segments',
        constraint: 'FK_task_segments_task',
        newIndex: 'IDX_task_segments_task_author',
        oldIndex: 'IDX_order_segments_order_author',
        indexColumns: '`task_id`, `author_id`',
      },
      {
        table: 'approval_steps',
        constraint: 'FK_approval_steps_task',
        newIndex: 'IDX_approval_steps_task_seq',
        oldIndex: 'IDX_approval_steps_order_seq',
        indexColumns: '`task_id`, `seq`',
      },
      {
        table: 'signatures',
        constraint: 'FK_signatures_task',
        newIndex: 'IDX_signatures_task_user',
        oldIndex: 'IDX_signatures_order_user',
        indexColumns: '`task_id`, `user_id`',
      },
      {
        table: 'attachments',
        constraint: 'FK_attachments_task',
        newIndex: 'IDX_attachments_task',
        oldIndex: 'IDX_attachments_order',
        indexColumns: '`task_id`',
      },
    ];

    for (const fk of TASK_FOREIGN_KEYS) {
      await dropForeignKeys(queryRunner, 'tasks', fk.column);
      await queryRunner.query(`
        ALTER TABLE \`tasks\`
          ADD CONSTRAINT \`FK_work_orders_${fk.column.replace(/_id$/, '')}\`
            FOREIGN KEY (\`${fk.column}\`) REFERENCES \`${fk.refTable}\`(\`id\`)
            ON DELETE ${fk.onDelete}
      `);
    }

    for (const ref of refs) {
      await dropForeignKeys(queryRunner, ref.table, 'task_id');
      await queryRunner.query(`
        ALTER TABLE \`${ref.table}\`
          CHANGE \`task_id\` \`order_id\` int NOT NULL COMMENT '所属工单 ID（关联 work_orders.id）'
      `);
      await renameIndexIfExists(queryRunner, ref.table, ref.newIndex, ref.oldIndex);
      await queryRunner.query(`
        ALTER TABLE \`${ref.table}\`
          ADD CONSTRAINT \`${ref.constraint.replace(/_task$/, '_order')}\` FOREIGN KEY (\`order_id\`)
            REFERENCES \`tasks\`(\`id\`) ON DELETE CASCADE
      `);
    }

    await queryRunner.query(`
      ALTER TABLE \`messages\`
        CHANGE \`ref_task_id\` \`ref_order_id\` int NULL
        COMMENT '关联工单 ID（工单卡片消息，关联 work_orders.id）'
    `);

    await renameIndexIfExists(
      queryRunner,
      'tasks',
      'IDX_tasks_project_status',
      'IDX_work_orders_project_status',
    );

    await queryRunner.query(
      'RENAME TABLE `scheduled_task_templates` TO `scheduled_order_templates`',
    );
    await queryRunner.query('RENAME TABLE `task_segments` TO `order_segments`');
    await queryRunner.query('RENAME TABLE `tasks` TO `work_orders`');
  }
}
