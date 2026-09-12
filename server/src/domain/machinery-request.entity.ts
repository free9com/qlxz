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
import { Project } from './project.entity';

/**
 * 施工车辆/机械使用申请。
 *
 * 挂在项目下（如「2026年度零星工程施工车辆租赁」），记录每一次用车/吊装/挖运的申请台账：
 * 申请事项、计划使用时间与时长、车辆型号与类型、使用用途、备注。
 * 由项目管理员在 PC 后台维护。
 */
@Entity('machinery_requests', {
  comment: '机械使用申请表：施工车辆/机械租赁项目下的用车申请台账',
})
@Index('IDX_machinery_requests_project_date', ['projectId', 'plannedDate'])
export class MachineryRequest {
  @PrimaryGeneratedColumn({ comment: '申请唯一标识' })
  id!: number;

  @Column({ name: 'project_id', type: 'int', comment: '所属项目 ID（关联 projects.id）' })
  projectId!: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({
    name: 'item_name',
    type: 'varchar',
    length: 255,
    comment: '申请项目（具体施工事项）',
  })
  itemName!: string;

  @Column({ name: 'planned_date', type: 'date', comment: '计划使用时间' })
  plannedDate!: string;

  @Column({
    name: 'planned_duration',
    type: 'varchar',
    length: 32,
    default: '',
    comment: '计划使用时长（半天/一天/两天/四天等）',
  })
  plannedDuration!: string;

  @Column({
    name: 'vehicle_model',
    type: 'varchar',
    length: 64,
    comment: '车辆型号（如 25T吊机 / 60挖机）',
  })
  vehicleModel!: string;

  @Column({
    name: 'vehicle_type',
    type: 'varchar',
    length: 32,
    default: '',
    comment: '车辆类型（吊机/运输车辆/挖机等）',
  })
  vehicleType!: string;

  @Column({ type: 'varchar', length: 255, default: '', comment: '使用用途' })
  purpose!: string;

  @Column({ type: 'double', comment: '时长（按台账口径，小时/台班）' })
  hours!: number;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '备注' })
  remark!: string | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
