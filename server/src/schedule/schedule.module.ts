import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Task } from '../domain/task.entity';
import { ScheduledTaskTemplate } from '../domain/scheduled-task-template.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { ApprovalStep } from '../domain/approval-step.entity';
import { UsersModule } from '../users/users.module';
import { TasksModule } from '../tasks/tasks.module';
import { WechatModule } from '../wechat/wechat.module';
import { ScheduleService } from './schedule.service';
import { NotificationService } from './notification.service';
import { ScheduleController } from './schedule.controller';

/**
 * 定时工单与订阅消息提醒（T07）。
 * - ScheduleService：模板周期生成②任务单 + 管理员手动生成 + 班长确认派发门禁
 * - NotificationService：24h/48h 超时催办 + 每日待办摘要
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Task,
      ScheduledTaskTemplate,
      ChatGroup,
      ApprovalStep,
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
