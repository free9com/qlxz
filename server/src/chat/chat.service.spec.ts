import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ChatService } from './chat.service';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { GroupReadState } from '../domain/group-read-state.entity';
import { Message, MessageType } from '../domain/message.entity';
import { UsersService } from '../users/users.service';

/**
 * 内存版 Repository mock：支持 create/save/findOne + 简化的 createQueryBuilder。
 * queryBuilder 仅覆盖本 service 用到的链式方法（where/andWhere/orderBy/take/
 * select/getRawOne/getMany/getOne），按内存数组过滤。
 */
function inMemoryRepo<T extends { id: number }>(seed: T[]) {
  const rows: T[] = [...seed];
  let nextId = Math.max(0, ...rows.map((r) => r.id)) + 1;

  function makeQueryBuilder() {
    const conds: { field: string; op: string; value: unknown }[] = [];
    let sort: { field: string; dir: 'ASC' | 'DESC' } | null = null;
    let takeCount: number | null = null;
    let selectRaw = false;

    const qb: Record<string, jest.Mock> = {
      where: jest.fn(function (field: string, _v: unknown) {
        conds.push({ field, op: 'eq', value: undefined });
        return this;
      }),
      andWhere: jest.fn(),
      orderBy: jest.fn(),
      take: jest.fn(),
      select: jest.fn(),
      getMany: jest.fn(),
      getOne: jest.fn(),
      getRawOne: jest.fn(),
    };

    // 解析 where/andWhere 的两种形式：
    // 1) ('m.group_id = :groupId', { groupId }) —— 替换参数
    // 2) 无参数简单比较（本测试不涉及）
    const pushCond = (sql: string, params?: Record<string, unknown>) => {
      const m = sql.match(/m\.(\w+)\s*(>=|<=|>|<|!=|=|LIKE)\s*:(\w+)/);
      if (m) {
        const value = params?.[m[3]];
        conds.push({ field: m[1], op: m[2], value });
      } else {
        conds.push({ field: sql, op: 'raw', value: undefined });
      }
    };

    qb.where.mockImplementation(function (sql: string, params?: Record<string, unknown>) {
      pushCond(sql, params);
      return this;
    });
    qb.andWhere.mockImplementation(function (sql: string, params?: Record<string, unknown>) {
      pushCond(sql, params);
      return this;
    });
    qb.orderBy.mockImplementation(function (field: string, dir: 'ASC' | 'DESC') {
      sort = { field: field.replace(/^m\./, ''), dir };
      return this;
    });
    qb.take.mockImplementation(function (n: number) {
      takeCount = n;
      return this;
    });
    qb.select.mockImplementation(function () {
      selectRaw = true;
      return this;
    });

    // 数据库列名（snake_case）→ 实体属性名（camelCase）。
    const toCamel = (s: string): string => s.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());

    const applyFilter = (row: T): boolean => {
      const rec = row as unknown as Record<string, unknown>;
      return conds.every((c) => {
        const field = toCamel(c.field);
        const v = rec[field];
        switch (c.op) {
          case '>':
            return Number(v) > Number(c.value);
          case '<':
            return Number(v) < Number(c.value);
          case '>=':
            return v instanceof Date ? v >= (c.value as Date) : Number(v) >= Number(c.value);
          case '<=':
            return v instanceof Date ? v <= (c.value as Date) : Number(v) <= Number(c.value);
          case '!=':
            return Number(v) !== Number(c.value);
          case '=':
          case 'eq':
            return v === c.value;
          case 'LIKE': {
            const kw = String(c.value).slice(1, -1);
            return String(v ?? '').includes(kw);
          }
          default:
            return true;
        }
      });
    };

    qb.getMany.mockImplementation(async () => {
      let result = rows.filter(applyFilter);
      if (sort) {
        const field = toCamel(sort.field);
        result = [...result].sort((a, b) => {
          const av = (a as unknown as Record<string, unknown>)[field];
          const bv = (b as unknown as Record<string, unknown>)[field];
          const cmp = av instanceof Date ? Number(av) - Number(bv) : Number(av) - Number(bv);
          return sort!.dir === 'ASC' ? cmp : -cmp;
        });
      }
      if (takeCount != null) result = result.slice(0, takeCount);
      return result;
    });

    qb.getOne.mockImplementation(async () => {
      let result = rows.filter(applyFilter);
      if (sort) {
        const field = toCamel(sort.field);
        result = [...result].sort((a, b) => {
          const av = (a as unknown as Record<string, unknown>)[field];
          const bv = (b as unknown as Record<string, unknown>)[field];
          const cmp = av instanceof Date ? Number(av) - Number(bv) : Number(av) - Number(bv);
          return sort!.dir === 'ASC' ? cmp : -cmp;
        });
      }
      return result[0] ?? null;
    });

    qb.getRawOne.mockImplementation(async () => {
      const count = rows.filter(applyFilter).length;
      return selectRaw ? { count: String(count) } : {};
    });

    return qb;
  }

  return {
    rows,
    create: jest.fn((d: Partial<T>) => ({ id: 0, ...d } as T)),
    save: jest.fn(async (e: T) => {
      if (!e.id) e.id = nextId++;
      const idx = rows.findIndex((r) => r.id === e.id);
      if (idx >= 0) rows[idx] = e;
      else rows.push(e);
      return e;
    }),
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      return (
        rows.find((r) =>
          Object.entries(opts.where).every(
            ([k, v]) => (r as unknown as Record<string, unknown>)[k] === v,
          ),
        ) ?? null
      );
    }),
    find: jest.fn(async (opts?: { where?: Record<string, unknown> }) => {
      return rows.filter((r) =>
        Object.entries(opts?.where ?? {}).every(
          ([k, v]) => (r as unknown as Record<string, unknown>)[k] === v,
        ),
      );
    }),
    createQueryBuilder: jest.fn(() => makeQueryBuilder()),
  };
}

