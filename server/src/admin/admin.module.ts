import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatModule } from '../chat/chat.module';
import { User } from '../users/user.entity';
import { Role } from '../domain/role.entity';
import { UserRole } from '../domain/user-role.entity';
import { Project } from '../domain/project.entity';
import { Contractor } from '../domain/contractor.entity';
import { Contract } from '../domain/contract.entity';
import { ContractAttachment } from '../domain/contract-attachment.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Config } from '../domain/config.entity';
import { Task } from '../domain/task.entity';
import { ScheduledTaskTemplate } from '../domain/scheduled-task-template.entity';
import { Position } from '../domain/position.entity';
import { Department } from '../domain/department.entity';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminExcelService } from './admin.excel.service';

@Module({
  imports: [
    // 复用聊天模块的 StorageService（对象存储读写）。
    ChatModule,
    TypeOrmModule.forFeature([
      User,
      Role,
      UserRole,
      Project,
      Contractor,
      Contract,
      ContractAttachment,
      ChatGroup,
      GroupMember,
      Config,
      Task,
      ScheduledTaskTemplate,
      Position,
      Department,
    ]),
  ],
  controllers: [AdminController],
  providers: [AdminService, AdminExcelService],
  exports: [AdminService, AdminExcelService],
})
export class AdminModule {}
