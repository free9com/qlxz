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
import { Contractor } from './contractor.entity';
import { ChatGroup } from './chat-group.entity';
import { User } from '../users/user.entity';

/** 单据类型 ① 任务审批单 / ② 任务单 / ③ 工程量确认单 / ④ 完工验收单 */
export enum TaskType {
  APPROVAL = 1, // 任务审批单
  TASK = 2, // 任务单
  QUANTITY = 3, // 工程量确认单
  ACCEPTANCE = 4, // 完工验收单
}

/** 通用状态机（SPEC §5.3） */
export enum TaskStatus {
  DRAFT = 'DRAFT', // 草稿
  PENDING_CONFIRM = 'PENDING_CONFIRM', // 待维修班长确认（B 线定时/管理员生成后）
  IN_PROGRESS = 'IN_PROGRESS', // 审批/签署中
  COMPLETED = 'COMPLETED', // 已完成
  ARCHIVED = 'ARCHIVED', // PDF 已归档
}

/**
 * 工单。四类单据统一实体，type 区分；
 * parent_id 串联 A 线 ①→②→③→④ 与 B 线 ②→③→④。
 */
@Entity('tasks', { comment: '工单表：四类单据（任务审批单/任务单/工程量确认单/完工验收单）' })
@Index(['projectId', 'status'])
export class Task {
  @PrimaryGeneratedColumn({ comment: '工单唯一标识' })
  id!: number;

  @Column({
    type: 'enum',
    enum: TaskType,
    comment: '单据类型（1 任务审批单 / 2 任务单 / 3 工程量确认单 / 4 完工验收单）',
  })
  type!: TaskType;

  @Column({ name: 'project_id', type: 'int', comment: '所属项目 ID（关联 projects.id）' })
  projectId!: number;

  @ManyToOne(() => Project, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  /** 工单归属发起时所在的群 */
  @Column({
    name: 'group_id',
    type: 'int',
    comment: '发起时所在群 ID（工单归属群，权限按群隔离）',
  })
  groupId!: number;

  @ManyToOne(() => ChatGroup, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'group_id' })
  group!: ChatGroup;

  /** 上游单据（② 的 parent 为 ①；③ 的 parent 为 ②；④ 的 parent 为 ③） */
  @Column({
    name: 'parent_id',
    type: 'int',
    nullable: true,
    comment: '上游单据 ID（2 的上游为 1，3 为 2，4 为 3）',
  })
  parentId!: number | null;

