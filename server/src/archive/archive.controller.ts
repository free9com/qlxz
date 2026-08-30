import { Controller, Get, Param, ParseIntPipe, Post, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request, Response } from 'express';
import { ArchiveService } from './archive.service';

/**
 * PDF 归档 HTTP 端点（T08）。
 * - POST /archive/:id 手动触发归档（主要靠完成时自动触发）
 * - GET /archive/:id/download 下载 PDF
 */
@Controller('archive')
@UseGuards(AuthGuard('jwt'))
export class ArchiveController {
  constructor(private readonly archiveService: ArchiveService) {}

  @Post(':id')
  archive(@Param('id', ParseIntPipe) id: number) {
    return this.archiveService.archive(id);
  }

  @Get(':id/download')
  async download(@Param('id', ParseIntPipe) id: number, @Req() _req: Request, @Res() res: Response) {
    const { filename, buffer } = await this.archiveService.getPdf(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(filename)}"`);
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }
}
