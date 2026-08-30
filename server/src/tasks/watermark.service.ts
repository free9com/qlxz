import { Injectable, Logger } from '@nestjs/common';

/**
 * 图片时间戳水印（取证防篡改，SPEC §5.1③）。
 * 对 JPEG/PNG 图片叠加"拍摄时间戳"文字水印到右下角。
 * 录像逐帧水印成本高，MVP 不做逐帧，改由上传时记录时间戳元数据防篡改（见 Attachment）。
 *
 * 依赖 sharp；若 sharp 不可用或处理失败，降级返回原图（watermarked=false），
 * 不影响主流程（取证水印为增强项，PDF 归档 T08 仍可补）。
 */
@Injectable()
export class WatermarkService {
  private readonly logger = new Logger(WatermarkService.name);
  private sharpFactory: typeof import('sharp').default | null = null;

  constructor() {
    // 延迟加载 sharp，避免环境缺失时启动失败。
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      this.sharpFactory = require('sharp');
    } catch {
      this.sharpFactory = null;
    }
  }

  /**
   * 为图片叠加时间戳水印。
   * @returns 加水印后的图片 buffer；失败时返回原始 buffer。
   */
  async watermarkImage(data: Buffer, timestamp: Date): Promise<Buffer> {
    if (!this.sharpFactory) {
      return data;
    }
    try {
      const sharp = this.sharpFactory;
      const label = this.formatTimestamp(timestamp);
      const meta = await sharp(data).metadata();
      const width = meta.width ?? 800;

      // 水印字号按图宽自适应（宽度的 4%，最小 16，最大 64）。
      const fontSize = Math.max(16, Math.min(64, Math.round(width * 0.04)));
      const svg = this.buildSvg(label, fontSize);

      return await sharp(data)
        .composite([{ input: Buffer.from(svg), gravity: 'southeast' }])
        .toBuffer();
    } catch (err) {
      this.logger.warn(`图片水印处理失败，降级返回原图：${err instanceof Error ? err.message : err}`);
      return data;
    }
  }

  private formatTimestamp(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
      d.getMinutes(),
    )}:${pad(d.getSeconds())}`;
  }

  private buildSvg(label: string, fontSize: number): string {
    const width = Math.max(label.length * fontSize * 0.6 + 24, 120);
    const height = fontSize + 20;
    return [
      `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">`,
      `<rect width="100%" height="100%" fill="rgba(0,0,0,0.45)"/>`,
      `<text x="50%" y="50%" font-size="${fontSize}" fill="white"`,
      ` font-family="sans-serif" text-anchor="middle" dominant-baseline="middle">${label}</text>`,
      `</svg>`,
    ].join('');
  }
}