  @ManyToOne(() => Task, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'parent_id' })
  parent!: Task | null;

  @Column({
    type: 'enum',
    enum: TaskStatus,
    default: TaskStatus.DRAFT,
    comment:
      '工单状态（DRAFT 草稿 / PENDING_CONFIRM 待班长确认 / IN_PROGRESS 流转中 / COMPLETED 已完成 / ARCHIVED 已归档）',
  })
  status!: TaskStatus;

  /** 发起人（维修班长等） */
  @Column({
    name: 'creator_id',
    type: 'int',
    comment: '发起人 ID（关联 users.id，一般为维修班长）',
  })
  creatorId!: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'creator_id' })
  creator!: User;

  /** 外协单位（从上游单据或 B 线模板继承） */
  @Column({
    name: 'contractor_id',
    type: 'int',
    nullable: true,
    comment: '外协单位 ID（关联 contractors.id，从上游单据或模板继承）',
  })
  contractorId!: number | null;

  @ManyToOne(() => Contractor, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'contractor_id' })
  contractor!: Contractor | null;

  /** 单据编号（对应样表"编号"栏） */
  @Column({
    name: 'order_no',
    type: 'varchar',
    length: 64,
    default: '',
    comment: '单据编号（对应样表编号栏）',
  })
  orderNo!: string;

  // ---- 附表2（任务审批单）字段 ----
  @Column({
    name: 'handling_dept',
    type: 'varchar',
    length: 128,
    default: '',
    comment: '经办部门（样表任务审批单）',
  })
  handlingDept!: string;

  @Column({
    name: 'handler_name',
    type: 'varchar',
    length: 64,
    default: '',
    comment: '经办人姓名（样表任务审批单）',
  })
  handlerName!: string;

  @Column({
    name: 'task_name',
    type: 'varchar',
    length: 255,
    default: '',
    comment: '任务名称',
  })
  taskName!: string;

  /** 任务类别：维修/保养/改造 */
  @Column({
    name: 'task_category',
    type: 'varchar',
    length: 32,
    default: '',
    comment: '任务类别（维修 / 保养 / 改造）',
  })
  taskCategory!: string;

  @Column({
    name: 'planned_start_at',
    type: 'datetime',
    nullable: true,
    comment: '计划开工时间',
  })
  plannedStartAt!: Date | null;

  @Column({
    name: 'site_location',
    type: 'varchar',
    length: 255,
    default: '',
    comment: '施工地点',
  })
  siteLocation!: string;

  /** 外协单位名称及合同编号 */
  @Column({
    name: 'contract_no',
    type: 'varchar',
    length: 128,
    default: '',
    comment: '外协单位名称及合同编号',
  })
  contractNo!: string;

  /** 结算方式：综合计价法/固定单价法 */
  @Column({
    name: 'settlement_method',
    type: 'varchar',
    length: 32,
    default: '',
    comment: '结算方式（综合计价法 / 固定单价法）',
  })
  settlementMethod!: string;

  /** 任务理由/内容/费用估算（大文本） */
  @Column({
    name: 'task_content',
    type: 'text',
    nullable: true,
    comment: '任务理由、内容及费用估算说明',
  })
  taskContent!: string | null;

  /** 费用估算金额（用于 5 万阈值分支） */
  @Column({
    name: 'amount_estimate',
    type: 'decimal',
    precision: 14,
    scale: 2,
    nullable: true,
    comment: '费用估算金额（元），用于 5 万元审批链阈值判定',
  })
  amountEstimate!: string | null;

  // ---- 附表10（完工验收单）字段 ----
  @Column({
    name: 'acceptance_at',
    type: 'datetime',
    nullable: true,
    comment: '验收时间',
  })
  acceptanceAt!: Date | null;

  @Column({
    name: 'construction_duration',
    type: 'varchar',
    length: 64,
    default: '',
    comment: '施工工期',
  })
  constructionDuration!: string;

  @Column({
    name: 'acceptance_content',
    type: 'text',
    nullable: true,
    comment: '验收内容',
  })
  acceptanceContent!: string | null;

  @Column({
    name: 'defect_record',
    type: 'text',
    nullable: true,
    comment: '遗留缺陷记录',
  })
  defectRecord!: string | null;

  @Column({
    name: 'acceptance_opinion',
    type: 'text',
    nullable: true,
    comment: '验收意见',
  })
  acceptanceOpinion!: string | null;

  @Column({
    name: 'acceptance_conclusion',
    type: 'text',
    nullable: true,
    comment: '验收结论',
  })
  acceptanceConclusion!: string | null;

  /** B 线来源：定时器生成(SCHEDULED) 或 项目管理员手动生成(MANUAL_ADMIN) */
  @Column({
    name: 'source',
    type: 'varchar',
    length: 16,
    default: 'MANUAL',
    comment: '工单来源（MANUAL 手工 / SCHEDULED 定时生成 / MANUAL_ADMIN 管理员生成）',
  })
  source!: string;

  /** 维修班长确认时间（B 线待确认工单；确认后正式派发转 IN_PROGRESS） */
  @Column({
    name: 'confirmed_at',
    type: 'datetime',
    nullable: true,
    comment: '维修班长确认时间（确认后正式派发，状态转 IN_PROGRESS）',
  })
  confirmedAt!: Date | null;

  /** PDF 归档对象存储 key（归档后写入；下载据此读取） */
  @Column({
    name: 'archive_key',
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: 'PDF 归档文件对象存储 key',
  })
  archiveKey!: string | null;

  /** PDF 归档时间 */
  @Column({
    name: 'archived_at',
    type: 'datetime',
    nullable: true,
    comment: 'PDF 归档时间',
  })
  archivedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
