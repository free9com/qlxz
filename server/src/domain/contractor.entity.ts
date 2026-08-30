import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 公司性质：甲方（业主）/ 乙方（外协单位） */
export enum ContractorSide {
  PARTY_A = 'PARTY_A', // 甲方
  PARTY_B = 'PARTY_B', // 乙方（外协）
}

/**
 * 外协单位（少数固定合作方，由项目管理员在 PC 后台维护）。
 */
@Entity('contractors', { comment: '单位表：甲方（业主）与乙方（外协）合作单位' })
export class Contractor {
  @PrimaryGeneratedColumn({ comment: '单位唯一标识' })
  id!: number;

  @Column({ type: 'varchar', length: 128, comment: '单位名称' })
  name!: string;

  /** 合同编号（供单据"外协单位名称及合同编号"栏位） */
  @Column({
    name: 'contract_no',
    type: 'varchar',
    length: 128,
    default: '',
    comment: '合同编号（用于单据外协单位名称及合同编号栏位）',
  })
  contractNo!: string;

  @Column({
    type: 'varchar',
    length: 255,
    default: '',
    comment: '联系人及联系方式',
  })
  contact!: string;

  /** 公司性质：甲方 / 乙方（外协），存量数据默认乙方 */
  @Column({
    type: 'enum',
    enum: ContractorSide,
    default: ContractorSide.PARTY_B,
    comment: '单位性质（PARTY_A 甲方业主 / PARTY_B 乙方外协）',
  })
  side!: ContractorSide;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
