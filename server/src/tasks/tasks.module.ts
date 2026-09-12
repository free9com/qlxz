import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Task } from '../domain/task.entity';
import { ApprovalStep } from '../domain/approval-step.entity';
import { Signature } from '../domain/signature.entity';
import { TaskSegment } from '../domain/task-segment.entity';
import { Attachment } from '../domain/attachment.entity';
import { Config } from '../domain/config.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Company } from '../domain/company.entity';
import { Project } from '../domain/project.entity';
import { UsersModule } from '../users/users.module';
import { ChatModule } from '../chat/chat.module';
import { ArchiveModule } from '../archive/archive.module';
import { FlowModule } from '../flow/flow.module';
import { TaskEngineService } from './task-engine.service';
import { TasksService } from './tasks.service';
import { WatermarkService } from './watermark.service';
import { TasksController } from './tasks.controller';

/**
 * 工单模块（T03 引擎 + T06 交互层）。
 * - 引擎层：TaskEngineService（状态机/审批链/签名/分段，纯领域）
 * - 交互层：TasksService（@面板/HTTP 编排/附件/卡片回流）+ TasksController
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Task,
      ApprovalStep,
      Signature,
      TaskSegment,
      Attachment,
      Config,
      ChatGroup,
      GroupMember,
      Company,
      Project,
    ]),
    UsersModule,
    ChatModule,
    ArchiveModule,
    // 流程引擎内核（单据①审批已交由引擎驱动）。
    FlowModule,
  ],
  controllers: [TasksController],
  providers: [TaskEngineService, TasksService, WatermarkService],
  exports: [TaskEngineService, TasksService],
})
export class TasksModule {}
