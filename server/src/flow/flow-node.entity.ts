import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 节点类型：0 开始 / 1 中间 / 2 结束 / 3 互斥网关 / 4 并行网关。 */
export const NODE_TYPE = {
  START: 0, // 开始节点
  MIDDLE: 1, // 中间节点（审批 / 签署）
  END: 2, // 结束节点
  EXCLUSIVE_GATEWAY: 3, // 互斥网关（按条件选一条分支）
  PARALLEL_GATEWAY: 4, // 并行网关（同时进入全部分支）
} as const;

export type NodeType = (typeof NODE_TYPE)[keyof typeof NODE_TYPE];

export const NODE_TYPE_VALUES: readonly number[] = [
  NODE_TYPE.START,
  NODE_TYPE.MIDDLE,
  NODE_TYPE.END,
  NODE_TYPE.EXCLUSIVE_GATEWAY,
  NODE_TYPE.PARALLEL_GATEWAY,
];

/**
 * 流程节点。
 *
 * 刻意不声明 `@ManyToOne` 关系：外键与索引名完全交给迁移维护，避免 dev
 * `synchronize: true` 与手写外键名打架（见 CONTEXT.md「迁移手写外键名」坑）。
 */
@Entity('flow_nodes', {
  comment: '流程节点表：流程定义下的节点（开始/中间/结束/网关）',
})
@Index('IDX_flow_nodes_definition_node_code', ['definitionId', 'nodeCode'], {
  unique: true,
})
export class FlowNode {
  @PrimaryGeneratedColumn({ comment: '节点唯一标识' })
  id!: number;

  @Column({
    name: 'definition_id',
    type: 'int',
    comment: '所属流程定义 ID（关联 flow_definitions.id，删除定义时级联）',
  })
  definitionId!: number;

  @Column({
    name: 'node_code',
    type: 'varchar',
    length: 64,
    comment: '节点编码（同一定义内唯一，跳转边通过编码引用节点）',
  })
  nodeCode!: string;

  @Column({
    name: 'node_name',
    type: 'varchar',
    length: 100,
    nullable: true,
    comment: '节点名称',
  })
  nodeName!: string | null;

  @Column({
    name: 'node_type',
    type: 'tinyint',
    default: NODE_TYPE.MIDDLE,
    comment: '节点类型（0 开始 / 1 中间 / 2 结束 / 3 互斥网关 / 4 并行网关）',
  })
  nodeType!: number;

  @Column({
    name: 'permission_flag',
    type: 'varchar',
    length: 200,
    nullable: true,
    comment: '办理角色编码（ROLE_CODE 的值，多个用逗号分隔；空表示不限角色）',
  })
  permissionFlag!: string | null;

  @Column({
    type: 'int',
    default: 0,
    comment: '展示与遍历顺序（路由以 flow_skips 的边为准，此列仅供展示与 PDF 排序）',
  })
  seq!: number;

  @Column({
    name: 'node_ratio',
    type: 'decimal',
    precision: 6,
    scale: 3,
    nullable: true,
    comment: '会签通过比例（0~1，留待会签节点使用；空表示需全部通过）',
  })
  nodeRatio!: string | null;

  @Column({
    type: 'text',
    nullable: true,
    comment: '节点扩展属性（JSON 字符串，留待存 PDF 样表槽位元数据）',
  })
  ext!: string | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
