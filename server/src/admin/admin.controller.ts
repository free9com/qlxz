import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type multer from 'multer';
import { AuthGuard } from '@nestjs/passport';
import { Request, Response } from 'express';
import type { Readable } from 'stream';
import { MAX_IMAGE_BYTES } from '../chat/file-limits';
import { AuthenticatedUser } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ROLE_CODE } from '../domain/role.entity';
import { UserStatus } from '../users/user.entity';
import { TaskStatus, TaskType } from '../domain/task.entity';
import {
  AddGroupMemberDto,
  CreateRoleDto,
  CreateUserDto,
  ListAdminTasksQueryDto,
  UpdateConfigDto,
  UpdateRoleDto,
  UpdateUserDto,
  UpsertContractDto,
  UpsertCompanyDto,
  UpsertMachineryRequestDto,
  UpsertProjectDto,
} from './admin.dto';
import { AdminService } from './admin.service';
import { AdminExcelService } from './admin.excel.service';
import { FlowDefinitionService } from '../flow/flow-definition.service';
import {
  CreateFlowDefinitionDto,
  UpdateFlowDefinitionDto,
} from '../flow/flow-definition.dto';

/** 经理级及以上角色（可访问台账/审批）。 */
const MANAGER_ROLES = [
  ROLE_CODE.PROJECT_ADMIN,
  ROLE_CODE.DEPT_MANAGER_SUPERVISING,
  ROLE_CODE.DEPT_MANAGER_CONTRACT,
  ROLE_CODE.VP_SUPERVISING,
  ROLE_CODE.VP_CONTRACT,
  ROLE_CODE.DIVISION_LEADER,
  ROLE_CODE.GENERAL_MANAGER,
];

/**
 * 合同附件上传选项。
 * - `limits.fileSize`：传输层直接拦截超限文件，避免「先完整缓冲进内存再校验」。
 * - `defParamCharset`：busboy 默认按 latin1 解析 multipart 文件名，中文会乱码，
 *   必须显式指定 utf8。multer 2.x 支持该选项，但 @types/multer 尚未声明，故需断言。
 */
const CONTRACT_ATTACHMENT_UPLOAD = {
  limits: { fileSize: MAX_IMAGE_BYTES },
  defParamCharset: 'utf8',
} as multer.Options;

/** 给前端访问 Excel 的 Content-Disposition。 */
function attachment(res: Response, filename: string): void {
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${encodeURIComponent(filename)}"`,
  );
}

function streamXlsx(buf: Buffer): StreamableFile {
  const stream = require('stream') as typeof import('stream');
  const readable = stream.Readable.from(buf) as unknown as Readable;
  return new StreamableFile(readable);
}

/**
 * PC 管理后台端点（T09 + T10 Excel 导入导出）。
 * 管理类接口仅项目管理员；台账对经理级及以上开放；
 * Excel 导出/导入仅项目管理员（避免误操作业务表）。
 */
