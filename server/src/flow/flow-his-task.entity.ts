import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 历史任务。待办办理完成后归档于此，记录流转轨迹：从哪个节点到哪个节点、
 * 谁办的、通过还是驳回、意见与时间。
 */
@Entity('flow_his_tasks', {
  comment: '流程历史任务表：已办理任务的流转轨迹（驳回作废亦在此留痕）',
})
@Index('IDX_flow_his_tasks_instance', ['instanceId'])
export class FlowHisTask {
  @PrimaryGeneratedColumn({ comment: '历史记录唯一标识' })
  id!: number;

  @Column({ name: 'instance_id', type: 'int', comment: '所属流程实例 ID' })
  instanceId!: number;

  /** 归档前对应的待办 ID，便于与待办表对账。 */
  @Column({ name: 'task_id', type: 'int', nullable: true, comment: '归档前对应的待办任务 ID' })
  taskId!: number | null;

  @Column({ name: 'definition_id', type: 'int', comment: '流程定义 ID' })
  definitionId!: number;

  @Column({ name: 'node_code', type: 'varchar', length: 64, comment: '起点节点编码' })
  nodeCode!: string;

  @Column({
    name: 'node_name',
    type: 'varchar',
    length: 100,
    nullable: true,
    comment: '起点节点名称',
  })
  nodeName!: string | null;

  @Column({ name: 'node_type', type: 'tinyint', default: 1, comment: '起点节点类型' })
  nodeType!: number;

  @Column({
    name: 'target_node_code',
    type: 'varchar',
    length: 64,
    nullable: true,
    comment: '目标节点编码（驳回时为回退到的节点）',
  })
  targetNodeCode!: string | null;

  @Column({
    name: 'target_node_name',
    type: 'varchar',
    length: 100,
    nullable: true,
    comment: '目标节点名称',
  })
  targetNodeName!: string | null;

  @Column({
    name: 'approver_id',
    type: 'int',
    nullable: true,
    comment: '办理人 ID（驳回作废的节点为空）',
  })
  approverId!: number | null;

  @Column({
    name: 'skip_type',
    type: 'varchar',
    length: 16,
    comment: '流转类型（PASS 通过 / REJECT 驳回）',
  })
  skipType!: string;

  @Column({
    name: 'flow_status',
    type: 'varchar',
    length: 20,
    default: 'RUNNING',
    comment: '办理后流程所处状态（RUNNING / COMPLETED / REJECTED）',
  })
  flowStatus!: string;

  @Column({ type: 'text', nullable: true, comment: '办理意见（驳回时填驳回理由）' })
  message!: string | null;

  @CreateDateColumn({ name: 'created_at', comment: '任务生成时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '办理完成时间' })
  updatedAt!: Date;
}