describe('ChatService', () => {
  let service: ChatService;

  const groups = inMemoryRepo<ChatGroup>([{ id: 1 } as ChatGroup]);
  const members = inMemoryRepo<GroupMember>([]);
  const readStates = inMemoryRepo<GroupReadState>([]);
  const messages = inMemoryRepo<Message>([]);

  const usersService = {
    hasRole: jest.fn(async (_userId: number, _roleCode: string) => false),
  };

  beforeEach(async () => {
    groups.rows.length = 0;
    groups.rows.push({ id: 1 } as ChatGroup);
    members.rows.length = 0;
    members.rows.push({ id: 1, groupId: 1, userId: 10 } as GroupMember);
    members.rows.push({ id: 2, groupId: 1, userId: 20 } as GroupMember);
    readStates.rows.length = 0;
    messages.rows.length = 0;
    jest.clearAllMocks();
    // 恢复默认实现，避免 mockResolvedValue 在用例间泄漏。
    usersService.hasRole.mockResolvedValue(false);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: getRepositoryToken(ChatGroup), useValue: groups },
        { provide: getRepositoryToken(GroupMember), useValue: members },
        { provide: getRepositoryToken(GroupReadState), useValue: readStates },
        { provide: getRepositoryToken(Message), useValue: messages },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = moduleRef.get(ChatService);
  });

  async function seedMessage(m: Partial<Message> & { groupId: number; senderId: number }): Promise<Message> {
    const msg = messages.create(m);
    return messages.save(msg);
  }

  describe('权限校验', () => {
    it('群成员通过校验', async () => {
      await expect(service.assertMember(1, 10)).resolves.toBeUndefined();
    });

    it('非群成员被拒', async () => {
      await expect(service.assertMember(1, 999)).rejects.toThrow(ForbiddenException);
    });

    it('项目管理员（非本群成员）放行', async () => {
      usersService.hasRole.mockResolvedValue(true);
      await expect(service.assertMember(1, 999)).resolves.toBeUndefined();
    });
  });

  describe('发送消息', () => {
    it('群成员可发文本消息', async () => {
      const msg = await service.sendMessage({
        groupId: 1,
        senderId: 10,
        type: MessageType.TEXT,
        content: 'hello',
      });
      expect(msg.id).toBeGreaterThan(0);
      expect(msg.type).toBe(MessageType.TEXT);
    });

    it('非群成员发消息被拒', async () => {
      await expect(
        service.sendMessage({ groupId: 1, senderId: 999, type: MessageType.TEXT, content: 'x' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('空文本被拒', async () => {
      await expect(
        service.sendMessage({ groupId: 1, senderId: 10, type: MessageType.TEXT, content: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('工单卡片缺关联工单被拒', async () => {
      await expect(
        service.sendMessage({ groupId: 1, senderId: 10, type: MessageType.ORDER_CARD }),
      ).rejects.toThrow(BadRequestException);
    });

    it('媒体消息缺 key 被拒', async () => {
      await expect(
        service.sendMessage({ groupId: 1, senderId: 10, type: MessageType.IMAGE }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('媒体上传', () => {
    it('超限图片被拒（>10MB）', async () => {
      await expect(
        service.sendMedia(
          {
            groupId: 1,
            senderId: 10,
            type: MessageType.IMAGE,
            kind: 'IMAGE',
            data: Buffer.alloc(10 * 1024 * 1024 + 1),
            ext: 'jpg',
          },
          async () => ({ key: 'img/x' }),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('合法图片上传后发送媒体消息', async () => {
      const save = jest.fn(async () => ({ key: 'img/a.jpg' }));
      const msg = await service.sendMedia(
        {
          groupId: 1,
          senderId: 10,
          type: MessageType.IMAGE,
          kind: 'IMAGE',
          data: Buffer.alloc(1024),
          ext: 'jpg',
        },
        save,
      );
      expect(save).toHaveBeenCalled();
      expect(msg.type).toBe(MessageType.IMAGE);
      expect(msg.content).toBe('img/a.jpg');
    });

    it('超限视频被拒（>200MB）', async () => {
      await expect(
        service.sendMedia(
          {
            groupId: 1,
            senderId: 10,
            type: MessageType.VIDEO,
            kind: 'VIDEO',
            data: Buffer.alloc(200 * 1024 * 1024 + 1),
            ext: 'mp4',
          },
          async () => ({ key: 'vid/x' }),
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('未读数', () => {
    it('未读数 = 他人发送且 id > 最后已读 id', async () => {
      await seedMessage({ groupId: 1, senderId: 20, type: MessageType.TEXT, content: 'a' });
      await seedMessage({ groupId: 1, senderId: 20, type: MessageType.TEXT, content: 'b' });
      await seedMessage({ groupId: 1, senderId: 10, type: MessageType.TEXT, content: 'self' });

      await expect(service.unreadCount(1, 10)).resolves.toBe(2);
    });

    it('标记已读后未读清零', async () => {
      await seedMessage({ groupId: 1, senderId: 20, type: MessageType.TEXT, content: 'a' });
      await seedMessage({ groupId: 1, senderId: 20, type: MessageType.TEXT, content: 'b' });
      await service.markRead(1, 10);
      await expect(service.unreadCount(1, 10)).resolves.toBe(0);
    });

    it('非群成员查未读被拒', async () => {
      await expect(service.unreadCount(1, 999)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('检索', () => {
    beforeEach(async () => {
      await seedMessage({ groupId: 1, senderId: 10, type: MessageType.TEXT, content: '设备故障' });
      await seedMessage({ groupId: 1, senderId: 20, type: MessageType.TEXT, content: '维修完成' });
    });

    it('非群成员检索被拒', async () => {
      await expect(
        service.searchMessages(1, 999, { keyword: '设备' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('群成员可检索本群', async () => {
      const result = await service.searchMessages(1, 10, { keyword: '设备' });
      expect(result.length).toBe(1);
      expect(result[0].content).toBe('设备故障');
    });

    it('管理员可跨群检索（非本群成员）', async () => {
      usersService.hasRole.mockResolvedValueOnce(true);
      const result = await service.searchMessages(1, 999, { keyword: '维修' });
      expect(result.length).toBe(1);
      expect(result[0].content).toBe('维修完成');
    });
  });

  describe('群列表', () => {
    it('返回用户加入的群 + 未读数 + 最后消息', async () => {
      groups.rows.push({ id: 2, projectId: 2, name: '项目B' } as ChatGroup);
      members.rows.push({ id: 3, groupId: 2, userId: 10 } as GroupMember);

      await seedMessage({ groupId: 1, senderId: 20, type: MessageType.TEXT, content: '群1消息' });
      await seedMessage({ groupId: 2, senderId: 20, type: MessageType.TEXT, content: '群2消息' });
      await seedMessage({ groupId: 2, senderId: 20, type: MessageType.TEXT, content: '群2消息2' });

      const list = await service.listGroups(10);
      expect(list.length).toBe(2);
      // 群2 有更新消息，排前面
      expect(list[0].groupId).toBe(2);
      expect(list[0].lastMessage?.content).toBe('群2消息2');
      expect(list[0].unread).toBe(2);
      expect(list[1].groupId).toBe(1);
      expect(list[1].unread).toBe(1);
    });

    it('用户无任何群时返回空数组', async () => {
      const list = await service.listGroups(999);
      expect(list).toEqual([]);
    });

    it('管理员返回所有群（含未加入的群）', async () => {
      groups.rows.push({ id: 2, projectId: 2, name: '项目B' } as ChatGroup);
      // 用户 999 未加入任何群，但管理员应能看到全部群。
      usersService.hasRole.mockResolvedValue(true);

      const list = await service.listGroups(999);
      expect(list.map((g) => g.groupId).sort((a, b) => a - b)).toEqual([1, 2]);
    });

    it('管理员：已加入群计未读，未加入群未读为 0', async () => {
      groups.rows.push({ id: 2, projectId: 2, name: '项目B' } as ChatGroup);
      // 用户 10 只加入群 1；两个群各有一条他人消息。
      await seedMessage({ groupId: 1, senderId: 20, type: MessageType.TEXT, content: '群1消息' });
      await seedMessage({ groupId: 2, senderId: 20, type: MessageType.TEXT, content: '群2消息' });
      usersService.hasRole.mockResolvedValue(true);

      const list = await service.listGroups(10);
      const g1 = list.find((g) => g.groupId === 1);
      const g2 = list.find((g) => g.groupId === 2);
      expect(g1?.unread).toBe(1);
      expect(g2?.unread).toBe(0);
    });

    it('普通用户只看到已加入的群', async () => {
      groups.rows.push({ id: 2, projectId: 2, name: '项目B' } as ChatGroup);

      const list = await service.listGroups(10);
      expect(list.map((g) => g.groupId)).toEqual([1]);
    });
  });
});
