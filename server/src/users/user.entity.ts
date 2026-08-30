import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Position } from '../domain/position.entity';
import { Department } from '../domain/department.entity';

export enum UserStatus {
  PENDING = 'PENDING', // 待激活（首次登录，管理员尚未关联）
  ACTIVE = 'ACTIVE', // 已激活
  DISABLED = 'DISABLED', // 已停用
}

/** 用户。小程序用户与 PC 后台账号统一在本表，openid/username 二选一。 */
@Entity('users', { comment: '用户表：小程序用户与 PC 后台账号' })
export class User {
  @PrimaryGeneratedColumn({ comment: '用户唯一标识' })
  id!: number;

  @Column({
    name: 'openid',
    type: 'varchar',
    length: 64,
    unique: true,
    comment: '微信 openid（小程序用户唯一标识；纯后台账号为空字符串）',
  })
  openid!: string;

  /** PC 后台登录账号（管理员手工创建时设定；小程序用户可留空）。 */
  @Column({
    name: 'username',
    type: 'varchar',
    length: 64,
    nullable: true,
    comment: 'PC 后台登录账号（管理员手工创建时设定，小程序用户留空）',
  })
  username!: string | null;

  /** PC 后台登录密码（scrypt 哈希，格式 `salt:hash`，128+33 字符）。 */
  @Column({
    name: 'password_hash',
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: 'PC 后台登录密码（scrypt 哈希，格式 salt:hash）',
  })
  passwordHash!: string | null;

  @Column({
    name: 'name',
    type: 'varchar',
    length: 64,
    default: '',
    comment: '姓名',
  })
  name!: string;

  @Column({
    name: 'phone',
    type: 'varchar',
    length: 32,
    default: '',
    comment: '手机号',
  })
  phone!: string;

  /** 用户昵称（小程序展示用）。 */
  @Column({
    name: 'nickname',
    type: 'varchar',
    length: 255,
    default: '',
    comment: '用户昵称（小程序展示用）',
  })
  nickname!: string;

  /** 用户头像 URL。 */
  @Column({
    name: 'avatar_url',
    type: 'varchar',
    length: 512,
    nullable: true,
    comment: '用户头像 URL',
  })
  avatarUrl!: string | null;

  /** 性别。 */
  @Column({
    name: 'sex',
    type: 'enum',
    enum: ['male', 'female', 'other'],
    nullable: true,
    comment: '性别（male 男 / female 女 / other 其他）',
  })
  sex!: 'male' | 'female' | 'other' | null;

  /** 生日。 */
  @Column({
    name: 'birthday',
    type: 'date',
    nullable: true,
    comment: '生日',
  })
  birthday!: string | null;

  /** 邮箱（唯一）。 */
  @Column({
    name: 'email',
    type: 'varchar',
    length: 255,
    unique: true,
    nullable: true,
    comment: '邮箱（唯一）',
  })
  email!: string | null;

  /** 职位 ID（挂靠 positions）。 */
  @Column({
    name: 'position_id',
    type: 'int',
    nullable: true,
    comment: '职位 ID（关联 positions.id）',
  })
  positionId!: number | null;

  /** 部门 ID（挂靠 departments）。 */
  @Column({
    name: 'department_id',
    type: 'int',
    nullable: true,
    comment: '部门 ID（关联 departments.id）',
  })
  departmentId!: number | null;

  /** 按次序排列的多个角色 ID（可选冗余字段，与 user_roles 关联表并存）。 */
  @Column({
    name: 'roles',
    type: 'json',
    nullable: true,
    comment: '冗余角色 ID 列表（可选，以 user_roles 关联表为准）',
  })
  roles!: number[] | null;

  @ManyToOne(() => Position, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'position_id' })
  position!: Position | null;

  @ManyToOne(() => Department, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'department_id' })
  department!: Department | null;

  @Column({
    name: 'status',
    type: 'enum',
    enum: UserStatus,
    default: UserStatus.PENDING,
    comment: '账号状态（PENDING 待激活 / ACTIVE 已激活 / DISABLED 已停用）',
  })
  status!: UserStatus;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
