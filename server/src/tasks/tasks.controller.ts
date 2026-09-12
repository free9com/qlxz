import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/roles.guard';
import { AttachmentKind } from '../domain/attachment.entity';
import { TasksService } from './tasks.service';
import {
  ApproveTaskDto,
  CreateTaskDto,
  ListMyTasksQueryDto,
  ListTasksQueryDto,
  SignTaskDto,
  SubmitTaskDto,
  UpdateSegmentDto,
  UpsertSegmentDto,
  UploadAttachmentBodyDto,
} from './tasks.dto';

/**
 * 工单 HTTP 端点（T06）。
 * 全部登录（JWT）即可访问；群成员/角色/越权校验在 service 层（接口 + 引擎双重拦截）。
 */
@Controller('tasks')
@UseGuards(AuthGuard('jwt'))
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  private uid(req: Request): number {
    return (req.user as AuthenticatedUser).id;
  }

  /** @面板：当前用户在群内的角色 + 可用操作 + 待办。 */
  @Get('panel')
  getPanel(@Req() req: Request, @Query('groupId', ParseIntPipe) groupId: number) {
    return this.tasksService.getPanel(groupId, this.uid(req));
  }

  /**
   * 「我的」工单：按当前用户收敛（我加入的群 + 我发起的单据）。
   * scope=ACTIVE 活跃工单；scope=HISTORY 已完成工单。
   */
  @Get('mine')
  listMyTasks(@Req() req: Request, @Query() query: ListMyTasksQueryDto) {
    return this.tasksService.listMyTasks(this.uid(req), query.scope ?? 'ACTIVE');
  }

  /** 单据列表（按群/类型/状态过滤）。 */
  @Get()
  listTasks(@Req() req: Request, @Query() query: ListTasksQueryDto) {
    return this.tasksService.listTasks(this.uid(req), {
      groupId: query.groupId,
      type: query.type,
      status: query.status,
    });
  }

  /** 创建单据（草稿）。 */
  @Post()
  createTask(@Req() req: Request, @Body() dto: CreateTaskDto) {
    return this.tasksService.createTask(this.uid(req), dto);
  }

  /** 上传签名图（canvas→PNG）。 */
  @Post('signatures/upload')
  @UseInterceptors(FileInterceptor('file'))
  uploadSignature(@Req() req: Request, @UploadedFile() file: Express.Multer.File) {
    const ext = (file.originalname.split('.').pop() ?? '').toLowerCase();
    return this.tasksService.uploadSignature(this.uid(req), file.buffer, ext);
  }

  /** 单据详情（审批链/签名/分段/附件）。 */
  @Get(':id')
  getDetail(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    return this.tasksService.getDetail(id, this.uid(req));
  }

  /** 提交（进入审批/签署中，回流卡片）。 */
  @Post(':id/submit')
  submit(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() _dto: SubmitTaskDto) {
    return this.tasksService.submitTask(id, this.uid(req));
  }

  /** 审批（通过/驳回）。 */
  @Post(':id/approve')
  approve(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() dto: ApproveTaskDto) {
    return this.tasksService.approveTask(id, this.uid(req), dto);
  }

  /** 撤回（无审批动作前）。 */
  @Post(':id/withdraw')
  withdraw(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    return this.tasksService.withdrawTask(id, this.uid(req));
  }

  /** 签名。 */
  @Post(':id/sign')
  sign(@Req() req: Request, @Param('id', ParseIntPipe) id: number, @Body() dto: SignTaskDto) {
    return this.tasksService.signTask(id, this.uid(req), dto);
  }

  /** 完成签署（角色齐备校验）。 */
  @Post(':id/complete')
  complete(@Req() req: Request, @Param('id', ParseIntPipe) id: number) {
    return this.tasksService.completeSigning(id, this.uid(req));
  }

  /** 单据③：新增/更新自己的段落。 */
  @Post(':id/segments')
  upsertSegment(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertSegmentDto,
  ) {
    return this.tasksService.upsertSegment(id, this.uid(req), dto.content);
  }

  /** 更新段落（越权拒绝）。 */
  @Put('segments/:segmentId')
  updateSegment(
    @Req() req: Request,
    @Param('segmentId', ParseIntPipe) segmentId: number,
    @Body() dto: UpdateSegmentDto,
  ) {
    return this.tasksService.updateSegment(segmentId, this.uid(req), dto.content);
  }

  /** 上传单据附件（图片/录像/盖章件）。 */
  @Post(':id/attachments')
  @UseInterceptors(FileInterceptor('file'))
  uploadAttachment(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UploadAttachmentBodyDto,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const ext = (file.originalname.split('.').pop() ?? '').toLowerCase();
    return this.tasksService.uploadAttachment(
      this.uid(req),
      id,
      body.kind as AttachmentKind,
      file.buffer,
      ext,
      body.segmentId ?? null,
    );
  }
}
