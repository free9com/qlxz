import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** 单位性质：甲方（业主）/ 乙方（外协单位）。 */
export enum CompanySide {
  PARTY_A = 'PARTY_A', // 甲方
  PARTY_B = 'PARTY_B', // 乙方（外协）
}

/**
 * 单位（原 contractors 表已并入本表）。
 *
 * 少数固定合作方，由项目管理员在 PC 后台维护；用 `side` 区分甲方（业主）与乙方（外协）。
 * 项目（projects）的甲/乙方、工单（tasks）的外协单位均关联本表。
 */
@Entity('companys', { comment: '单位表：甲方（业主）与乙方（外协）合作单位' })
export class Company {
  @PrimaryGeneratedColumn({ comment: '单位唯一标识' })
  id!: number;

  @Column({ type: 'varchar', length: 255, comment: '单位名称' })
  name!: string;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: '单位地址',
  })
  address!: string | null;

  /** 联系人及联系方式（原 contractors.contact 并入此列）。 */
  @Column({
    name: 'contact_person',
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: '联系人及联系方式',
  })
  contactPerson!: string | null;

  /** 联系电话。 */
  @Column({
    name: 'contact_phone',
    type: 'varchar',
    length: 50,
    nullable: true,
    comment: '联系电话',
  })
  contactPhone!: string | null;

  /** 合同编号（供单据"外协单位名称及合同编号"栏位）。 */
  @Column({
    name: 'contract_no',
    type: 'varchar',
    length: 128,
    default: '',
    comment: '合同编号（用于单据外协单位名称及合同编号栏位）',
  })
  contractNo!: string;

  /** 单位性质：甲方 / 乙方（外协），存量数据默认乙方。 */
  @Column({
    type: 'enum',
    enum: CompanySide,
    default: CompanySide.PARTY_B,
    comment: '单位性质（PARTY_A 甲方业主 / PARTY_B 乙方外协）',
  })
  side!: CompanySide;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
