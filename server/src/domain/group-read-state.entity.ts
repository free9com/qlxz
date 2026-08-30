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
import { ChatGroup } from './chat-group.entity';
import { User } from '../users/user.entity';

/**
 * 群已读状态：记录某用户在群内的最后已读消息 id，
 * 未读数 = 群内消息 id > last_read_message_id 的数量（消息永久留存）。
 */
@Entity('group_read_states', { comment: '群已读状态表：记录成员最后已读消息，用于未读红点' })
@Index(['groupId', 'userId'], { unique: true })
export class GroupReadState {
  @PrimaryGeneratedColumn({ comment: '记录唯一标识' })
  id!: number;

  @Column({ name: 'group_id', type: 'int', comment: '群 ID（关联 chat_groups.id）' })
  groupId!: number;

  @ManyToOne(() => ChatGroup, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group!: ChatGroup;

  @Column({ name: 'user_id', type: 'int', comment: '用户 ID（关联 users.id）' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  /** 最后已读消息 id（0 表示尚未读任何消息） */
  @Column({
    name: 'last_read_message_id',
    type: 'int',
    default: 0,
    comment: '最后已读消息 ID（0 表示未读任何消息）',
  })
  lastReadMessageId!: number;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
