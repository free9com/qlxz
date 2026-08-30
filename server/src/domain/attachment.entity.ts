import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Task } from './task.entity';
import { TaskSegment } from './task-segment.entity';

export enum AttachmentKind {
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  SEAL = 'SEAL', // 盖章件
}

/**
 * 附件（图片/录像/盖章件）。可挂在工单或单据③某段落上。
 * 录像/图片带时间戳水印防篡改（watermarked）。
 */
@Entity('attachments', { comment: '附件表：工单的图片、录像与盖章件证据材料' })
@Index(['taskId'])
export class Attachment {
  @PrimaryGeneratedColumn({ comment: '附件唯一标识' })
  id!: number;

  @Column({ name: 'task_id', type: 'int', comment: '所属工单 ID（关联 tasks.id）' })
  taskId!: number;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task!: Task;

  /** 可空：挂在单据③具体段落上的附件 */
  @Column({
    name: 'segment_id',
    type: 'int',
    nullable: true,
    comment: '所属内容段落 ID（关联 task_segments.id，为空表示挂在整个工单上）',
  })
  segmentId!: number | null;

  @ManyToOne(() => TaskSegment, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'segment_id' })
  segment!: TaskSegment | null;

  @Column({
    type: 'enum',
    enum: AttachmentKind,
    comment: '附件类型（IMAGE 图片 / VIDEO 录像 / SEAL 盖章件）',
  })
  kind!: AttachmentKind;

  /** 对象存储 key */
  @Column({ type: 'varchar', length: 255, comment: '附件对象存储 key' })
  key!: string;

  /** 是否已加水印（时间戳水印） */
  @Column({
    type: 'boolean',
    default: false,
    comment: '是否已添加时间戳水印（防篡改取证）',
  })
  watermarked!: boolean;

  /** 上传者 */
  @Column({ name: 'uploader_id', type: 'int', comment: '上传人 ID（关联 users.id）' })
  uploaderId!: number;

  @CreateDateColumn({ name: 'created_at', comment: '上传时间' })
  createdAt!: Date;
}
