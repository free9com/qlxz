import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { ROLES_KEY } from './roles.decorator';

function mockContext(user: { roles: string[] } | undefined) {
  const request = { user };
  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
  return context;
}

describe('RolesGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
  });

  it('未声明角色时放行', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    const guard = new RolesGuard(reflector as unknown as Reflector);

    expect(guard.canActivate(mockContext({ roles: [] }))).toBe(true);
  });

  it('用户具备所需角色时放行', () => {
    reflector.getAllAndOverride.mockReturnValue(['维修班长']);
    const guard = new RolesGuard(reflector as unknown as Reflector);

    expect(guard.canActivate(mockContext({ roles: ['维修班长', '外协员工'] }))).toBe(
      true,
    );
  });

  it('用户不具备所需角色时拒绝', () => {
    reflector.getAllAndOverride.mockReturnValue(['总经理']);
    const guard = new RolesGuard(reflector as unknown as Reflector);

    expect(guard.canActivate(mockContext({ roles: ['外协员工'] }))).toBe(false);
  });

  it('未认证（无 user）时拒绝', () => {
    reflector.getAllAndOverride.mockReturnValue(['维修班长']);
    const guard = new RolesGuard(reflector as unknown as Reflector);

    expect(guard.canActivate(mockContext(undefined))).toBe(false);
  });

  it('正确读取 ROLES_KEY 元数据', () => {
    const guard = new RolesGuard(reflector as unknown as Reflector);
    guard.canActivate(mockContext({ roles: [] }));

    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
      expect.anything(),
      expect.anything(),
    ]);
  });
});
