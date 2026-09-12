import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { GroupReadState } from '../domain/group-read-state.entity';
import { Message, MessageType } from '../domain/message.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { UsersService } from '../users/users.service';
import { assertFileSizeWithinLimit, UploadKind } from './file-limits';

export interface SendMessageInput {
  groupId: number;
  senderId: number;
  type: MessageType;
  content?: string | null;
  refTaskId?: number | null;
  /** 媒体消息：对象存储 key（上传后回填） */
  mediaKey?: string | null;
}

export interface ListMessagesInput {
  /** 游标：仅返回 id > after 的消息（增量轮询） */
  after?: number;
  /** 向前翻页：仅返回 id < before 的消息，按 id 倒序，最多 limit 条 */
  before?: number;
  limit?: number;
}

export interface SearchMessagesInput {
  keyword: string;
  from?: Date;
  to?: Date;
  limit?: number;
}

export interface SendMediaInput {
  groupId: number;
  senderId: number;
  type: MessageType;
  kind: UploadKind;
  data: Buffer;
  ext: string;
}

/** 群列表项：群基本信息 + 未读数 + 最后一条消息（供小程序群列表页）。 */
export interface GroupSummary {
  groupId: number;
  name: string;
  projectId: number;
  unread: number;
  lastMessage: Message | null;
}

/** 消息发送限制：文本 ≤ 2000 字符。 */
export const MAX_TEXT_LENGTH = 2000;

