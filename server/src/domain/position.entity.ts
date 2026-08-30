import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * 职位（用户可选挂靠，直属上级为另一职位）。
 */
@Entity('positions', { comment: '职位表：用户可挂靠的岗位及其汇报关系' })
export class Position {
  @PrimaryGeneratedColumn({ comment: '职位唯一标识' })
  id!: number;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '职位名称' })
  name!: string | null;

  /** 直属上级职位 */
  @Column({
    name: 'supervisor_id',
    type: 'int',
    nullable: true,
    comment: '直属上级职位 ID（自关联 positions.id）',
  })
  supervisorId!: number | null;

  @ManyToOne(() => Position, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'supervisor_id' })
  supervisor!: Position | null;
}
