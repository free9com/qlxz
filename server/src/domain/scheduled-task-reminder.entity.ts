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

/**
 * 定时工单「开工前提醒」（一个工单一条）。
 *
 * - notifyAt = 工单计划开工时间 - 模板 notifyLeadDays（默认 7 天）
 * - NotificationService 的 cron（默认每天 09:00）扫描「未发送且已到期」的记录，
 *   向工单所在群内指定角色的成员推送订阅消息，发送后写 sentAt（重复触发天然幂等）。
 * - recipientCount / sentCount 记录本次提醒的目标人数与成功人数，便于后台核对。
 */
@Entity('scheduled_task_reminders', {
  comment: '定时工单开工前提醒表：到期向群内相关角色推送订阅消息，sentAt 标记已发',
})
@Index(['taskId'], { unique: true })
export class ScheduledTaskReminder {
  @PrimaryGeneratedColumn({ comment: '提醒记录唯一标识' })
  id!: number;

  @Column({ name: 'task_id', type: 'int', comment: '工单 ID（关联 tasks.id）' })
  taskId!: number;

  /** 外键名与迁移 018 保持一致（同 task.entity 的说明）。 */
  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'task_id',
    foreignKeyConstraintName: 'FK_scheduled_task_reminders_task_id',
  })
  task!: Task;

  @Column({
    name: 'notify_at',
    type: 'datetime',
    comment: '计划提醒时间（工单计划开工时间 - 提前天数）',
  })
  notifyAt!: Date;

  @Column({
    name: 'sent_at',
    type: 'datetime',
    nullable: true,
    comment: '实际发送时间（为空表示待发送）',
  })
  sentAt!: Date | null;

  @Column({
    name: 'recipient_count',
    type: 'int',
    default: 0,
    comment: '目标人数（群内命中提醒角色的成员数，去重）',
  })
  recipientCount!: number;

  @Column({
    name: 'sent_count',
    type: 'int',
    default: 0,
    comment: '实际推送成功人数（微信返回失败的计入差值）',
  })
  sentCount!: number;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
