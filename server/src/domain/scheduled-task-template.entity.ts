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

/** 开工前提醒的默认提前天数（模板未配置时使用）：工单开工前一周。 */
export const DEFAULT_NOTIFY_LEAD_DAYS = 7;

export enum ScheduleCycle {
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  HALF_YEARLY = 'HALF_YEARLY',
  YEARLY = 'YEARLY',
}

const CYCLE_COMMENT =
  '生成周期（WEEKLY 每周 / MONTHLY 每月 / QUARTERLY 每季度 / HALF_YEARLY 每半年 / YEARLY 每年）';

/**
 * 定时/免费工单模板（B 线）。周/月/季度/半年/年周期，后台可配置；
 * 定时器按 cycle 生成 ②任务单，或项目管理员手动生成。
 */
@Entity('scheduled_task_templates', {
  comment: '定时工单模板表：按周/月/季度/半年/年周期自动生成免费工单',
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
    comment: CYCLE_COMMENT,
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

  /** 开始时间（周期计时起点：留空表示下次定时扫描即生成；生成工单时写入计划开工时间） */
  @Column({
    name: 'start_at',
    type: 'datetime',
    nullable: true,
    comment: '开始时间（周期计时起点，避免同一周期内重复生成；留空表示未开始）',
  })
  startAt!: Date | null;

  /** 完成时间（本轮定时工单的完成时间，未完成时为空） */
  @Column({
    name: 'completed_at',
    type: 'datetime',
    nullable: true,
    comment: '完成时间（本轮定时工单的完成时间，未完成时为空）',
  })
  completedAt!: Date | null;

  /**
   * 开工前提醒的提前天数（默认 7 天）。
   * 生成工单时写入 scheduled_task_reminders.notifyAt = 计划开工时间 - 该天数。
   */
  @Column({
    name: 'notify_lead_days',
    type: 'int',
    nullable: true,
    default: DEFAULT_NOTIFY_LEAD_DAYS,
    comment: '开工前提醒的提前天数（默认 7 天）',
  })
  notifyLeadDays!: number | null;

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
