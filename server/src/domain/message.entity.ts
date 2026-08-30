import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ChatGroup } from './chat-group.entity';
import { User } from '../users/user.entity';

export enum MessageType {
  TEXT = 'TEXT',
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  FILE = 'FILE',
  ORDER_CARD = 'ORDER_CARD', // 工单卡片消息
}

/**
 * 群聊消息。永久留存；图片 ≤10MB、视频 ≤200MB（在上传侧校验）。
 * 工单卡片消息通过 ref_task_id 关联工单。
 */
@Entity('messages', { comment: '聊天消息表：群聊消息永久留存，支持工单卡片消息' })
@Index(['groupId', 'createdAt'])
export class Message {
  @PrimaryGeneratedColumn({ comment: '消息唯一标识' })
  id!: number;

  @Column({ name: 'group_id', type: 'int', comment: '所属群 ID（关联 chat_groups.id）' })
  groupId!: number;

  @ManyToOne(() => ChatGroup, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group!: ChatGroup;

  @Column({ name: 'sender_id', type: 'int', comment: '发送人 ID（关联 users.id）' })
  senderId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sender_id' })
  sender!: User;

  @Column({
    type: 'enum',
    enum: MessageType,
    default: MessageType.TEXT,
    comment: '消息类型（TEXT 文本 / IMAGE 图片 / VIDEO 视频 / FILE 文件 / ORDER_CARD 工单卡片）',
  })
  type!: MessageType;

  /** 文本内容或卡片 JSON（类型相关语义） */
  @Column({
    type: 'text',
    nullable: true,
    comment: '消息内容（文本消息为正文，卡片消息为 JSON）',
  })
  content!: string | null;

  /** 关联工单（工单卡片消息） */
  @Column({
    name: 'ref_task_id',
    type: 'int',
    nullable: true,
    comment: '关联工单 ID（工单卡片消息，关联 tasks.id）',
  })
  refTaskId!: number | null;

  @CreateDateColumn({ name: 'created_at', comment: '发送时间' })
  createdAt!: Date;
}
