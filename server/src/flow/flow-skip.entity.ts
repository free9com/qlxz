import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 流转类型：PASS 通过 / REJECT 驳回。 */
export const SKIP_TYPE = {
  PASS: 'PASS', // 通过
  REJECT: 'REJECT', // 驳回
} as const;

export type SkipType = (typeof SKIP_TYPE)[keyof typeof SKIP_TYPE];

export const SKIP_TYPE_VALUES: readonly SkipType[] = [SKIP_TYPE.PASS, SKIP_TYPE.REJECT];

/**
 * 节点跳转（流转边）。
 * `skip_condition` 的语法见 `condition-expression.ts`：变量 比较符 常量，AND / OR 连接。
 */
@Entity('flow_skips', {
  comment: '流程节点跳转表：节点之间的流转边（通过/驳回各指向不同去向）',
})
@Index('IDX_flow_skips_definition_now_node', ['definitionId', 'nowNodeCode'])
export class FlowSkip {
  @PrimaryGeneratedColumn({ comment: '跳转唯一标识' })
  id!: number;

  @Column({
    name: 'definition_id',
    type: 'int',
    comment: '所属流程定义 ID（关联 flow_definitions.id，删除定义时级联）',
  })
  definitionId!: number;

  @Column({
    name: 'now_node_code',
    type: 'varchar',
    length: 64,
    comment: '起点节点编码',
  })
  nowNodeCode!: string;

  @Column({
    name: 'next_node_code',
    type: 'varchar',
    length: 64,
    comment: '终点节点编码',
  })
  nextNodeCode!: string;

  @Column({
    name: 'skip_type',
    type: 'varchar',
    length: 16,
    default: SKIP_TYPE.PASS,
    comment: '流转类型（PASS 通过 / REJECT 驳回）',
  })
  skipType!: SkipType;

  @Column({
    name: 'skip_condition',
    type: 'varchar',
    length: 500,
    nullable: true,
    comment: '跳转条件表达式（空表示无条件；语法见 condition-expression）',
  })
  skipCondition!: string | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