/** 媒体消息类型（对应需上传文件的消息类型）。 */
const MEDIA_TYPES: ReadonlySet<MessageType> = new Set([
  MessageType.IMAGE,
  MessageType.VIDEO,
  MessageType.FILE,
]);

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatGroup)
    private readonly groupsRepository: Repository<ChatGroup>,
    @InjectRepository(GroupMember)
    private readonly membersRepository: Repository<GroupMember>,
    @InjectRepository(GroupReadState)
    private readonly readStatesRepository: Repository<GroupReadState>,
    @InjectRepository(Message)
    private readonly messagesRepository: Repository<Message>,
    private readonly usersService: UsersService,
  ) {}

  // ---------------------------------------------------------------- 权限

  /** 校验用户是否为群成员，非成员抛 Forbidden。项目管理员拥有所有群权限，直接放行。 */
  async assertMember(groupId: number, userId: number): Promise<void> {
    if (await this.isAdmin(userId)) {
      return;
    }
    const member = await this.membersRepository.findOne({
      where: { groupId, userId },
    });
    if (!member) {
      throw new ForbiddenException('非群成员无权访问该群');
    }
  }

  /** 校验群存在。 */
  private async mustGetGroup(groupId: number): Promise<ChatGroup> {
    const group = await this.groupsRepository.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('群不存在');
    }
    return group;
  }

  /** 用户是否为项目管理员（可跨群检索 / 拥有所有群权限）。 */
  async isAdmin(userId: number): Promise<boolean> {
    return this.usersService.hasRole(userId, ROLE_CODE.PROJECT_ADMIN);
  }

  // ---------------------------------------------------------------- 发送

  /** 发送文本/卡片消息（媒体消息走 sendMedia，需先上传校验大小）。 */
  async sendMessage(input: SendMessageInput): Promise<Message> {
    await this.mustGetGroup(input.groupId);
    await this.assertMember(input.groupId, input.senderId);

    if (input.type === MessageType.TEXT) {
      if (!input.content || input.content.length === 0) {
        throw new BadRequestException('文本消息内容不能为空');
      }
      if (input.content.length > MAX_TEXT_LENGTH) {
        throw new BadRequestException(`文本消息长度不能超过 ${MAX_TEXT_LENGTH} 字符`);
      }
    } else if (input.type === MessageType.ORDER_CARD) {
      if (!input.refTaskId) {
        throw new BadRequestException('工单卡片消息必须关联工单');
      }
    } else if (MEDIA_TYPES.has(input.type)) {
      if (!input.mediaKey) {
        throw new BadRequestException('媒体消息必须携带文件 key（先经上传接口）');
      }
    }

    const message = this.messagesRepository.create({
      groupId: input.groupId,
      senderId: input.senderId,
      type: input.type,
      content: input.content ?? null,
      refTaskId: input.refTaskId ?? null,
    });
    return this.messagesRepository.save(message);
  }

  /**
   * 上传媒体并发送媒体消息（先校验大小限制，再落库）。
   * @param saveObject 由 StorageService.put 提供，解耦存储实现。
   */
  async sendMedia(
    input: SendMediaInput,
    saveObject: (kind: UploadKind, data: Buffer, ext: string) => Promise<{ key: string }>,
  ): Promise<Message> {
    await this.mustGetGroup(input.groupId);
    await this.assertMember(input.groupId, input.senderId);
    assertFileSizeWithinLimit(input.kind, input.data.length);

    const { key } = await saveObject(input.kind, input.data, input.ext);
    return this.sendMessage({
      groupId: input.groupId,
      senderId: input.senderId,
      type: input.type,
      content: key,
      mediaKey: key,
    });
  }

  // ---------------------------------------------------------------- 拉取

  /**
   * 拉取消息：
   * - 传 after：返回 id > after 的增量（升序），供轮询；
   * - 传 before：返回 id < before 的最近 limit 条（倒序），供翻页；
   * - 均不传：返回最近 limit 条（倒序）。
   */
  async listMessages(groupId: number, userId: number, input: ListMessagesInput): Promise<Message[]> {
    await this.assertMember(groupId, userId);
    const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);

    const qb = this.messagesRepository
      .createQueryBuilder('m')
      .where('m.group_id = :groupId', { groupId });

    if (input.after != null) {
      qb.andWhere('m.id > :after', { after: input.after }).orderBy('m.id', 'ASC');
    } else if (input.before != null) {
      qb.andWhere('m.id < :before', { before: input.before }).orderBy('m.id', 'DESC');
    } else {
      qb.orderBy('m.id', 'DESC');
    }

    return qb.take(limit).getMany();
  }

  // ---------------------------------------------------------------- 未读数

  /** 获取用户在群内的未读数：群内消息 id > 最后已读 id 的数量（不含自己发的）。 */
  async unreadCount(groupId: number, userId: number): Promise<number> {
    await this.assertMember(groupId, userId);
    return this.countUnread(groupId, userId);
  }

  /** 未读数计算，不含权限校验；供已完成鉴权的内部流程复用（避免逐群重复鉴权）。 */
  private async countUnread(groupId: number, userId: number): Promise<number> {
    const state = await this.getReadState(groupId, userId);
    const lastReadId = state?.lastReadMessageId ?? 0;

    const row = await this.messagesRepository
      .createQueryBuilder('m')
      .where('m.group_id = :groupId', { groupId })
      .andWhere('m.id > :lastReadId', { lastReadId })
      .andWhere('m.sender_id != :userId', { userId })
      .select('COUNT(*)', 'count')
      .getRawOne<{ count: string }>();

    return Number(row?.count ?? 0);
  }

  /** 标记群已读：将最后已读 id 推进到指定消息 id（缺省推进到最新）。 */
  async markRead(groupId: number, userId: number, messageId?: number): Promise<void> {
    await this.assertMember(groupId, userId);

    let targetId = messageId ?? 0;
    if (targetId === 0) {
      const latest = await this.messagesRepository
        .createQueryBuilder('m')
        .where('m.group_id = :groupId', { groupId })
        .orderBy('m.id', 'DESC')
        .getOne();
      targetId = latest?.id ?? 0;
    }

    const state = await this.getReadState(groupId, userId);
    if (state) {
      if (targetId > state.lastReadMessageId) {
        state.lastReadMessageId = targetId;
        await this.readStatesRepository.save(state);
      }
    } else {
      const created = this.readStatesRepository.create({
        groupId,
        userId,
        lastReadMessageId: targetId,
      });
      await this.readStatesRepository.save(created);
    }
  }

  // ---------------------------------------------------------------- 检索

  /**
   * 检索本群消息：仅管理员与本群成员可查（SPEC §3）。
   * 管理员可跨群检索；普通用户仅限本群。支持关键字 + 时间范围。
   */
  async searchMessages(groupId: number, userId: number, input: SearchMessagesInput): Promise<Message[]> {
    if (await this.isAdmin(userId)) {
      await this.mustGetGroup(groupId);
    } else {
      await this.assertMember(groupId, userId);
    }

    const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
    const qb = this.messagesRepository
      .createQueryBuilder('m')
      .where('m.group_id = :groupId', { groupId });

    if (input.keyword && input.keyword.length > 0) {
      qb.andWhere('m.content LIKE :kw', { kw: `%${input.keyword}%` });
    }
    if (input.from) {
      qb.andWhere('m.created_at >= :from', { from: input.from });
    }
    if (input.to) {
      qb.andWhere('m.created_at <= :to', { to: input.to });
    }

    return qb.orderBy('m.id', 'DESC').take(limit).getMany();
  }

  // ---------------------------------------------------------------- 群列表

  /** 列出当前用户加入的群（管理员返回所有群），按最后一条消息时间倒序。 */
  async listGroups(userId: number): Promise<GroupSummary[]> {
    const memberships = await this.membersRepository.find({
      where: { userId },
      order: { id: 'ASC' },
    });
    const joinedGroupIds = new Set(memberships.map((m) => m.groupId));

    let groupIds: number[];
    if (await this.isAdmin(userId)) {
      const allGroups = await this.groupsRepository.find({ order: { id: 'ASC' } });
      groupIds = allGroups.map((g) => g.id);
    } else {
      groupIds = memberships.map((m) => m.groupId);
    }

    const summaries: GroupSummary[] = [];
    for (const groupId of groupIds) {
      const group = await this.groupsRepository.findOne({ where: { id: groupId } });
      if (!group) {
        continue;
      }
      const lastMessage = await this.messagesRepository
        .createQueryBuilder('m')
        .where('m.group_id = :groupId', { groupId: group.id })
        .orderBy('m.id', 'DESC')
        .getOne();
      // groupIds 已按权限过滤，此处无需再逐群鉴权。
      // 管理员看到的未加入群没有已读记录，未读数无意义，统一按 0 处理。
      const unread = joinedGroupIds.has(group.id)
        ? await this.countUnread(group.id, userId)
        : 0;

      summaries.push({
        groupId: group.id,
        name: group.name,
        projectId: group.projectId,
        unread,
        lastMessage,
      });
    }

    // 按最后消息倒序（消息 id 单调递增，等价于时间倒序；无消息的群排最后）。
    summaries.sort((a, b) => (b.lastMessage?.id ?? 0) - (a.lastMessage?.id ?? 0));

    return summaries;
  }

  // ---------------------------------------------------------------- 内部工具

  private getReadState(groupId: number, userId: number): Promise<GroupReadState | null> {
    return this.readStatesRepository.findOne({ where: { groupId, userId } });
  }
}
