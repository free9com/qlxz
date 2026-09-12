import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/roles.guard';
import { OrgService, OrgTree } from './org.service';

/**
 * 组织架构端点（小程序「我的 → 组织」）。
 * 登录即可访问：展示的是本单位的部门/成员树，不含敏感字段（无手机号以外的联系方式）。
 */
@Controller('org')
@UseGuards(AuthGuard('jwt'))
export class OrgController {
  constructor(private readonly orgService: OrgService) {}

  /** 所属单位的组织架构：单位信息 + 部门树（含成员）+ 未分配部门人员。 */
  @Get('tree')
  getTree(@Req() req: Request): Promise<OrgTree> {
    return this.orgService.getTree((req.user as AuthenticatedUser).id);
  }
}
