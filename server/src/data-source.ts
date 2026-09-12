import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import { User } from './users/user.entity';
import { Role } from './domain/role.entity';
import { UserRole } from './domain/user-role.entity';
import { Project } from './domain/project.entity';

import { ChatGroup } from './domain/chat-group.entity';
import { GroupMember } from './domain/group-member.entity';
import { GroupReadState } from './domain/group-read-state.entity';
import { Message } from './domain/message.entity';
import { Task } from './domain/task.entity';
import { TaskSegment } from './domain/task-segment.entity';
import { ApprovalStep } from './domain/approval-step.entity';
import { Signature } from './domain/signature.entity';
import { Attachment } from './domain/attachment.entity';
import { ScheduledTaskTemplate } from './domain/scheduled-task-template.entity';
import { ScheduledTaskReminder } from './domain/scheduled-task-reminder.entity';
import { Config } from './domain/config.entity';
import { MachineryRequest } from './domain/machinery-request.entity';
import { FlowDefinition } from './flow/flow-definition.entity';
import { FlowNode } from './flow/flow-node.entity';
import { FlowSkip } from './flow/flow-skip.entity';
import { FlowInstance } from './flow/flow-instance.entity';
import { FlowTask } from './flow/flow-task.entity';
import { FlowHisTask } from './flow/flow-his-task.entity';
import { Position } from './domain/position.entity';
import { Department } from './domain/department.entity';
import { Company } from './domain/company.entity';
import { Contract } from './domain/contract.entity';
import { ContractAttachment } from './domain/contract-attachment.entity';

loadEnv();

/**
 * TypeORM 数据源，供 CLI 迁移命令（typeorm migration:run/revert/generate）使用。
 * 运行时由 AppModule 的 TypeOrmModule.forRootAsync 注入配置，两者字段需保持一致。
 */
export default new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 3306),
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME,
  entities: [
    User,
    Role,
    UserRole,
    Project,
    Contract,
    ContractAttachment,
    ChatGroup,
    GroupMember,
    GroupReadState,
    Message,
    Task,
    TaskSegment,
    ApprovalStep,
    Signature,
    Attachment,
    ScheduledTaskTemplate,
    ScheduledTaskReminder,
    Config,
    MachineryRequest,
    FlowDefinition,
    FlowNode,
    FlowSkip,
    FlowInstance,
    FlowTask,
    FlowHisTask,
    Position,
    Department,
    Company,
  ],
  migrations: ['src/migrations/*.ts'],
  migrationsTableName: 'typeorm_migrations',
  charset: 'utf8mb4',
});
