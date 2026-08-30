import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../users/user.entity';
import { Contractor } from './contractor.entity';
import { Contract } from './contract.entity';

/** 项目状态：规划 / 进行中 / 已完成 / 已暂停。 */
export enum ProjectStatus {
  PLANNING = 'planning',
  ONGOING = 'ongoing',
  COMPLETED = 'completed',
  SUSPENDED = 'suspended',
}

/**
 * 项目。每项目一群（ChatGroup），工单归属发起时所在群（project_id）。
 * 甲方（client）/乙方外协（contracted）公司复用 contractors 表（side 区分甲方/乙方）。
 */
@Entity('projects', { comment: '项目表：工单与聊天群的业务归属单元' })
export class Project {
  @PrimaryGeneratedColumn({ comment: '项目唯一标识' })
  id!: number;

  @Column({ type: 'varchar', length: 128, comment: '项目名称' })
  name!: string;

  @Column({
    type: 'varchar',
    length: 255,
    default: '',
    comment: '项目描述',
  })
  description!: string;

  /** 项目开始日期。 */
  @Column({
    name: 'start_date',
    type: 'date',
    nullable: true,
    comment: '项目开始日期',
  })
  startDate!: string | null;

  /** 项目结束日期。 */
  @Column({
    name: 'end_date',
    type: 'date',
    nullable: true,
    comment: '项目结束日期',
  })
  endDate!: string | null;

  /** 项目状态。 */
  @Column({
    type: 'enum',
    enum: ProjectStatus,
    default: ProjectStatus.PLANNING,
    comment: '项目状态（planning 规划 / ongoing 进行中 / completed 已完成 / suspended 已暂停）',
  })
  status!: ProjectStatus;

  /** 经办人（项目负责人）。 */
  @Column({
    name: 'manager_id',
    type: 'int',
    nullable: true,
    comment: '经办人（项目负责人）ID，关联 users.id',
  })
  managerId!: number | null;

  /** 乙方（外协）公司。 */
  @Column({
    name: 'contracted_company_id',
    type: 'int',
    nullable: true,
    comment: '乙方（外协）单位 ID，关联 contractors.id',
  })
  contractedCompanyId!: number | null;

  /** 甲方（业主）公司。 */
  @Column({
    name: 'client_company_id',
    type: 'int',
    nullable: true,
    comment: '甲方（业主）单位 ID，关联 contractors.id',
  })
  clientCompanyId!: number | null;

  /** 项目金额（合同额）。 */
  @Column({
    name: 'contract_amount',
    type: 'decimal',
    precision: 15,
    scale: 2,
    nullable: true,
    comment: '项目合同金额（元）',
  })
  contractAmount!: string | null;

  /** 关联合同 ID（多对一，一个合同可挂多个项目）。 */
  @Column({
    name: 'contract_id',
    type: 'int',
    nullable: true,
    comment: '关联合同ID，关联 contracts.id（多对一）',
  })
  contractId!: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'manager_id' })
  manager!: User | null;

  @ManyToOne(() => Contractor, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'contracted_company_id' })
  contractedCompany!: Contractor | null;

  @ManyToOne(() => Contractor, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'client_company_id' })
  clientCompany!: Contractor | null;

  @ManyToOne(() => Contract, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'contract_id' })
  contract!: Contract | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
