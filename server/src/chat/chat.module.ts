import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { GroupReadState } from '../domain/group-read-state.entity';
import { Message } from '../domain/message.entity';
import { UsersModule } from '../users/users.module';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';
import { GroupMemberGuard } from './group-member.guard';
import { StorageService } from './storage.service';

/**
 * 聊天服务（T04）：项目群消息收发（轮询）、未读数、检索、
 * 文件上传限制（图 10MB/视频 200MB）、群成员权限校验。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([ChatGroup, GroupMember, GroupReadState, Message]),
    UsersModule,
  ],
  controllers: [ChatController],
  providers: [ChatService, GroupMemberGuard, StorageService],
  exports: [ChatService, StorageService],
})
export class ChatModule {}
