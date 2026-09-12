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
import { User } from '../users/user.entity';

/**
 * 手写签名。签名记录含 角色 + 时间戳；canvas→PNG 存对象存储（image_key）。
 *
 * **按角色各存一行**：同一人兼任现场代表/负责人时，其名下会有多条记录（每角色一条），
 * 各带同一张签名图——这样「签署齐备」判定与 PDF 各栏位都能按角色取到签名。
 * 索引 `(task_id, user_id)` 是非唯一的，允许同人同单多行。
 */
@Entity('signatures', { comment: '手写签名表：单据签署记录，含角色与签署时间' })
@Index(['taskId', 'userId'])
export class Signature {
  @PrimaryGeneratedColumn({ comment: '签名记录唯一标识' })
  id!: number;

  @Column({ name: 'task_id', type: 'int', comment: '所属工单 ID（关联 tasks.id）' })
  taskId!: number;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task!: Task;

  @Column({ name: 'user_id', type: 'int', comment: '签署人 ID（关联 users.id）' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  /** 签署时角色编码 */
  @Column({
    type: 'varchar',
    length: 64,
    comment: '签署时的角色编码（一人兼任多角色时只签一次，PDF 多栏位复用同一签名图）',
  })
  role!: string;

  /** 签名图对象存储 key */
  @Column({
    name: 'image_key',
    type: 'varchar',
    length: 255,
    comment: '签名图片对象存储 key（canvas 转 PNG 上传）',
  })
  imageKey!: string;

  @Column({
    name: 'signed_at',
    type: 'datetime',
    comment: '签署时间（随签名一同渲染到 PDF）',
  })
  signedAt!: Date;

  @CreateDateColumn({ name: 'created_at', comment: '记录创建时间' })
  createdAt!: Date;
}
