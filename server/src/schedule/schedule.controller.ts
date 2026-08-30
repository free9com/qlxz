import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/roles.guard';
import { ScheduleService } from './schedule.service';
import { NotificationService } from './notification.service';
import {
  CreateTemplateDto,
  GenerateManualDto,
  ListTemplatesQueryDto,
} from './schedule.dto';

/**
 * 定时工单与提醒端点（T07）。
 * 全部登录（JWT）即可访问；角色校验（项目管理员/维修班长）在 service 层。
 * 手动触发 run/* 端点用于运维与验收演示（生产由调度器驱动，本 MVP 亦暴露手动入口）。
 */
@Controller('schedule')
@UseGuards(AuthGuard('jwt'))
export class ScheduleController {
  constructor(
    private readonly scheduleService: ScheduleService,
    private readonly notificationService: NotificationService,
  ) {}

  private uid(req: Request): number {
    return (req.user as AuthenticatedUser).id;
  }

  /** 创建定时工单模板。 */
  @Post('templates')
  createTemplate(@Req() req: Request, @Body() dto: CreateTemplateDto) {
    return this.scheduleService.createTemplate(this.uid(req), dto);
  }

  /** 列出某项目的定时模板。 */
  @Get('templates')
  listTemplates(@Req() req: Request, @Query() query: ListTemplatesQueryDto) {
    return this.scheduleService.listTemplates(this.uid(req), query.projectId);
  }

  /** 项目管理员手动生成免费工单（待班长确认）。 */
  @Post('tasks/manual')
  generateManual(@Req() req: Request, @Body() dto: GenerateManualDto) {
    return this.scheduleService.generateManual(this.uid(req), dto.projectId, {
      taskName: dto.taskName,
      taskCategory: dto.taskCategory,
      taskContent: dto.taskContent,
    });
  }

  /** 维修班长确认并正式派发（PENDING_CONFIRM → IN_PROGRESS）。 */
  @Post('tasks/:id/confirm')
  confirmTask(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    return this.scheduleService.confirmTask(id, this.uid(req));
  }

  /** 手动触发定时工单生成（按周期到期模板）。 */
  @Post('run/generate')
  runGenerate() {
    return this.scheduleService.generateFromTemplates(new Date());
  }

  /** 手动触发超时催办（24h/48h）。 */
  @Post('run/reminders')
  runReminders() {
    return this.notificationService.checkReminders(new Date());
  }

  /** 手动触发每日待办摘要。 */
  @Post('run/summary')
  runSummary() {
    return this.notificationService.sendDailySummary(new Date());
  }
}
