import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Task } from '../domain/task.entity';
import { ApprovalStep } from '../domain/approval-step.entity';
import { Signature } from '../domain/signature.entity';
import { TaskSegment } from '../domain/task-segment.entity';
import { Attachment } from '../domain/attachment.entity';
import { Company } from '../domain/company.entity';
import { Config } from '../domain/config.entity';
import { User } from '../users/user.entity';
import { ChatModule } from '../chat/chat.module';
import { FlowModule } from '../flow/flow.module';
import { PdfFontService } from './pdf-font.service';
import { PdfRendererService } from './pdf-renderer.service';
import { ArchiveService } from './archive.service';
import { ArchiveController } from './archive.controller';

/**
 * PDF 生成与归档模块（T08）。
 * - PdfFontService：中文字体加载
 * - PdfRendererService：四张版式渲染（纯逻辑，无 DB）
 * - ArchiveService：归档编排 + 数据聚合
 * - ArchiveController：下载端点
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Task,
      ApprovalStep,
      Signature,
      TaskSegment,
      Attachment,
      Company,
      Config,
      User,
    ]),
    ChatModule,
    // 审批轨迹改从流程引擎读取（单据①）。
    FlowModule,
  ],
  controllers: [ArchiveController],
  providers: [PdfFontService, PdfRendererService, ArchiveService],
  exports: [ArchiveService],
})
export class ArchiveModule {}
