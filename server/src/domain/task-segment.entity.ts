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

/**
 * 单据③"实际工作内容/工程量或费用"多方填写段落。
 * 内容按作者分段锁定：可增改自己的段落，不能改他人的。
 */
@Entity('task_segments', { comment: '工单内容段落表：工程量确认单按作者分段锁定的填写内容' })
@Index(['taskId', 'authorId'])
export class TaskSegment {
  @PrimaryGeneratedColumn({ comment: '段落唯一标识' })
  id!: number;

  @Column({ name: 'task_id', type: 'int', comment: '所属工单 ID（关联 tasks.id）' })
  taskId!: number;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task!: Task;

  @Column({
    name: 'author_id',
    type: 'int',
    comment: '填写人 ID（关联 users.id，只能修改自己的段落）',
  })
  authorId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'author_id' })
  author!: User;

  @Column({
    type: 'text',
    nullable: true,
    comment: '段落内容（实际工作内容、工程量或费用）',
  })
  content!: string | null;

  /** 段落排序 */
  @Column({ type: 'int', default: 0, comment: '段落排序序号（升序）' })
  seq!: number;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
