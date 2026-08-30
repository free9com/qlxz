import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Contract } from './contract.entity';

/**
 * 合同附件（扫描件/Word/PDF 等）。与工单证据附件（attachments）分开：
 * 工单附件带时间戳水印、挂在单据段落上，属取证材料；合同附件是普通文档。
 */
@Entity('contract_attachments', { comment: '合同附件表：合同扫描件与相关文档' })
@Index(['contractId'])
export class ContractAttachment {
  @PrimaryGeneratedColumn({ comment: '附件唯一标识' })
  id!: number;

  @Column({ name: 'contract_id', type: 'int', comment: '所属合同 ID（关联 contracts.id）' })
  contractId!: number;

  @ManyToOne(() => Contract, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'contract_id' })
  contract!: Contract;

  @Column({
    name: 'file_name',
    type: 'varchar',
    length: 255,
    comment: '原始文件名',
  })
  fileName!: string;

  @Column({
    name: 'file_size',
    type: 'int',
    unsigned: true,
    comment: '文件大小（字节）',
  })
  fileSize!: number;

  @Column({
    name: 'mime_type',
    type: 'varchar',
    length: 128,
    default: '',
    comment: '文件 MIME 类型',
  })
  mimeType!: string;

  /** 对象存储 key */
  @Column({ type: 'varchar', length: 255, comment: '附件对象存储 key' })
  key!: string;

  @Column({ name: 'uploader_id', type: 'int', comment: '上传人 ID（关联 users.id）' })
  uploaderId!: number;

  @CreateDateColumn({ name: 'created_at', comment: '上传时间' })
  createdAt!: Date;
}
