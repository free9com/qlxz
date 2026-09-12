import { plainToInstance, Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min, validateSync } from 'class-validator';

export class EnvironmentVariables {
  @IsOptional()
  @IsString()
  NODE_ENV?: string;

  /**
   * 调试登录开关（跳过微信 code2session 直接按 userId/phone 签发 token）。
   * 默认：非生产环境开启、生产关闭；生产环境确需调试时显式设为 true。
   */
  @IsOptional()
  @IsString()
  DEV_LOGIN_ENABLED?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  PORT?: number;

  @IsString()
  @IsNotEmpty()
  DB_HOST!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  DB_PORT?: number;

  @IsString()
  @IsNotEmpty()
  DB_USER!: string;

  @IsOptional()
  @IsString()
  DB_PASSWORD?: string;

  @IsString()
  @IsNotEmpty()
  DB_NAME!: string;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  REDIS_PORT?: number;

  @IsString()
  @IsNotEmpty()
  JWT_SECRET!: string;

  @IsOptional()
  @IsString()
  JWT_EXPIRES_IN?: string;

  @IsString()
  @IsNotEmpty()
  WECHAT_APPID!: string;

  @IsString()
  @IsNotEmpty()
  WECHAT_SECRET!: string;

  /** 订阅消息模板 ID（催办/每日摘要/定时工单开工前提醒；缺失则降级不发送）。 */
  @IsOptional()
  @IsString()
  WECHAT_TEMPLATE_REMIND?: string;

  @IsOptional()
  @IsString()
  WECHAT_TEMPLATE_SUMMARY?: string;

  @IsOptional()
  @IsString()
  WECHAT_TEMPLATE_UPCOMING?: string;

  @IsOptional()
  @IsString()
  OBJECT_STORAGE_ENDPOINT?: string;

  @IsOptional()
  @IsString()
  OBJECT_STORAGE_BUCKET?: string;

  @IsOptional()
  @IsString()
  OBJECT_STORAGE_REGION?: string;

  @IsOptional()
  @IsString()
  OBJECT_STORAGE_SECRET_ID?: string;

  @IsOptional()
  @IsString()
  OBJECT_STORAGE_SECRET_KEY?: string;
}

/**
 * ConfigModule 的 validate 钩子：校验并转换原始 process.env。
 */
export function validate(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const messages = errors
      .map((e) => Object.values(e.constraints ?? {}).join('; '))
      .join(' | ');
    throw new Error(`环境变量校验失败: ${messages}`);
  }

  return validated;
}
