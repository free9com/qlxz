import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 角色定义。角色 key 见 ROLE_CODE，一人可多角色、一角色可多人（经 UserRole 关联）。
 */
export const ROLE_CODE = {
  REPAIR_LEADER: 'REPAIR_LEADER', // 维修班长
  DEPT_MANAGER_SUPERVISING: 'DEPT_MANAGER_SUPERVISING', // 主管部门经理（使用部门意见）
  DEPT_MANAGER_CONTRACT: 'DEPT_MANAGER_CONTRACT', // 合同管理部门经理（实施部门意见）
  VP_SUPERVISING: 'VP_SUPERVISING', // 主管部门副总
  VP_CONTRACT: 'VP_CONTRACT', // 合同管理部门副总
  DIVISION_LEADER: 'DIVISION_LEADER', // 分管领导
  GENERAL_MANAGER: 'GENERAL_MANAGER', // 总经理
  CONTRACTOR_WORKER: 'CONTRACTOR_WORKER', // 外协员工
  CONTRACTOR_LEADER: 'CONTRACTOR_LEADER', // 外协负责人
  OWNER_SITE_REP: 'OWNER_SITE_REP', // 业主现场代表
  SITE_LEADER: 'SITE_LEADER', // 现场负责人
  PROJECT_ADMIN: 'PROJECT_ADMIN', // 项目管理员
} as const;

export type RoleCode = (typeof ROLE_CODE)[keyof typeof ROLE_CODE];

@Entity('roles', { comment: '角色表：系统预置角色定义（审批流按角色编码判定）' })
export class Role {
  @PrimaryGeneratedColumn({ comment: '角色唯一标识' })
  id!: number;

  /** 角色编码（稳定标识，供 @Roles 装饰器与审批流判定使用） */
  @Column({
    type: 'varchar',
    length: 64,
    unique: true,
    comment: '角色编码（稳定标识，供权限装饰器和审批流判定使用）',
  })
  code!: string;

  /** 角色中文名 */
  @Column({ type: 'varchar', length: 64, comment: '角色中文名' })
  name!: string;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
