import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { WechatService } from '../wechat/wechat.service';
import { UsersService, DevUserItem } from '../users/users.service';
import { UserStatus } from '../users/user.entity';
import { verifyPassword } from '../common/password';

export interface LoginResult {
  token: string | null;
  status: UserStatus;
  roles: string[];
  userId: number | null;
  /** 姓名（调试登录返回，便于前端展示当前模拟身份）。 */
  name?: string;
}

/** 调试登录的定位条件：userId / openid / phone 三选一。 */
export interface DevLoginQuery {
  userId?: number;
  openid?: string;
  phone?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly wechatService: WechatService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(code: string): Promise<LoginResult> {
    let openid: string;
    try {
      const session = await this.wechatService.code2session(code);
      openid = session.openid;
    } catch (err) {
      throw new UnauthorizedException(
        err instanceof Error ? err.message : '微信登录失败',
      );
    }

    let user = await this.usersService.findByOpenid(openid);
    if (!user) {
      user = await this.usersService.create({ openid });
      return { token: null, status: UserStatus.PENDING, roles: [], userId: user.id };
    }

    if (user.status !== UserStatus.ACTIVE) {
      return { token: null, status: user.status, roles: [], userId: user.id };
    }

    const token = await this.jwtService.signAsync({
      sub: user.id,
      openid: user.openid,
    });
    const roles = await this.usersService.getRoles(user.id);
    return { token, status: UserStatus.ACTIVE, roles, userId: user.id };
  }

  /**
   * 调试用模拟登录：按 userId / openid / phone 直接签发该用户的 token，
   * 跳过微信 code2session——开发者工具里 wx.login 永远只对应一个 openid，
   * 想用一台机器测多个身份时用它。仅非生产环境可用（见 assertDevLoginEnabled）。
   */
  async devLogin(query: DevLoginQuery): Promise<LoginResult> {
    this.assertDevLoginEnabled();

    let user = null;
    if (query.userId != null) {
      user = await this.usersService.findById(query.userId);
    } else if (query.openid) {
      user = await this.usersService.findByOpenid(query.openid);
    } else if (query.phone) {
      user = await this.usersService.findByPhone(query.phone);
    }
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    // 状态语义与真实登录保持一致：非 ACTIVE 不签发 token。
    if (user.status !== UserStatus.ACTIVE) {
      return { token: null, status: user.status, roles: [], userId: user.id, name: user.name };
    }

    const token = await this.jwtService.signAsync({
      sub: user.id,
      openid: user.openid,
    });
    const roles = await this.usersService.getRoles(user.id);
    return { token, status: UserStatus.ACTIVE, roles, userId: user.id, name: user.name };
  }

  /** 调试用：搜索可模拟登录的用户（不含敏感字段）。 */
  async devListUsers(keyword: string): Promise<DevUserItem[]> {
    this.assertDevLoginEnabled();
    return this.usersService.searchForDev(keyword);
  }

  /** 调试登录默认只在非生产环境开放，生产需显式 DEV_LOGIN_ENABLED=true。 */
  private assertDevLoginEnabled(): void {
    const flag = this.configService.get<string>('DEV_LOGIN_ENABLED');
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    if (flag === 'false' || (flag !== 'true' && isProd)) {
      throw new NotFoundException();
    }
  }

  /** PC 后台账号密码登录（项目管理员/经理级等后台用户）。 */
  async passwordLogin(username: string, password: string): Promise<LoginResult> {
    const user = await this.usersService.findByUsername(username);
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('账号或密码错误');
    }
    if (user.status !== UserStatus.ACTIVE) {
      return { token: null, status: user.status, roles: [], userId: user.id };
    }
    if (!verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('账号或密码错误');
    }

    const token = await this.jwtService.signAsync({
      sub: user.id,
      openid: user.openid,
    });
    const roles = await this.usersService.getRoles(user.id);
    return { token, status: UserStatus.ACTIVE, roles, userId: user.id };
  }
}
