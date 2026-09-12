import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { GroupMemberGuard } from './group-member.guard';
import { ChatService } from './chat.service';

interface MockRequest {
  user?: { id: number; roles: string[] };
  params?: Record<string, string>;
  body?: Record<string, unknown>;
}

function mockContext(request: MockRequest): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('GroupMemberGuard', () => {
  /** 模拟 ChatService.assertMember：userId=1 视为有权限（群成员或管理员），其余抛 Forbidden。 */
  const chatService = {
    assertMember: jest.fn(async (groupId: number, userId: number) => {
      if (userId === 1) {
        return;
      }
      throw new ForbiddenException('非群成员无权访问该群');
    }),
  };

  let guard: GroupMemberGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new GroupMemberGuard(chatService as unknown as ChatService);
  });

  it('未登录（无 user）被拒', async () => {
    await expect(
      guard.canActivate(mockContext({ params: { groupId: '1' } })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('缺少群标识被拒', async () => {
    await expect(
      guard.canActivate(mockContext({ user: { id: 1, roles: [] }, params: {} })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('群 id 非正整数被拒', async () => {
    await expect(
      guard.canActivate(mockContext({ user: { id: 1, roles: [] }, params: { groupId: '0' } })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('有权限用户放行，并传入正确的 groupId 与 userId', async () => {
    await expect(
      guard.canActivate(mockContext({ user: { id: 1, roles: [] }, params: { groupId: '7' } })),
    ).resolves.toBe(true);
    expect(chatService.assertMember).toHaveBeenCalledWith(7, 1);
  });

  it('群 id 可从请求体读取', async () => {
    await expect(
      guard.canActivate(mockContext({ user: { id: 1, roles: [] }, params: {}, body: { groupId: 9 } })),
    ).resolves.toBe(true);
    expect(chatService.assertMember).toHaveBeenCalledWith(9, 1);
  });

  it('无权限用户被拒（assertMember 抛 Forbidden 透传）', async () => {
    await expect(
      guard.canActivate(mockContext({ user: { id: 999, roles: [] }, params: { groupId: '1' } })),
    ).rejects.toThrow(ForbiddenException);
  });

  it('管理员（非群成员）放行：如实委托 assertMember 判定', async () => {
    // 管理员放行逻辑由 ChatService.assertMember 统一处理，守卫只需放行其判定结果。
    const admin = { id: 1, roles: ['PROJECT_ADMIN'] };
    await expect(
      guard.canActivate(mockContext({ user: admin, params: { groupId: '1' } })),
    ).resolves.toBe(true);
  });
});
