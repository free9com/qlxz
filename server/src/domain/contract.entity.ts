import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ContractAttachment } from './contract-attachment.entity';

/** 合同类型：合同 / 采购。 */
export enum ContractType {
  CONTRACT = 'CONTRACT', // 合同
  PURCHASE = 'PURCHASE', // 采购
}

/**
 * 合同。项目（projects.contract_id）多对一关联到合同，
 * 即一个合同下可挂多个项目（多对一）。
 */
@Entity('contracts', { comment: '合同表：项目可多对一关联的合同' })
export class Contract {
  @PrimaryGeneratedColumn({ comment: '合同唯一标识' })
  id!: number;

  /** 合同编号。 */
  @Column({
    name: 'contract_no',
    type: 'varchar',
    length: 128,
    unique: true,
    comment: '合同编号',
  })
  contractNo!: string;

  /** 合同名称。 */
  @Column({
    type: 'varchar',
    length: 128,
    comment: '合同名称',
  })
  name!: string;

  /** 合同类型：合同 / 采购（存量数据默认合同）。 */
  @Column({
    type: 'enum',
    enum: ContractType,
    default: ContractType.CONTRACT,
    comment: '合同类型（CONTRACT 合同 / PURCHASE 采购）',
  })
  type!: ContractType;

  /** 甲方（业主）。 */
  @Column({
    type: 'varchar',
    length: 255,
    default: '',
    comment: '甲方（业主）',
  })
  partyA!: string;

  /** 乙方（外协）。 */
  @Column({
    type: 'varchar',
    length: 255,
    default: '',
    comment: '乙方（外协）',
  })
  partyB!: string;

  /** 合同金额（元）。 */
  @Column({
    type: 'decimal',
    precision: 15,
    scale: 2,
    nullable: true,
    comment: '合同金额（元）',
  })
  amount!: string | null;

  /** 签订日期。 */
  @Column({
    name: 'sign_date',
    type: 'date',
    nullable: true,
    comment: '签订日期',
  })
  signDate!: string | null;

  /** 开始日期。 */
  @Column({
    name: 'start_date',
    type: 'date',
    nullable: true,
    comment: '合同开始日期',
  })
  startDate!: string | null;

  /** 结束日期。 */
  @Column({
    name: 'end_date',
    type: 'date',
    nullable: true,
    comment: '合同结束日期',
  })
  endDate!: string | null;

  /** 备注。 */
  @Column({
    type: 'varchar',
    length: 1000,
    default: '',
    comment: '备注',
  })
  description!: string;

  /** 合同附件（删除合同时级联删除）。 */
  @OneToMany(() => ContractAttachment, (attachment) => attachment.contract)
  attachments!: ContractAttachment[];

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
