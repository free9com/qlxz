import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 流程定义（Warm-Flow 式内核的定义侧）。
 *
 * 一条定义 = 一个可被实例化的流程（编码 + 版本）；节点与跳转落在
 * `flow_nodes` / `flow_skips`，由 `definition_id` 聚合。
 * 引擎只认「已发布且激活」的定义（见 FlowDefinitionService.findPublishedByCode），
 * 未发布或已挂起的定义不会被新实例采用，从而做到「改定义不影响在途工单」。
 */
@Entity('flow_definitions', {
  comment: '流程定义表：审批/签署流程的定义（编码 + 版本 + 发布态）',
})
export class FlowDefinition {
  @PrimaryGeneratedColumn({ comment: '流程定义唯一标识' })
  id!: number;

  /** 流程编码：引擎按编码查找定义，同一编码可并存多个版本。 */
  @Column({
    name: 'flow_code',
    type: 'varchar',
    length: 64,
    comment: '流程编码（引擎按编码查找定义，同一编码可并存多个版本）',
  })
  flowCode!: string;

  @Column({
    name: 'flow_name',
    type: 'varchar',
    length: 100,
    comment: '流程名称',
  })
  flowName!: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: '1',
    comment: '版本号（同一流程编码下可并存多版本，默认 1）',
  })
  version!: string;

  @Column({
    name: 'is_published',
    type: 'boolean',
    default: false,
    comment: '是否已发布（未发布的定义不可用于启动实例）',
  })
  isPublished!: boolean;

  @Column({
    name: 'activity_status',
    type: 'boolean',
    default: true,
    comment: '激活状态（false 挂起 / true 激活；挂起的定义不被新实例采用）',
  })
  activityStatus!: boolean;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '最后更新时间' })
  updatedAt!: Date;
}
