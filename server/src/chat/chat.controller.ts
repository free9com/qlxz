import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/roles.guard';
import { MessageType } from '../domain/message.entity';
import { ChatService } from './chat.service';
import { GroupMemberGuard } from './group-member.guard';
import { StorageService } from './storage.service';
import {
  ListMessagesQueryDto,
  MarkReadDto,
  SearchMessagesQueryDto,
  SendTextMessageDto,
} from './chat.dto';
import { UploadKind } from './file-limits';

/**
 * 聊天服务 HTTP 端点。MVP 采用轮询拉取（after 游标增量）。
 * 所有群操作需登录 + 群成员校验（GroupMemberGuard）。
 */
@Controller('chat')
@UseGuards(AuthGuard('jwt'))
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly storageService: StorageService,
  ) {}

  private uid(req: Request): number {
    return (req.user as AuthenticatedUser).id;
  }

  /** 列出当前用户加入的群（含未读数 + 最后消息）。 */
  @Get('groups')
  listGroups(@Req() req: Request) {
    return this.chatService.listGroups(this.uid(req));
  }

  /** 发送文本/卡片消息。 */
  @Post('messages')
  sendMessage(@Req() req: Request, @Body() dto: SendTextMessageDto) {
    return this.chatService.sendMessage({
      groupId: dto.groupId,
      senderId: this.uid(req),
      type: dto.type,
      content: dto.content ?? null,
      refTaskId: dto.refTaskId ?? null,
      mediaKey: dto.mediaKey ?? null,
    });
  }

  /** 上传媒体文件并发送媒体消息（服务端校验大小限制）。 */
  @Post('messages/media')
  @UseInterceptors(FileInterceptor('file'))
  async sendMedia(
    @Req() req: Request,
    @Body('groupId') groupId: string,
    @Body('type') type: MessageType,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const kind: UploadKind =
      type === MessageType.VIDEO ? 'VIDEO' : type === MessageType.IMAGE ? 'IMAGE' : 'FILE';
    const ext = (file.originalname.split('.').pop() ?? '').toLowerCase();
    return this.chatService.sendMedia(
      {
        groupId: Number(groupId),
        senderId: this.uid(req),
        type,
        kind,
        data: file.buffer,
        ext,
      },
      (k, data, e) => this.storageService.put(k, data, e),
    );
  }

  /** 拉取群消息（after 增量轮询 / before 翻页）。 */
  @Get('groups/:groupId/messages')
  @UseGuards(GroupMemberGuard)
  listMessages(
    @Req() req: Request,
    @Param('groupId', ParseIntPipe) groupId: number,
    @Query() query: ListMessagesQueryDto,
  ) {
    return this.chatService.listMessages(groupId, this.uid(req), {
      after: query.after,
      before: query.before,
      limit: query.limit,
    });
  }

  /** 群未读数。 */
  @Get('groups/:groupId/unread')
  @UseGuards(GroupMemberGuard)
  unreadCount(@Req() req: Request, @Param('groupId', ParseIntPipe) groupId: number) {
    return this.chatService.unreadCount(groupId, this.uid(req));
  }

  /** 标记群已读。 */
  @Post('groups/:groupId/read')
  @UseGuards(GroupMemberGuard)
  markRead(@Req() req: Request, @Param('groupId', ParseIntPipe) groupId: number, @Body() dto: MarkReadDto) {
    return this.chatService.markRead(groupId, this.uid(req), dto.messageId);
  }

  /** 检索本群消息（仅管理员/本群成员）。 */
  @Get('groups/:groupId/search')
  @UseGuards(GroupMemberGuard)
  searchMessages(
    @Req() req: Request,
    @Param('groupId', ParseIntPipe) groupId: number,
    @Query() query: SearchMessagesQueryDto,
  ) {
    return this.chatService.searchMessages(groupId, this.uid(req), {
      keyword: query.keyword ?? '',
      from: query.from,
      to: query.to,
      limit: query.limit,
    });
  }
}
