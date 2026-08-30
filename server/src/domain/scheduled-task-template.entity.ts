import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Project } from './project.entity';

export enum ScheduleCycle {
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
}

/**
 * 定时/免费工单模板（B 线）。周/月/季度周期，后台可配置；
 * 定时器按 cycle 生成 ②任务单，或项目管理员手动生成。
 */
@Entity('scheduled_task_templates', {
  comment: '定时工单模板表：按周/月/季度周期自动生成免费工单',
})
export class ScheduledTaskTemplate {
  @PrimaryGeneratedColumn({ comment: '模板唯一标识' })
  id!: number;

  @Column({ name: 'project_id', type: 'int', comment: '所属项目 ID（关联 projects.id）' })
  projectId!: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({ type: 'varchar', length: 255, comment: '模板名称' })
  name!: string;

  @Column({
    type: 'enum',
    enum: ScheduleCycle,
    comment: '生成周期（WEEKLY 每周 / MONTHLY 每月 / QUARTERLY 每季度）',
  })
  cycle!: ScheduleCycle;

  /** 生成工单的模板载荷（任务名称、内容等，JSON） */
  @Column({
    type: 'json',
    nullable: true,
    comment: '生成工单的模板内容（任务名称、内容等 JSON）',
  })
  payload!: Record<string, unknown> | null;

  @Column({ type: 'boolean', default: true, comment: '是否启用（关闭后定时器不再生成工单）' })
  enabled!: boolean;

  /** 上次生成工单时间（避免同一周期内重复生成） */
  @Column({
    name: 'last_generated_at',
    type: 'datetime',
    nullable: true,
    comment: '上次生成工单时间（避免同一周期内重复生成）',
  })
  lastGeneratedAt!: Date | null;

  /** 生成工单归属的群（定时工单派发到的群；缺省为项目主群） */
  @Column({
    name: 'group_id',
    type: 'int',
    nullable: true,
    comment: '生成工单派发到的群 ID（为空时使用项目主群）',
  })
  groupId!: number | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
