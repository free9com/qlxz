import { BadRequestException } from '@nestjs/common';

/** 文件上传限制（SPEC §3）：图片 ≤10MB、视频 ≤200MB。 */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

/** 可上传媒体类型（消息图片/视频/文件）。 */
export type UploadKind = 'IMAGE' | 'VIDEO' | 'FILE';

/**
 * 校验上传文件大小是否超限。
 * - IMAGE → ≤10MB；VIDEO → ≤200MB；FILE → 与图片同限（10MB，MVP 兜底）。
 * 超限抛 BadRequestException（HTTP 400），由 AllExceptionsFilter 统一格式化。
 */
export function assertFileSizeWithinLimit(kind: UploadKind, sizeBytes: number): void {
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0) {
    throw new BadRequestException('非法的文件大小');
  }
  const limit = kind === 'VIDEO' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (sizeBytes > limit) {
    const limitMb = Math.round(limit / (1024 * 1024));
    throw new BadRequestException(
      `文件超限：${kind === 'VIDEO' ? '视频' : '文件'}大小不能超过 ${limitMb}MB`,
    );
  }
}
