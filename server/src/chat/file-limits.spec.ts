import { BadRequestException } from '@nestjs/common';
import {
  assertFileSizeWithinLimit,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
} from './file-limits';

describe('file-limits', () => {
  it('图片 ≤10MB 通过', () => {
    expect(() => assertFileSizeWithinLimit('IMAGE', MAX_IMAGE_BYTES)).not.toThrow();
    expect(() => assertFileSizeWithinLimit('IMAGE', MAX_IMAGE_BYTES - 1)).not.toThrow();
  });

  it('图片 >10MB 被拒', () => {
    expect(() => assertFileSizeWithinLimit('IMAGE', MAX_IMAGE_BYTES + 1)).toThrow(
      BadRequestException,
    );
  });

  it('视频 ≤200MB 通过', () => {
    expect(() => assertFileSizeWithinLimit('VIDEO', MAX_VIDEO_BYTES)).not.toThrow();
  });

  it('视频 >200MB 被拒', () => {
    expect(() => assertFileSizeWithinLimit('VIDEO', MAX_VIDEO_BYTES + 1)).toThrow(
      BadRequestException,
    );
  });

  it('文件（FILE）按图片 10MB 限制兜底', () => {
    expect(() => assertFileSizeWithinLimit('FILE', MAX_IMAGE_BYTES + 1)).toThrow(
      BadRequestException,
    );
  });

  it('非法大小（负数/NaN）被拒', () => {
    expect(() => assertFileSizeWithinLimit('IMAGE', -1)).toThrow(BadRequestException);
    expect(() => assertFileSizeWithinLimit('IMAGE', NaN)).toThrow(BadRequestException);
  });
});
