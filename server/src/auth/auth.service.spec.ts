import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { WechatService } from '../wechat/wechat.service';
import { UsersService } from '../users/users.service';
import { UserStatus } from '../users/user.entity';
import { hashPassword } from '../common/password';

describe('AuthService', () => {
  let authService: AuthService;
  let wechatService: { code2session: jest.Mock };
  let usersService: {
    findByOpenid: jest.Mock;
    create: jest.Mock;
    getRoles: jest.Mock;
    findByUsername: jest.Mock;
  };

  beforeEach(async () => {
    wechatService = { code2session: jest.fn() };
    usersService = {
      findByOpenid: jest.fn(),
      create: jest.fn(),
      getRoles: jest.fn(),
      findByUsername: jest.fn(),
    };
    const jwtService = { signAsync: jest.fn().mockResolvedValue('signed-token') };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: WechatService, useValue: wechatService },
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    authService = moduleRef.get(AuthService);
  });

  describe('login', () => {
    it('已绑定用户登录成功，返回 token 与角色列表', async () => {
      wechatService.code2session.mockResolvedValue({ openid: 'openid-1', session_key: 'sk' });
      usersService.findByOpenid.mockResolvedValue({
        id: 1,
        openid: 'openid-1',
        status: UserStatus.ACTIVE,
      });
      usersService.getRoles.mockResolvedValue(['维修班长', '项目管理员']);

      const result = await authService.login('wx-code');

      expect(result).toEqual({
        token: 'signed-token',
        status: UserStatus.ACTIVE,
        roles: ['维修班长', '项目管理员'],
        userId: 1,
      });
    });

    it('首次登录（未绑定）返回待激活态，不签发 token', async () => {
      wechatService.code2session.mockResolvedValue({ openid: 'new-openid', session_key: 'sk' });
      usersService.findByOpenid.mockResolvedValue(null);
      usersService.create.mockResolvedValue({
        id: 2,
        openid: 'new-openid',
        status: UserStatus.PENDING,
      });

      const result = await authService.login('wx-code');

      expect(result).toEqual({
        token: null,
        status: UserStatus.PENDING,
        roles: [],
        userId: 2,
      });
      expect(usersService.create).toHaveBeenCalledWith({ openid: 'new-openid' });
    });

    it('微信 code2session 失败时抛出未授权错误', async () => {
      wechatService.code2session.mockRejectedValue(new Error('invalid code'));

      await expect(authService.login('bad-code')).rejects.toThrow('invalid code');
    });
  });

  describe('passwordLogin', () => {
    it('账号密码正确时返回 token 与角色', async () => {
      usersService.findByUsername.mockResolvedValue({
        id: 1,
        openid: '',
        username: 'admin',
        passwordHash: hashPassword('admin123'),
        status: UserStatus.ACTIVE,
      });
      usersService.getRoles.mockResolvedValue(['PROJECT_ADMIN']);

      const result = await authService.passwordLogin('admin', 'admin123');

      expect(result.token).toBe('signed-token');
      expect(result.status).toBe(UserStatus.ACTIVE);
      expect(result.roles).toEqual(['PROJECT_ADMIN']);
    });

    it('密码错误抛出未授权', async () => {
      usersService.findByUsername.mockResolvedValue({
        id: 1,
        openid: '',
        username: 'admin',
        passwordHash: hashPassword('admin123'),
        status: UserStatus.ACTIVE,
      });

      await expect(authService.passwordLogin('admin', 'wrong')).rejects.toThrow('账号或密码错误');
    });

    it('账号不存在抛出未授权', async () => {
      usersService.findByUsername.mockResolvedValue(null);

      await expect(authService.passwordLogin('nobody', 'x')).rejects.toThrow('账号或密码错误');
    });

    it('账号未激活时不签发 token', async () => {
      usersService.findByUsername.mockResolvedValue({
        id: 3,
        openid: '',
        username: 'disabled',
        passwordHash: hashPassword('admin123'),
        status: UserStatus.DISABLED,
      });

      const result = await authService.passwordLogin('disabled', 'admin123');

      expect(result.token).toBeNull();
      expect(result.status).toBe(UserStatus.DISABLED);
    });
  });
});
