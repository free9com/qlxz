import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'fs';
import * as path from 'path';

/**
 * 中文字体加载（PDF 渲染用）。
 * 样表为中文正式表格，PDF 需内嵌中文字体：
 * - 正文/栏位：仿宋（simfang.ttf）
 * - 标题：黑体（simhei.ttf）
 *
 * 字体路径可经环境变量 PDF_FONT_FANGSONG / PDF_FONT_HEI 覆盖，
 * 默认指向项目 assets/fonts/ 下随代码分发的字体文件（部署 Linux 也可用）。
 */
@Injectable()
export class PdfFontService implements OnModuleInit {
  readonly fangsongPath: string;
  readonly heiPath: string;

  constructor(configService: ConfigService) {
    const defaultDir = path.join(process.cwd(), 'assets', 'fonts');
    this.fangsongPath =
      configService.get<string>('PDF_FONT_FANGSONG') ?? path.join(defaultDir, 'simfang.ttf');
    this.heiPath =
      configService.get<string>('PDF_FONT_HEI') ?? path.join(defaultDir, 'simhei.ttf');
  }

  onModuleInit(): void {
    for (const [name, p] of [
      ['仿宋', this.fangsongPath],
      ['黑体', this.heiPath],
    ] as const) {
      if (!existsSync(p)) {
        // 字体缺失不阻断启动，渲染时再报错（便于部署方尽早发现）。
        // eslint-disable-next-line no-console
        console.warn(`[pdf] 中文字体(${name})不存在: ${p}，PDF 渲染将失败`);
      }
    }
  }
}
