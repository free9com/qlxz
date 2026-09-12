import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotificationService,
  UPCOMING_NOTIFY_ROLES,
} from './notification.service';
import { ApprovalStep, ApprovalAction } from '../domain/approval-step.entity';
import {
  ScheduledTaskReminder,
} from '../domain/scheduled-task-reminder.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Role, ROLE_CODE } from '../domain/role.entity';
import { UserRole } from '../domain/user-role.entity';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { WechatService } from '../wechat/wechat.service';

const HOUR = 60 * 60 * 1000;

/** 简化版 where 匹配：支持 TypeORM 的 In() / IsNull() / LessThanOrEqual() 操作符。 */
function matchWhere<T extends object>(rows: T[], where?: Record<string, unknown>): T[] {
  if (!where) return rows;
  return rows.filter((row) =>
    Object.entries(where).every(([k, v]) => {
      const actual = (row as unknown as Record<string, unknown>)[k];
      const op = v as { type?: string; value?: unknown } | null;
      if (op && typeof op === 'object' && typeof op.type === 'string') {
        if (op.type === 'in') return (op.value as unknown[])?.includes(actual);
        if (op.type === 'isNull') return actual === null || actual === undefined;
        if (op.type === 'lessThanOrEqual') {
          return actual != null && new Date(actual as string).getTime() <= new Date(op.value as string).getTime();
        }
      }
      return actual === v;
    }),
  );
}

