import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ChatService } from './chat.service';
import { AuthenticatedUser } from '../auth/roles.guard';

/**
 * 群成员权限守卫：校验当前登录用户是否为群成员（非成员读写被拒）。
 * 项目管理员拥有所有群权限，由 ChatService.assertMember 统一放行。
 * 依赖 JwtStrategy 已把用户注入 request.user；群 id 取自路由参数 `groupId`
 * 或请求体 `groupId`。
 */
@Injectable()
export class GroupMemberGuard implements CanActivate {
  constructor(private readonly chatService: ChatService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser; params: Record<string, string>; body?: Record<string, unknown> }>();

    const user = request.user;
    if (!user) {
      throw new ForbiddenException('未登录');
    }

    const groupIdRaw = request.params['groupId'] ?? request.body?.['groupId'];
    const groupId = Number(groupIdRaw);
    if (!Number.isInteger(groupId) || groupId <= 0) {
      throw new ForbiddenException('缺少群标识');
    }

    await this.chatService.assertMember(groupId, user.id);
    return true;
  }
}
