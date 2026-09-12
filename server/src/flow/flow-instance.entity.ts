import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 流程实例状态。 */
export enum FlowStatus {
  RUNNING = 'RUNNING', // 进行中（有待办未处理）
  COMPLETED = 'COMPLETED', // 已完成（走到结束节点）
  REJECTED = 'REJECTED', // 已退回（驳回，等待发起人处理后重提）
  TERMINATED = 'TERMINATED', // 已终止
}

/**
 * 流程实例。
 *
 * 通过 `business_id` 指向业务单据（如 `task:123`），引擎不认识具体的业务实体。
 * `def_json` 是启动时的定义快照：推进流程一律读它，从而实现
 * 「改定义不影响已启动的实例」。
 */
@Entity('flow_instances', {
  comment: '流程实例表：一次流程执行（含定义快照与流程变量）',
})
@Index('IDX_flow_instances_business', ['businessId'])
export class FlowInstance {
  @PrimaryGeneratedColumn({ comment: '实例唯一标识' })
  id!: number;

  @Column({ name: 'definition_id', type: 'int', comment: '流程定义 ID（快照另存 def_json）' })
  definitionId!: number;

  /** 业务单据标识，如 `task:123`。引擎只当不透明字符串使用。 */
  @Column({
    name: 'business_id',
    type: 'varchar',
    length: 64,
    comment: '业务单据标识（如 task:123；引擎只当不透明字符串使用）',
  })
  businessId!: string;

  @Column({ name: 'node_code', type: 'varchar', length: 64, comment: '当前所在节点编码' })
  nodeCode!: string;

  @Column({
    name: 'node_name',
    type: 'varchar',
    length: 100,
    nullable: true,
    comment: '当前所在节点名称',
  })
  nodeName!: string | null;

  @Column({ name: 'node_type', type: 'tinyint', default: 1, comment: '当前节点类型' })
  nodeType!: number;

  @Column({
    name: 'flow_status',
    type: 'varchar',
    length: 20,
    default: FlowStatus.RUNNING,
    comment: '流程状态（RUNNING 进行中 / COMPLETED 已完成 / REJECTED 已退回 / TERMINATED 已终止）',
  })
  flowStatus!: FlowStatus;

  @Column({
    name: 'activity_status',
    type: 'boolean',
    default: true,
    comment: '激活状态（false 挂起 / true 激活）',
  })
  activityStatus!: boolean;

  /** 流程变量（JSON），供跳转条件求值。 */
  @Column({ type: 'text', nullable: true, comment: '流程变量（JSON，供跳转条件求值）' })
  variable!: string | null;

  /**
   * 参与者名单（JSON `[{ userId, roles }]`），启动时写入。
   * 引擎据此解析每个节点的办理人并按 userId 去重（兼任多角色只生成一条待办）。
   * 引擎不认识「群成员」这类业务概念——名单由调用方给。
   */
  @Column({
    type: 'text',
    nullable: true,
    comment: '参与者名单（JSON [{userId, roles}]，供会签办理人解析与去重）',
  })
  participants!: string | null;

  /** 启动时的定义快照（nodes + skips），推进流程只读它。 */
  @Column({
    name: 'def_json',
    type: 'text',
    comment: '启动时的流程定义快照（nodes + skips JSON），推进只读此列',
  })
  defJson!: string;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
