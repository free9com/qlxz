import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../users/user.entity';
import { Role } from './role.entity';

/**
 * 用户-角色多对多关联。
 * 一人可多角色（同 project_id 为 null 表示全局角色，否则为项目内角色）。
 */
@Entity('user_roles', { comment: '用户角色关联表：一人可多角色，可按项目限定作用域' })
@Index(['userId', 'roleId', 'projectId'], { unique: true })
export class UserRole {
  @PrimaryGeneratedColumn({ comment: '关联记录唯一标识' })
  id!: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户 ID（关联 users.id）' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'role_id', type: 'int', comment: '角色 ID（关联 roles.id）' })
  roleId!: number;

  @ManyToOne(() => Role, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'role_id' })
  role!: Role;

  /**
   * 角色作用域：null 表示全局角色；否则为某项目内角色（权限按群隔离）。
   */
  @Column({
    name: 'project_id',
    type: 'int',
    nullable: true,
    comment: '角色作用域项目 ID（关联 projects.id；为空表示全局角色）',
  })
  projectId!: number | null;

  @CreateDateColumn({ name: 'created_at', comment: '授权时间' })
  createdAt!: Date;
}
