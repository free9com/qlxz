import { JwtStrategy } from './jwt.strategy';
import { UsersService } from '../users/users.service';
import { UserStatus } from '../users/user.entity';

describe('JwtStrategy', () => {
  let usersService: { findById: jest.Mock; getRoles: jest.Mock };

  beforeEach(() => {
    usersService = { findById: jest.fn(), getRoles: jest.fn() };
  });

  function makeStrategy() {
    return new JwtStrategy(
      { get: () => 'test-secret' } as never,
      usersService as unknown as UsersService,
    );
  }

  it('从 payload 解析出携带角色的用户', async () => {
    usersService.findById.mockResolvedValue({
      id: 1,
      openid: 'openid-1',
      status: UserStatus.ACTIVE,
    });
    usersService.getRoles.mockResolvedValue(['维修班长']);

    const user = await makeStrategy().validate({ sub: 1, openid: 'openid-1' });

    expect(user).toEqual({
      id: 1,
      openid: 'openid-1',
      roles: ['维修班长'],
    });
  });

  it('用户不存在时抛出未授权错误', async () => {
    usersService.findById.mockResolvedValue(null);

    await expect(
      makeStrategy().validate({ sub: 99, openid: 'ghost' }),
    ).rejects.toThrow('用户不存在');
  });

  it('用户非激活态时抛出未授权错误', async () => {
    usersService.findById.mockResolvedValue({
      id: 2,
      openid: 'openid-2',
      status: UserStatus.PENDING,
    });

    await expect(
      makeStrategy().validate({ sub: 2, openid: 'openid-2' }),
    ).rejects.toThrow('用户未激活');
  });
});
