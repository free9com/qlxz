import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

/**
 * 密码哈希工具（PC 后台登录）。
 * 使用 Node 内置 scrypt（盐 + 哈希，格式 `salt:hash`），零外部依赖。
 */
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

/** 生成密码哈希（格式 `salt_hex:hash_hex`）。 */
export function hashPassword(plain: string): string {
  const salt = randomBytes(SALT_LENGTH).toString('hex');
  const hash = scryptSync(plain, salt, KEY_LENGTH).toString('hex');
  return `${salt}:${hash}`;
}

/** 校验明文密码是否匹配已存哈希。 */
export function verifyPassword(plain: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) {
    return false;
  }
  try {
    const computed = scryptSync(plain, salt, KEY_LENGTH);
    const expected = Buffer.from(hash, 'hex');
    if (computed.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(computed, expected);
  } catch {
    return false;
  }
}
