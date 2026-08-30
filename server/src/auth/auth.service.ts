import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { WechatService } from '../wechat/wechat.service';
import { UsersService } from '../users/users.service';
import { UserStatus } from '../users/user.entity';
import { verifyPassword } from '../common/password';

export interface LoginResult {
  token: string | null;
  status: UserStatus;
  roles: string[];
  userId: number | null;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly wechatService: WechatService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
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
