import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Project } from './project.entity';

/**
 * 聊天群。每项目一群，成员 = 该项目外协人员 + 甲方相关人员。
 */
@Entity('chat_groups', { comment: '聊天群表：每项目一群，工单按群隔离' })
export class ChatGroup {
  @PrimaryGeneratedColumn({ comment: '群唯一标识' })
  id!: number;

  @Column({
    name: 'project_id',
    type: 'int',
    unique: true,
    comment: '所属项目 ID（关联 projects.id，一个项目仅一个群）',
  })
  projectId!: number;

  @OneToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({ type: 'varchar', length: 128, default: '', comment: '群名称' })
  name!: string;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
