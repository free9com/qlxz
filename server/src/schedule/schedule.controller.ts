import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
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
  GenerateTemplateDto,
  GenerateTemplateRangeDto,
  ListScheduledTasksQueryDto,
  ListTemplatesQueryDto,
  UpdateTemplateDto,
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

  /** 更新定时模板（项目管理员）。 */
  @Patch('templates/:id')
  updateTemplate(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTemplateDto,
  ) {
    return this.scheduleService.updateTemplate(this.uid(req), id, dto);
  }

  /** 删除定时模板（项目管理员）。 */
  @Delete('templates/:id')
  deleteTemplate(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    return this.scheduleService.deleteTemplate(this.uid(req), id);
  }

  /** 列出某项目的定时工单（已生成 + 按模板周期推算的计划生成）。 */
  @Get('tasks')
  listScheduledTasks(@Query() query: ListScheduledTasksQueryDto) {
    return this.scheduleService.listScheduledTasks(query.projectId);
  }

  /** 从指定模板生成单个定时工单（项目管理员，可指定生成时间）。 */
  @Post('templates/:id/generate')
  generateTemplateNow(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GenerateTemplateDto,
  ) {
    return this.scheduleService.generateTemplateNow(this.uid(req), id, { at: dto.at });
  }

  /**
   * 按模板批量生成定时工单（项目管理员）：
   * 生成「开始时间 → 结束时间」区间内按周期推出的每一期，并为每期写入开工前提醒。
   * 起止缺省取模板的开始/完成时间；重复提交按「模板 + 计划开工时间」幂等跳过。
   */
  @Post('templates/:id/generate-range')
  generateTemplateRange(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GenerateTemplateRangeDto,
  ) {
    return this.scheduleService.generateTemplateRange(this.uid(req), id, {
      from: dto.from,
      until: dto.until,
      notifyLeadDays: dto.notifyLeadDays,
    });
  }

  /** 项目管理员手动生成免费工单（待班长确认）。groupId 可选，指定则工单归属该群。 */
  @Post('tasks/manual')
  generateManual(@Req() req: Request, @Body() dto: GenerateManualDto) {
    return this.scheduleService.generateManual(
      this.uid(req),
      dto.projectId ?? null,
      {
        taskName: dto.taskName,
        taskCategory: dto.taskCategory,
        taskContent: dto.taskContent,
      },
      dto.groupId,
    );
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

  /** 手动触发定时工单开工前提醒（默认每天 09:00 自动执行）。 */
  @Post('run/upcoming-reminders')
  runUpcomingReminders() {
    return this.notificationService.sendUpcomingTaskReminders(new Date());
  }
}
