import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/user.entity';

export interface Code2SessionResult {
  openid: string;
  session_key: string;
  unionid?: string;
}

/** 订阅消息模板用途：超时催办 / 每日待办摘要 / 定时工单开工前提醒。 */
export type SubscribeTemplate = 'REMIND' | 'DAILY_SUMMARY' | 'UPCOMING_TASK';

@Injectable()
export class WechatService {
  private readonly logger = new Logger(WechatService.name);
  private accessToken: string | null = null;
  private accessTokenExpiresAt = 0;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  async code2session(code: string): Promise<Code2SessionResult> {
    const appid = this.configService.get<string>('WECHAT_APPID');
    const secret = this.configService.get<string>('WECHAT_SECRET');
    const url =
      `https://api.weixin.qq.com/sns/jscode2session` +
      `?appid=${appid}&secret=${secret}&js_code=${encodeURIComponent(code)}` +
      `&grant_type=authorization_code`;

    const resp = await fetch(url);
    const data = (await resp.json()) as {
      openid?: string;
      session_key?: string;
      unionid?: string;
      errcode?: number;
      errmsg?: string;
    };

    if (data.errcode || !data.openid || !data.session_key) {
      throw new Error(`code2session 失败: ${data.errmsg ?? 'unknown error'}`);
    }

    return {
      openid: data.openid,
      session_key: data.session_key,
      unionid: data.unionid,
    };
  }

  /**
   * 发送订阅消息（T07 催办/每日摘要 + 定时工单开工前提醒）。
   * 尽力而为：未配置模板/无 openid/微信返回错误均降级为 false，不阻断业务。
   */
  async sendSubscribeMessage(
    userId: number,
    template: SubscribeTemplate,
    data: Record<string, unknown>,
  ): Promise<boolean> {
    try {
      const user = await this.usersRepository.findOne({ where: { id: userId } });
      if (!user?.openid) {
        return false;
      }
      const templateId = this.templateIdFor(template);
      if (!templateId) {
        return false;
      }
      const accessToken = await this.getAccessToken();
      if (!accessToken) {
        return false;
      }

      const url =
        `https://api.weixin.qq.com/cgi-bin/message/subscribe/send` +
        `?access_token=${accessToken}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          touser: user.openid,
          template_id: templateId,
          page: 'pages/task-detail/task-detail',
          data,
        }),
      });
      const body = (await resp.json()) as { errcode?: number; errmsg?: string };
      if (body.errcode !== 0) {
        this.logger.warn(`订阅消息发送失败: ${body.errmsg ?? body.errcode}`);
        return false;
      }
      return true;
    } catch (err) {
      this.logger.warn(`订阅消息发送异常: ${String(err)}`);
      return false;
    }
  }

  private templateIdFor(template: SubscribeTemplate): string | null {
    const key =
      template === 'REMIND'
        ? 'WECHAT_TEMPLATE_REMIND'
        : template === 'DAILY_SUMMARY'
          ? 'WECHAT_TEMPLATE_SUMMARY'
          : 'WECHAT_TEMPLATE_UPCOMING';
    return this.configService.get<string>(key) ?? null;
  }

  /** 获取并缓存 access_token（提前 5 分钟过期刷新）。 */
  private async getAccessToken(): Promise<string | null> {
    if (this.accessToken && Date.now() < this.accessTokenExpiresAt) {
      return this.accessToken;
    }
    const appid = this.configService.get<string>('WECHAT_APPID');
    const secret = this.configService.get<string>('WECHAT_SECRET');
    if (!appid || !secret) {
      return null;
    }
    try {
      const url =
        `https://api.weixin.qq.com/cgi-bin/token` +
        `?grant_type=client_credential&appid=${appid}&secret=${secret}`;
      const resp = await fetch(url);
      const data = (await resp.json()) as {
        access_token?: string;
        expires_in?: number;
        errcode?: number;
      };
      if (data.errcode || !data.access_token) {
        return null;
      }
      this.accessToken = data.access_token;
      this.accessTokenExpiresAt =
        Date.now() + ((data.expires_in ?? 7200) - 300) * 1000;
      return this.accessToken;
    } catch (err) {
      this.logger.warn(`获取 access_token 失败: ${String(err)}`);
      return null;
    }
  }
}
