import { Module } from '@nestjs/common';
import { ScheduleModule as NestScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Task } from '../domain/task.entity';
import { ScheduledTaskTemplate } from '../domain/scheduled-task-template.entity';
import { ScheduledTaskReminder } from '../domain/scheduled-task-reminder.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Role } from '../domain/role.entity';
import { UserRole } from '../domain/user-role.entity';
import { FlowInstance } from '../flow/flow-instance.entity';
import { FlowTask } from '../flow/flow-task.entity';
import { Project } from '../domain/project.entity';
import { Contract } from '../domain/contract.entity';
import { UsersModule } from '../users/users.module';
import { TasksModule } from '../tasks/tasks.module';
import { WechatModule } from '../wechat/wechat.module';
import { ScheduleService } from './schedule.service';
import { NotificationService } from './notification.service';
import { ScheduleController } from './schedule.controller';

/**
 * 定时工单与订阅消息提醒（T07）。
 * - ScheduleService：模板周期生成②任务单 + 按区间批量生成 + 管理员手动生成 + 班长确认派发门禁
 * - NotificationService：24h/48h 超时催办 + 每日待办摘要 + 定时工单开工前提醒
 * ScheduleModule.forRoot() 启用 @Cron 定时任务（进程常驻期间按 cron 生成工单、推送提醒）。
 */
@Module({
  imports: [
    NestScheduleModule.forRoot(),
    TypeOrmModule.forFeature([
      Task,
      ScheduledTaskTemplate,
      ScheduledTaskReminder,
      ChatGroup,
      // 超时催办与每日摘要的载体（T10-10 由 approval_steps 迁入）。
      FlowTask,
      // 催办按角色解析收件人时，要把待办反查回业务单据拿到工作群。
      FlowInstance,
      // 开工前提醒：按群成员 + 角色筛选接收人。
      GroupMember,
      Role,
      UserRole,
      // 定时工单按项目属性兜底（外协单位 / 合同编号）需要读取项目与合同。
      Project,
      Contract,
    ]),
    UsersModule,
    TasksModule,
    WechatModule,
  ],
  controllers: [ScheduleController],
  providers: [ScheduleService, NotificationService],
  exports: [ScheduleService, NotificationService],
})
export class ScheduleModule {}
