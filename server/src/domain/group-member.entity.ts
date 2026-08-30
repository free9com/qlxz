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

/**
 * 群成员（成员 = 该项目外协人员 + 甲方相关人员）。
 */
@Entity('group_members', { comment: '群成员表：外协人员与甲方相关人员的入群关系' })
@Index(['groupId', 'userId'], { unique: true })
export class GroupMember {
  @PrimaryGeneratedColumn({ comment: '成员记录唯一标识' })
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

  @CreateDateColumn({ name: 'created_at', comment: '入群时间' })
  createdAt!: Date;
}
