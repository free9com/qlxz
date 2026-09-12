import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from './role.entity';
import { UserRole } from './user-role.entity';
import { Project } from './project.entity';
import { Contract } from './contract.entity';
import { ContractAttachment } from './contract-attachment.entity';
import { ChatGroup } from './chat-group.entity';
import { GroupMember } from './group-member.entity';
import { GroupReadState } from './group-read-state.entity';
import { Message } from './message.entity';
import { Task } from './task.entity';
import { TaskSegment } from './task-segment.entity';
import { ApprovalStep } from './approval-step.entity';
import { Signature } from './signature.entity';
import { Attachment } from './attachment.entity';
import { ScheduledTaskTemplate } from './scheduled-task-template.entity';
import { ScheduledTaskReminder } from './scheduled-task-reminder.entity';
import { Config } from './config.entity';
import { Position } from './position.entity';
import { Department } from './department.entity';
import { Company } from './company.entity';

/**
 * 领域实体统一注册模块。所有实体经 TypeOrmModule.forFeature 注册，
 * 供各业务模块（工单引擎、聊天、台账等）注入 Repository 使用。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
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
      Position,
      Department,
      Company,
    ]),
  ],
  exports: [TypeOrmModule],
})
export class DomainModule {}
