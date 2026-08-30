import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 公司。
 */
@Entity('companys', { comment: '公司表：合作公司主体信息' })
export class Company {
  @PrimaryGeneratedColumn({ comment: '公司唯一标识' })
  id!: number;

  @Column({ type: 'varchar', length: 255, comment: '公司名称' })
  name!: string;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: '公司地址',
  })
  address!: string | null;

  /** 联系人 */
  @Column({
    name: 'contact_person',
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: '联系人',
  })
  contactPerson!: string | null;

  /** 联系电话 */
  @Column({
    name: 'contact_phone',
    type: 'varchar',
    length: 50,
    nullable: true,
    comment: '联系电话',
  })
  contactPhone!: string | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
