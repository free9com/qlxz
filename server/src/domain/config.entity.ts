import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 系统配置键值（如金额阈值 fee_threshold）。
 */
@Entity('configs', { comment: '系统配置表：键值形式的可调参数（如审批金额阈值）' })
export class Config {
  @PrimaryGeneratedColumn({ comment: '配置项唯一标识' })
  id!: number;

  @Column({
    type: 'varchar',
    length: 64,
    unique: true,
    comment: '配置键（如 fee_threshold 审批金额阈值）',
  })
  key!: string;

  @Column({ type: 'varchar', length: 255, comment: '配置值' })
  value!: string;

  @Column({
    type: 'varchar',
    length: 255,
    default: '',
    comment: '配置说明',
  })
  description!: string;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