describe('NotificationService', () => {
  let service: NotificationService;

  const steps = new Map<number, ApprovalStep>();
  const orders = new Map<number, Task>();
  const reminders = new Map<number, ScheduledTaskReminder>();
  const members = new Map<number, GroupMember>();
  const roles = new Map<number, Role>();
  const userRoles = new Map<number, UserRole>();
  let nextId = 1;

  const stepsRepo = {
    find: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      Array.from(steps.values()).filter((s) =>
        Object.entries(opts.where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v),
      ),
    ),
    save: jest.fn(async (s: ApprovalStep) => {
      steps.set(s.id, s);
      return s;
    }),
  };
  const tasksRepo = {
    find: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      Array.from(orders.values()).filter((o) =>
        Object.entries(opts.where).every(([k, v]) => (o as unknown as Record<string, unknown>)[k] === v),
      ),
    ),
    findOne: jest.fn(async (opts: { where: { id: number } }) => orders.get(opts.where.id) ?? null),
  };
  const remindersRepo = {
    find: jest.fn(async (opts?: { where?: Record<string, unknown> }) =>
      matchWhere(Array.from(reminders.values()), opts?.where),
    ),
    save: jest.fn(async (r: ScheduledTaskReminder) => {
      if (!r.id) r.id = nextId++;
      reminders.set(r.id, r);
      return r;
    }),
  };
  const membersRepo = {
    find: jest.fn(async (opts?: { where?: Record<string, unknown> }) =>
      matchWhere(Array.from(members.values()), opts?.where),
    ),
  };
  const rolesRepo = {
    find: jest.fn(async (opts?: { where?: Record<string, unknown> }) =>
      matchWhere(Array.from(roles.values()), opts?.where),
    ),
  };
  const userRolesRepo = {
    find: jest.fn(async (opts?: { where?: Record<string, unknown> }) =>
      matchWhere(Array.from(userRoles.values()), opts?.where),
    ),
  };
  const wechat = {
    sendSubscribeMessage: jest.fn(
      async (
        _userId: number,
        _template: 'REMIND' | 'DAILY_SUMMARY' | 'UPCOMING_TASK',
        _data: Record<string, unknown>,
      ) => true,
    ),
  };

  beforeEach(async () => {
    steps.clear();
    orders.clear();
    reminders.clear();
    members.clear();
    roles.clear();
    userRoles.clear();
    nextId = 1;
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        NotificationService,
        { provide: getRepositoryToken(ApprovalStep), useValue: stepsRepo },
        { provide: getRepositoryToken(Task), useValue: tasksRepo },
        { provide: getRepositoryToken(ScheduledTaskReminder), useValue: remindersRepo },
        { provide: getRepositoryToken(GroupMember), useValue: membersRepo },
        { provide: getRepositoryToken(Role), useValue: rolesRepo },
        { provide: getRepositoryToken(UserRole), useValue: userRolesRepo },
        { provide: WechatService, useValue: wechat },
      ],
    }).compile();

    service = moduleRef.get(NotificationService);
  });

  function seedStep(overrides: Partial<ApprovalStep> = {}): ApprovalStep {
    const s = {
      id: nextId++,
      taskId: 1,
      roleId: 1,
      action: ApprovalAction.PENDING,
      assigneeId: 10,
      remindCount: 0,
      remindedAt: null,
      createdAt: new Date(),
    } as unknown as ApprovalStep;
    Object.assign(s, overrides);
    steps.set(s.id, s);
    return s;
  }

  /** 群成员（groupId 默认 1，见 seedTask）。 */
  function seedMember(groupId: number, userId: number): void {
    const m = { id: nextId++, groupId, userId } as unknown as GroupMember;
    members.set(m.id, m);
  }

  /** 角色（按 ROLE_CODE 顺序分配 id，便于按角色挂 user_roles）。 */
  function seedRole(id: number, code: string): void {
    roles.set(id, { id, code } as unknown as Role);
  }

  function seedUserRole(userId: number, roleId: number): void {
    const ur = { id: nextId++, userId, roleId } as unknown as UserRole;
    userRoles.set(ur.id, ur);
  }

  function seedTask(overrides: Partial<Task> = {}): Task {
    const t = {
      id: nextId++,
      type: TaskType.TASK,
      projectId: 1,
      groupId: 1,
      status: TaskStatus.PENDING_CONFIRM,
      source: 'SCHEDULED',
      taskName: '每周设备保养',
      orderNo: 'T-001',
      plannedStartAt: new Date('2026-09-08T09:00:00Z'),
    } as unknown as Task;
    Object.assign(t, overrides);
    orders.set(t.id, t);
    return t;
  }

  function seedReminder(overrides: Partial<ScheduledTaskReminder> = {}): ScheduledTaskReminder {
    const r = {
      id: nextId++,
      taskId: 1,
      notifyAt: new Date('2026-09-01T09:00:00Z'),
      sentAt: null,
      recipientCount: 0,
      sentCount: 0,
    } as unknown as ScheduledTaskReminder;
    Object.assign(r, overrides);
    reminders.set(r.id, r);
    return r;
  }

  describe('催办（模拟时钟）', () => {
    it('超时 24h 催办一次，remindCount=1', async () => {
      seedStep({ createdAt: new Date(Date.now() - 24 * HOUR) });
      const results = await service.checkReminders(new Date());

      expect(results).toHaveLength(1);
      expect(results[0].assigneeId).toBe(10);
      expect(results[0].remindCount).toBe(1);
      expect(steps.get(1)!.remindCount).toBe(1);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(1);
    });

    it('超时 48h 且已催一次，再催第二次（remindCount=2）', async () => {
      seedStep({
        createdAt: new Date(Date.now() - 48 * HOUR),
        remindCount: 1,
        remindedAt: new Date(Date.now() - 24 * HOUR),
      });
      const results = await service.checkReminders(new Date());

      expect(results).toHaveLength(1);
      expect(results[0].remindCount).toBe(2);
      expect(steps.get(1)!.remindCount).toBe(2);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(1);
    });

    it('已催两次后不再催', async () => {
      seedStep({
        createdAt: new Date(Date.now() - 72 * HOUR),
        remindCount: 2,
      });
      const results = await service.checkReminders(new Date());
      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });

    it('24h 内不催办', async () => {
      seedStep({ createdAt: new Date(Date.now() - 23 * HOUR) });
      const results = await service.checkReminders(new Date());
      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });

    it('48h 内已催第一次，不再催第二次', async () => {
      seedStep({
        createdAt: new Date(Date.now() - 30 * HOUR),
        remindCount: 1,
      });
      const results = await service.checkReminders(new Date());
      expect(results).toHaveLength(0);
    });

    it('无处理人的步骤跳过', async () => {
      seedStep({ createdAt: new Date(Date.now() - 48 * HOUR), assigneeId: null });
      const results = await service.checkReminders(new Date());
      expect(results).toHaveLength(0);
    });
  });

  describe('每日待办摘要', () => {
    it('汇总待审批步骤并发送摘要', async () => {
      seedStep({ assigneeId: 10, taskId: 1 });
      seedStep({ assigneeId: 10, taskId: 2 });
      seedStep({ assigneeId: 11, taskId: 3 });

      const results = await service.sendDailySummary(new Date());

      const byUser = new Map(results.map((r) => [r.userId, r.pendingApprovals]));
      expect(byUser.get(10)).toBe(2);
      expect(byUser.get(11)).toBe(1);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(2);
    });

    it('无待办不发送', async () => {
      const results = await service.sendDailySummary(new Date());
      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });
  });

  describe('定时工单开工前提醒', () => {
    /** 群 1 内：101 维修班长、102 主管部门经理、103 外协负责人、104 无关角色（外协员工）。 */
    function seedGroupWithNotifyRoles(): void {
      seedRole(1, ROLE_CODE.REPAIR_LEADER);
      seedRole(2, ROLE_CODE.DEPT_MANAGER_SUPERVISING);
      seedRole(3, ROLE_CODE.CONTRACTOR_LEADER);
      seedRole(4, ROLE_CODE.OWNER_SITE_REP);
      seedRole(5, ROLE_CODE.SITE_LEADER);
      seedRole(6, ROLE_CODE.PROJECT_ADMIN);
      seedRole(7, ROLE_CODE.CONTRACTOR_WORKER); // 不在提醒角色集合内
      [101, 102, 103, 104, 105, 106, 107].forEach((u) => seedMember(1, u));
      seedUserRole(101, 1);
      seedUserRole(102, 2);
      seedUserRole(103, 3);
      seedUserRole(104, 4);
      seedUserRole(105, 5);
      seedUserRole(106, 6);
      seedUserRole(107, 7); // 外协员工：不应收到开工前提醒
    }

    it('到期提醒推送给群内 6 类角色，无关角色不推送', async () => {
      seedGroupWithNotifyRoles();
      const task = seedTask();
      seedReminder({ taskId: task.id, notifyAt: new Date('2026-09-01T09:00:00Z') });

      const results = await service.sendUpcomingTaskReminders(
        new Date('2026-09-01T10:00:00Z'),
      );

      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        taskId: task.id,
        groupId: 1,
        recipients: 6,
        sent: 6,
      });
      const recipients = wechat.sendSubscribeMessage.mock.calls.map((c) => c[0]);
      expect(recipients.sort()).toEqual([101, 102, 103, 104, 105, 106]);
      expect(recipients).not.toContain(107);
      // 使用开工前提醒的订阅消息模板
      expect(wechat.sendSubscribeMessage.mock.calls[0][1]).toBe('UPCOMING_TASK');
    });

    it('发送后写 sentAt，重复触发不重复推送（幂等）', async () => {
      seedGroupWithNotifyRoles();
      const task = seedTask();
      const reminder = seedReminder({
        taskId: task.id,
        notifyAt: new Date('2026-09-01T09:00:00Z'),
      });

      await service.sendUpcomingTaskReminders(new Date('2026-09-01T10:00:00Z'));
      expect(reminder.sentAt).toEqual(new Date('2026-09-01T10:00:00Z'));
      expect(reminder.recipientCount).toBe(6);
      expect(reminder.sentCount).toBe(6);

      const again = await service.sendUpcomingTaskReminders(new Date('2026-09-02T10:00:00Z'));
      expect(again).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(6);
    });

    it('未到提醒时间不推送', async () => {
      seedGroupWithNotifyRoles();
      const task = seedTask();
      seedReminder({ taskId: task.id, notifyAt: new Date('2026-09-07T09:00:00Z') });

      const results = await service.sendUpcomingTaskReminders(
        new Date('2026-09-01T09:00:00Z'),
      );

      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });

    it('一人多角色只推送一次（按 user_id 去重）', async () => {
      seedRole(1, ROLE_CODE.REPAIR_LEADER);
      seedRole(2, ROLE_CODE.SITE_LEADER);
      seedMember(1, 201);
      seedUserRole(201, 1);
      seedUserRole(201, 2);
      const task = seedTask();
      seedReminder({ taskId: task.id });

      const results = await service.sendUpcomingTaskReminders(
        new Date('2026-09-02T00:00:00Z'),
      );

      expect(results[0].recipients).toBe(1);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(1);
    });

    it('群内无相关角色时标记已发但推送 0 人', async () => {
      seedRole(1, ROLE_CODE.CONTRACTOR_WORKER);
      seedMember(1, 301);
      seedUserRole(301, 1);
      const task = seedTask();
      const reminder = seedReminder({ taskId: task.id });

      const results = await service.sendUpcomingTaskReminders(
        new Date('2026-09-02T00:00:00Z'),
      );

      expect(results[0]).toMatchObject({ recipients: 0, sent: 0 });
      expect(reminder.sentAt).not.toBeNull();
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });

    it('工单已删除时标记已处理，避免反复扫描', async () => {
      const reminder = seedReminder({ taskId: 999 });

      const results = await service.sendUpcomingTaskReminders(
        new Date('2026-09-02T00:00:00Z'),
      );

      expect(results).toHaveLength(0);
      expect(reminder.sentAt).not.toBeNull();
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });

    it('提醒角色集合固定为维修班长/主管部门经理/外协负责人/业主现场代表/现场负责人/项目管理员', () => {
      expect(UPCOMING_NOTIFY_ROLES).toEqual([
        'REPAIR_LEADER',
        'DEPT_MANAGER_SUPERVISING',
        'CONTRACTOR_LEADER',
        'OWNER_SITE_REP',
        'SITE_LEADER',
        'PROJECT_ADMIN',
      ]);
    });
  });

  describe('Cron 入口', () => {
    it('开工前提醒 cron 入口调用 sendUpcomingTaskReminders 并传入当前时间', async () => {
      const spy = jest
        .spyOn(service, 'sendUpcomingTaskReminders')
        .mockResolvedValue([]);

      await service.sendScheduledUpcomingReminders();

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toBeInstanceOf(Date);
      spy.mockRestore();
    });
  });
});
