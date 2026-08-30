import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Task } from './task.entity';
import { User } from '../users/user.entity';

export enum ApprovalAction {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

/**
 * 审批流节点。step_role 记录该节点要求的角色；
 * assignee_id 为实际处理人；action 记录通过/驳回。
 */
@Entity('approval_steps', { comment: '审批节点表：工单审批流各环节的处理记录与催办状态' })
@Index(['taskId', 'seq'])
export class ApprovalStep {
  @PrimaryGeneratedColumn({ comment: '审批节点唯一标识' })
  id!: number;

  @Column({ name: 'task_id', type: 'int', comment: '所属工单 ID（关联 tasks.id）' })
  taskId!: number;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task!: Task;

  /** 节点角色编码（如 DEPT_MANAGER_SUPERVISING），流程代码固化 */
  @Column({
    name: 'step_role',
    type: 'varchar',
    length: 64,
    comment: '节点所需角色编码（如 DEPT_MANAGER_SUPERVISING，流程代码固化）',
  })
  stepRole!: string;

  /** 节点顺序 */
  @Column({ type: 'int', default: 0, comment: '节点顺序（升序依次审批）' })
  seq!: number;

  @Column({
    name: 'assignee_id',
    type: 'int',
    nullable: true,
    comment: '实际处理人 ID（关联 users.id）',
  })
  assigneeId!: number | null;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'assignee_id' })
  assignee!: User | null;

  @Column({
    type: 'enum',
    enum: ApprovalAction,
    default: ApprovalAction.PENDING,
    comment: '审批动作（PENDING 待处理 / APPROVED 通过 / REJECTED 驳回）',
  })
  action!: ApprovalAction;

  /** 处理意见 */
  @Column({ type: 'text', nullable: true, comment: '审批意见（驳回时填写驳回理由）' })
  comment!: string | null;

  @Column({
    name: 'acted_at',
    type: 'datetime',
    nullable: true,
    comment: '审批处理时间',
  })
  actedAt!: Date | null;

  /** 上次催办时间（超时 24h/48h 各催一次） */
  @Column({
    name: 'reminded_at',
    type: 'datetime',
    nullable: true,
    comment: '上次催办时间（超时 24 小时 / 48 小时各催办一次）',
  })
  remindedAt!: Date | null;

  /** 已催办次数（0/1/2，最多两次） */
  @Column({
    name: 'remind_count',
    type: 'int',
    default: 0,
    comment: '已催办次数（最多 2 次）',
  })
  remindCount!: number;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
