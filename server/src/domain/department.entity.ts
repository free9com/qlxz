import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 部门（上级部门可自引用）。
 */
@Entity('departments', { comment: '部门表：组织部门及其上下级层级' })
export class Department {
  @PrimaryGeneratedColumn({ comment: '部门唯一标识' })
  id!: number;

  /** 上级部门 */
  @Column({
    name: 'superdep_id',
    type: 'int',
    nullable: true,
    comment: '上级部门 ID（自关联 departments.id，为空表示顶级部门）',
  })
  superdepId!: number | null;

  @ManyToOne(() => Department, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'superdep_id' })
  superdep!: Department | null;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '部门名称' })
  name!: string | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;
}
