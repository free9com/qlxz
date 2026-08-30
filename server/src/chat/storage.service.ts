import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { assertFileSizeWithinLimit, UploadKind } from './file-limits';

export interface StoredObject {
  /** 对象存储 key（消息/签名/附件据此引用） */
  key: string;
  /** 字节数 */
  size: number;
}

/**
 * 对象存储封装。MVP 用本地磁盘存储（接口与腾讯云 COS 对齐，可平滑替换）。
 * 上传侧统一做大小限制校验（图 ≤10MB、视频 ≤200MB）。
 * 注：T06/T08 可替换为 COS 实现（OBJECT_STORAGE_* 环境变量已预留）。
 */
@Injectable()
export class StorageService {
  private readonly baseDir: string;

  constructor(configService: ConfigService) {
    this.baseDir =
      configService.get<string>('OBJECT_STORAGE_LOCAL_DIR') ??
      path.join(process.cwd(), 'storage');
  }

  /**
   * 保存文件到对象存储并返回 key。
   * @param kind 媒体类型（用于大小限制校验）
   * @param data 文件内容
   * @param ext 扩展名（如 'jpg'、'mp4'）
   */
  async put(kind: UploadKind, data: Buffer, ext: string): Promise<StoredObject> {
    assertFileSizeWithinLimit(kind, data.length);

    const safeExt = (ext || 'bin').replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'bin';
    const key = `${kind.toLowerCase()}/${randomUUID()}.${safeExt}`;
    const absPath = path.join(this.baseDir, key);

    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, data);

    return { key, size: data.length };
  }

  /** 读取对象内容（供下载/渲染）。 */
  async get(key: string): Promise<Buffer> {
    const absPath = path.join(this.baseDir, key);
    return fs.readFile(absPath);
  }

  /**
   * 删除对象。对象已不存在时静默跳过（存储与数据库可能不一致）。
   * @param key 对象存储 key
   */
  async delete(key: string): Promise<void> {
    const absPath = path.join(this.baseDir, key);
    await fs.rm(absPath, { force: true });
  }
}
