import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 待办任务。只存**当前仍需处理**的任务；办理完成后归档进 `flow_his_tasks` 并从本表删除。
 */
@Entity('flow_tasks', { comment: '流程待办任务表：当前待办理的任务（办完即归档并删除）' })
@Index('IDX_flow_tasks_instance', ['instanceId'])
export class FlowTask {
  @PrimaryGeneratedColumn({ comment: '待办唯一标识' })
  id!: number;

  @Column({ name: 'instance_id', type: 'int', comment: '所属流程实例 ID' })
  instanceId!: number;

  @Column({ name: 'definition_id', type: 'int', comment: '流程定义 ID' })
  definitionId!: number;

  @Column({ name: 'node_code', type: 'varchar', length: 64, comment: '节点编码' })
  nodeCode!: string;

  @Column({
    name: 'node_name',
    type: 'varchar',
    length: 100,
    nullable: true,
    comment: '节点名称',
  })
  nodeName!: string | null;

  @Column({ name: 'node_type', type: 'tinyint', default: 1, comment: '节点类型' })
  nodeType!: number;

  /** 办理角色编码（来自节点的 permission_flag），多个用逗号分隔。 */
  @Column({
    name: 'permission_flag',
    type: 'varchar',
    length: 200,
    nullable: true,
    comment: '办理角色编码（来自节点 permission_flag，多个用逗号分隔）',
  })
  permissionFlag!: string | null;

  /** 待办归属用户（会签一人一条）；按角色生成的待办为空。 */
  @Column({
    name: 'assignee_id',
    type: 'int',
    nullable: true,
    comment: '待办归属用户 ID（会签一人一条；按角色生成的待办为空）',
  })
  assigneeId!: number | null;

  @Column({
    name: 'flow_status',
    type: 'varchar',
    length: 20,
    default: 'RUNNING',
    comment: '任务状态（RUNNING 待办理）',
  })
  flowStatus!: string;

  /** 上次催办时间（超时 24 小时 / 48 小时各催办一次）。 */
  @Column({
    name: 'reminded_at',
    type: 'datetime',
    nullable: true,
    comment: '上次催办时间（超时 24 小时 / 48 小时各催办一次）',
  })
  remindedAt!: Date | null;

  /** 已催办次数（0/1/2，最多两次）。 */
  @Column({
    name: 'remind_count',
    type: 'int',
    default: 0,
    comment: '已催办次数（最多 2 次）',
  })
  remindCount!: number;

  @CreateDateColumn({ name: 'created_at', comment: '任务生成时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
