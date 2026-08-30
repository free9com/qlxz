import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EnvironmentVariables } from './env.validation';

describe('EnvironmentVariables', () => {
  it('接受合法的完整配置', async () => {
    const raw = {
      NODE_ENV: 'development',
      PORT: '3000',
      DB_HOST: 'localhost',
      DB_PORT: '3306',
      DB_USER: 'root',
      DB_PASSWORD: 'secret',
      DB_NAME: 'qlxz',
      REDIS_HOST: 'localhost',
      REDIS_PORT: '6379',
      JWT_SECRET: 'a-very-long-secret-key',
      JWT_EXPIRES_IN: '7d',
      WECHAT_APPID: 'wx1234567890abcdef',
      WECHAT_SECRET: 'wechat-secret',
      OBJECT_STORAGE_ENDPOINT: 'https://cos.example.com',
      OBJECT_STORAGE_BUCKET: 'qlxz',
      OBJECT_STORAGE_REGION: 'ap-guangzhou',
      OBJECT_STORAGE_SECRET_ID: 'ak',
      OBJECT_STORAGE_SECRET_KEY: 'sk',
    };

    const env = plainToInstance(EnvironmentVariables, raw);
    const errors = await validate(env);

    expect(errors).toHaveLength(0);
  });

  it('缺少 JWT_SECRET 时报错', async () => {
    const raw = {
      NODE_ENV: 'development',
      DB_HOST: 'localhost',
      DB_USER: 'root',
      DB_NAME: 'qlxz',
      REDIS_HOST: 'localhost',
      WECHAT_APPID: 'wx1234567890abcdef',
      WECHAT_SECRET: 'wechat-secret',
    };

    const env = plainToInstance(EnvironmentVariables, raw);
    const errors = await validate(env);

    const jwtSecretError = errors.find((e) => e.property === 'JWT_SECRET');
    expect(jwtSecretError).toBeDefined();
  });

  it('缺少微信配置时报错', async () => {
    const raw = {
      JWT_SECRET: 'secret',
      DB_HOST: 'localhost',
      DB_USER: 'root',
      DB_NAME: 'qlxz',
      REDIS_HOST: 'localhost',
    };

    const env = plainToInstance(EnvironmentVariables, raw);
    const errors = await validate(env);

    const properties = errors.map((e) => e.property);
    expect(properties).toEqual(expect.arrayContaining(['WECHAT_APPID', 'WECHAT_SECRET']));
  });

  it('PORT 非法类型时报错', async () => {
    const raw = {
      NODE_ENV: 'development',
      PORT: 'not-a-number',
      JWT_SECRET: 'secret',
      DB_HOST: 'localhost',
      DB_USER: 'root',
      DB_NAME: 'qlxz',
      REDIS_HOST: 'localhost',
      WECHAT_APPID: 'wx1234567890abcdef',
      WECHAT_SECRET: 'wechat-secret',
    };

    const env = plainToInstance(EnvironmentVariables, raw);
    const errors = await validate(env);

    expect(errors.some((e) => e.property === 'PORT')).toBe(true);
  });

  it('无对象存储配置时不报错（可选）', async () => {
    const raw = {
      NODE_ENV: 'development',
      JWT_SECRET: 'secret',
      DB_HOST: 'localhost',
      DB_USER: 'root',
      DB_NAME: 'qlxz',
      REDIS_HOST: 'localhost',
      WECHAT_APPID: 'wx1234567890abcdef',
      WECHAT_SECRET: 'wechat-secret',
    };

    const env = plainToInstance(EnvironmentVariables, raw);
    const errors = await validate(env);

    expect(errors).toHaveLength(0);
  });
});