@Controller('admin')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly excelService: AdminExcelService,
    private readonly flowDefinitions: FlowDefinitionService,
  ) {}

  private uid(req: Request): number {
    return (req.user as AuthenticatedUser).id;
  }

  // ---------------------------------------------------------------- 用户

  @Get('users')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listUsers(@Query('status') status?: UserStatus) {
    return this.adminService.listUsers(status);
  }

  @Get('users/pending')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listPendingUsers() {
    return this.adminService.listPendingUsers();
  }

  @Post('users')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  createUser(@Body() dto: CreateUserDto) {
    return this.adminService.createUser(dto);
  }

  @Patch('users/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  updateUser(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto) {
    return this.adminService.updateUser(id, dto);
  }

  // ---------------------------------------------------------------- 角色

  @Get('roles')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listRoles() {
    return this.adminService.listRoles();
  }

  @Post('roles')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  createRole(@Body() dto: CreateRoleDto) {
    return this.adminService.createRole(dto);
  }

  @Put('roles/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  updateRole(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRoleDto) {
    return this.adminService.updateRole(id, dto);
  }

  /** 删除角色（连带解除该角色的人员授权）。 */
  @Delete('roles/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  deleteRole(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.deleteRole(id);
  }

  // ---------------------------------------------------------------- 单位（甲方/乙方）

  @Get('companies')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listCompanies() {
    return this.adminService.listCompanies();
  }

  @Post('companies')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  createCompany(@Body() dto: UpsertCompanyDto) {
    return this.adminService.createCompany(dto);
  }

  @Put('companies/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  updateCompany(@Param('id', ParseIntPipe) id: number, @Body() dto: UpsertCompanyDto) {
    return this.adminService.updateCompany(id, dto);
  }

  @Delete('companies/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  deleteCompany(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.deleteCompany(id);
  }

  // ---------------------------------------------------------------- 机械使用申请

  /** 机械使用申请台账（可按项目过滤）。 */
  @Get('machinery-requests')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listMachineryRequests(@Query('projectId') projectId?: string) {
    return this.adminService.listMachineryRequests(
      projectId ? Number(projectId) : undefined,
    );
  }

  @Post('machinery-requests')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  createMachineryRequest(@Body() dto: UpsertMachineryRequestDto) {
    return this.adminService.createMachineryRequest(dto);
  }

  @Put('machinery-requests/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  updateMachineryRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertMachineryRequestDto,
  ) {
    return this.adminService.updateMachineryRequest(id, dto);
  }

  @Delete('machinery-requests/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  deleteMachineryRequest(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.deleteMachineryRequest(id);
  }

  // ---------------------------------------------------------------- 合同

  @Get('contracts')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listContracts() {
    return this.adminService.listContracts();
  }

  @Post('contracts')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  createContract(@Body() dto: UpsertContractDto) {
    return this.adminService.createContract(dto);
  }

  @Put('contracts/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  updateContract(@Param('id', ParseIntPipe) id: number, @Body() dto: UpsertContractDto) {
    return this.adminService.updateContract(id, dto);
  }

  @Delete('contracts/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  deleteContract(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.deleteContract(id);
  }

  // ---------------------------------------------------------------- 合同附件

  /** 合同附件列表。 */
  @Get('contracts/:id/attachments')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listContractAttachments(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.listContractAttachments(id);
  }

  /** 上传合同附件（multipart/form-data，字段 file）。 */
  @Post('contracts/:id/attachments')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  @UseInterceptors(FileInterceptor('file', CONTRACT_ATTACHMENT_UPLOAD))
  uploadContractAttachment(
    @Req() req: Request,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('请选择要上传的文件');
    return this.adminService.uploadContractAttachment(id, this.uid(req), file);
  }

  /** 下载合同附件。 */
  @Get('contracts/attachments/:attachmentId/download')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  async downloadContractAttachment(
    @Param('attachmentId', ParseIntPipe) attachmentId: number,
    @Res() res: Response,
  ): Promise<void> {
    const { fileName, mimeType, buffer } = await this.adminService.getContractAttachment(
      attachmentId,
    );
    res.setHeader('Content-Type', mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(fileName)}"`,
    );
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }

  /** 删除合同附件。 */
  @Delete('contracts/attachments/:attachmentId')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  deleteContractAttachment(@Param('attachmentId', ParseIntPipe) attachmentId: number) {
    return this.adminService.deleteContractAttachment(attachmentId);
  }

  // ---------------------------------------------------------------- 项目

  @Get('projects')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listProjects() {
    return this.adminService.listProjects();
  }

  @Post('projects')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  createProject(@Body() dto: UpsertProjectDto) {
    return this.adminService.createProject(dto);
  }

  @Put('projects/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  updateProject(@Param('id', ParseIntPipe) id: number, @Body() dto: UpsertProjectDto) {
    return this.adminService.updateProject(id, dto);
  }

  @Delete('projects/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  deleteProject(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.deleteProject(id);
  }

  // ---------------------------------------------------------------- 群成员

  @Get('groups/:groupId/members')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listGroupMembers(@Param('groupId', ParseIntPipe) groupId: number) {
    return this.adminService.listGroupMembers(groupId);
  }

  @Post('groups/:groupId/members')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  addGroupMember(@Param('groupId', ParseIntPipe) groupId: number, @Body() dto: AddGroupMemberDto) {
    return this.adminService.addGroupMember(groupId, dto.userId);
  }

  @Delete('groups/:groupId/members/:userId')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  removeGroupMember(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.adminService.removeGroupMember(groupId, userId);
  }

  // ---------------------------------------------------------------- 配置

  @Get('configs')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listConfigs() {
    return this.adminService.listConfigs();
  }

  @Put('configs')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  upsertConfig(@Body() dto: UpdateConfigDto) {
    return this.adminService.upsertConfig(dto);
  }

  // ---------------------------------------------------------------- 台账（经理级及以上）

  @Get('tasks')
  @Roles(...MANAGER_ROLES)
  listTasks(@Query() query: ListAdminTasksQueryDto) {
    return this.adminService.listTasks(query);
  }

  // ---------------------------------------------------------------- 流程定义（T10-03）

  @Get('flow-definitions')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  listFlowDefinitions() {
    return this.flowDefinitions.list();
  }

  @Get('flow-definitions/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  getFlowDefinition(@Param('id', ParseIntPipe) id: number) {
    return this.flowDefinitions.findOne(id);
  }

  @Post('flow-definitions')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  createFlowDefinition(@Body() dto: CreateFlowDefinitionDto) {
    return this.flowDefinitions.create(dto);
  }

  /** 更新定义元信息并整体替换节点与跳转。 */
  @Put('flow-definitions/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  updateFlowDefinition(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFlowDefinitionDto,
  ) {
    return this.flowDefinitions.update(id, dto);
  }

  @Post('flow-definitions/:id/publish')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  publishFlowDefinition(@Param('id', ParseIntPipe) id: number) {
    return this.flowDefinitions.publish(id);
  }

  @Delete('flow-definitions/:id')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  deleteFlowDefinition(@Param('id', ParseIntPipe) id: number) {
    return this.flowDefinitions.remove(id);
  }

  // ---------------------------------------------------------------- Excel 导出

  @Get('users/export')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  async exportUsers(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const buf = await this.excelService.exportUsers();
    attachment(res, 'users.xlsx');
    return streamXlsx(buf);
  }

  @Get('roles/export')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  async exportRoles(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const buf = await this.excelService.exportRoles();
    attachment(res, 'roles.xlsx');
    return streamXlsx(buf);
  }

  @Get('companies/export')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  async exportCompanies(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const buf = await this.excelService.exportCompanies();
    attachment(res, 'companies.xlsx');
    return streamXlsx(buf);
  }

  @Get('projects/export')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  async exportProjects(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const buf = await this.excelService.exportProjects();
    attachment(res, 'projects.xlsx');
    return streamXlsx(buf);
  }

  @Get('group-members/export')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  async exportGroupMembers(
    @Query('groupId') groupId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const buf = await this.excelService.exportGroupMembers(
      groupId ? Number(groupId) : undefined,
    );
    attachment(res, 'group-members.xlsx');
    return streamXlsx(buf);
  }

  @Get('configs/export')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  async exportConfigs(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const buf = await this.excelService.exportConfigs();
    attachment(res, 'configs.xlsx');
    return streamXlsx(buf);
  }

  @Get('templates/export')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  async exportTemplates(
    @Query('projectId') projectId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const buf = await this.excelService.exportTemplates(
      projectId ? Number(projectId) : undefined,
    );
    attachment(res, 'templates.xlsx');
    return streamXlsx(buf);
  }

  @Get('tasks/export')
  @Roles(...MANAGER_ROLES)
  async exportTasks(
    @Query() query: ListAdminTasksQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const buf = await this.excelService.exportTasks(query);
    attachment(res, 'tasks.xlsx');
    return streamXlsx(buf);
  }

  // ---------------------------------------------------------------- Excel 导入

  @Post('users/import')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  async importUsers(@UploadedFile() file: Express.Multer.File) {
    return this.excelService.importUsers(file.buffer);
  }

  @Post('companies/import')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  async importCompanies(@UploadedFile() file: Express.Multer.File) {
    return this.excelService.importCompanies(file.buffer);
  }

  @Post('projects/import')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  async importProjects(@UploadedFile() file: Express.Multer.File) {
    return this.excelService.importProjects(file.buffer);
  }

  @Post('group-members/import')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  async importGroupMembers(@UploadedFile() file: Express.Multer.File) {
    return this.excelService.importGroupMembers(file.buffer);
  }

  @Post('configs/import')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  async importConfigs(@UploadedFile() file: Express.Multer.File) {
    return this.excelService.importConfigs(file.buffer);
  }

  @Post('templates/import')
  @Roles(ROLE_CODE.PROJECT_ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  async importTemplates(@UploadedFile() file: Express.Multer.File) {
    return this.excelService.importTemplates(file.buffer);
  }
}
