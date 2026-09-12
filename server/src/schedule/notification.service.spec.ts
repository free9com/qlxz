import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotificationService,
  UPCOMING_NOTIFY_ROLES,
} from './notification.service';
import { FlowInstance, FlowStatus } from '../flow/flow-instance.entity';
import { FlowTask } from '../flow/flow-task.entity';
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

  const flowTasks = new Map<number, FlowTask>();
  const flowInstances = new Map<number, FlowInstance>();
  const orders = new Map<number, Task>();
  const reminders = new Map<number, ScheduledTaskReminder>();
  const members = new Map<number, GroupMember>();
  const roles = new Map<number, Role>();
  const userRoles = new Map<number, UserRole>();
  let nextId = 1;

  /** 引擎待办表：只按 where 精确匹配过滤（催办扫描读的是 flowStatus）。 */
  const flowTasksRepo = {
    find: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      Array.from(flowTasks.values()).filter((t) =>
        Object.entries(opts.where).every(([k, v]) => (t as unknown as Record<string, unknown>)[k] === v),
      ),
    ),
    save: jest.fn(async (t: FlowTask) => {
      flowTasks.set(t.id, t);
      return t;
    }),
  };
  /** 流程实例：催办据此把待办反查回业务单据，再拿到工作群。 */
  const flowInstancesRepo = {
    findOne: jest.fn(async (opts: { where: { id: number } }) =>
      flowInstances.get(opts.where.id) ?? null,
    ),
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
    flowTasks.clear();
    flowInstances.clear();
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
        { provide: getRepositoryToken(FlowTask), useValue: flowTasksRepo },
        { provide: getRepositoryToken(FlowInstance), useValue: flowInstancesRepo },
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

  /** 一条流程实例（`businessId` 形如 `task:<id>`，催办据此反查所属工作群）。 */
  function seedInstance(id: number, businessId: string): void {
    flowInstances.set(id, { id, businessId } as unknown as FlowInstance);
  }

  /** 一条引擎待办（默认：刚生成、归属用户 10、未催办过）。 */
  function seedFlowTask(overrides: Partial<FlowTask> = {}): FlowTask {
    const t = {
      id: nextId++,
      instanceId: 1,
      definitionId: 1,
      nodeCode: 'N1',
      nodeType: 1,
      permissionFlag: null,
      assigneeId: 10,
      flowStatus: FlowStatus.RUNNING,
      remindCount: 0,
      remindedAt: null,
      createdAt: new Date(),
    } as unknown as FlowTask;
    Object.assign(t, overrides);
    flowTasks.set(t.id, t);
    return t;
  }

  /** 按角色生成的待办（无归属人）——审批链的真实形态，收件人靠角色反查。 */
  function seedRoleBasedFlowTask(
    permissionFlag: string,
    instanceId: number,
    overrides: Partial<FlowTask> = {},
  ): FlowTask {
    return seedFlowTask({
      assigneeId: null,
      permissionFlag,
      instanceId,
      ...overrides,
    });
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
    it('首次催办：待办超时 24h 催一次，remindCount=1', async () => {
      seedFlowTask({ createdAt: new Date(Date.now() - 24 * HOUR) });
      const results = await service.checkReminders(new Date());

      expect(results).toHaveLength(1);
      expect(results[0].recipients).toEqual([10]);
      expect(results[0].taskId).toBe(1);
      expect(results[0].remindCount).toBe(1);
      expect(flowTasks.get(1)!.remindCount).toBe(1);
      expect(flowTasks.get(1)!.remindedAt).not.toBeNull();
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(1);
    });

    it('二次催办：超时 48h 且已催一次，再催第二次（remindCount=2）', async () => {
      seedFlowTask({
        createdAt: new Date(Date.now() - 48 * HOUR),
        remindCount: 1,
        remindedAt: new Date(Date.now() - 24 * HOUR),
      });
      const results = await service.checkReminders(new Date());

      expect(results).toHaveLength(1);
      expect(results[0].remindCount).toBe(2);
      expect(flowTasks.get(1)!.remindCount).toBe(2);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(1);
    });

    it('达到上限后不再催：已催两次', async () => {
      seedFlowTask({
        createdAt: new Date(Date.now() - 72 * HOUR),
        remindCount: 2,
      });
      const results = await service.checkReminders(new Date());
      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });

    it('已办结跳过：非 RUNNING 的待办不催办，未办结的照常催办', async () => {
      seedFlowTask({
        createdAt: new Date(Date.now() - 72 * HOUR),
        assigneeId: 10,
        flowStatus: FlowStatus.COMPLETED,
      });
      seedFlowTask({ createdAt: new Date(Date.now() - 72 * HOUR), assigneeId: 11 });

      const results = await service.checkReminders(new Date());

      expect(results.map((r) => r.recipients)).toEqual([[11]]);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(1);
    });

    it('重复扫描不重复催办（幂等）', async () => {
      seedFlowTask({ createdAt: new Date(Date.now() - 24 * HOUR) });

      const first = await service.checkReminders(new Date());
      const second = await service.checkReminders(new Date());

      expect(first).toHaveLength(1);
      expect(second).toHaveLength(0); // 次数已成 1，第二次的 48h 门槛未到
      expect(flowTasks.get(1)!.remindCount).toBe(1);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(1);
    });

    it('24h 内不催办', async () => {
      seedFlowTask({ createdAt: new Date(Date.now() - 23 * HOUR) });
      const results = await service.checkReminders(new Date());
      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });

    it('48h 内已催第一次，不再催第二次', async () => {
      seedFlowTask({
        createdAt: new Date(Date.now() - 30 * HOUR),
        remindCount: 1,
      });
      const results = await service.checkReminders(new Date());
      expect(results).toHaveLength(0);
    });

    it('既无归属人也无角色的待办跳过，且不计数（催不到人）', async () => {
      seedFlowTask({
        createdAt: new Date(Date.now() - 48 * HOUR),
        assigneeId: null,
        permissionFlag: null,
      });
      const results = await service.checkReminders(new Date());

      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
      // 不计数：等角色补上后仍能催，避免把「催不到人」记成已催。
      expect(flowTasks.get(1)!.remindCount).toBe(0);
    });

    // ---- 按角色解析收件人：审批链的待办没有归属人（「任一持有该角色者办理即可」，
    // 不能按会签一人一条生成待办），所以「推给谁」由催办按业务规则反查。 ----

    it('按角色生成的待办：推给群内持有该角色的全部成员', async () => {
      seedInstance(1, 'task:1');
      seedTask({ id: 1, groupId: 1 });
      seedRole(1, ROLE_CODE.DEPT_MANAGER_SUPERVISING);
      seedMember(1, 101);
      seedMember(1, 102);
      seedMember(1, 103); // 群成员但无该角色 → 不推
      seedUserRole(101, 1);
      seedUserRole(102, 1);
      const flowTask = seedRoleBasedFlowTask(ROLE_CODE.DEPT_MANAGER_SUPERVISING, 1, {
        createdAt: new Date(Date.now() - 24 * HOUR),
      });

      const results = await service.checkReminders(new Date());

      expect(results).toHaveLength(1);
      expect([...results[0].recipients].sort()).toEqual([101, 102]);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(2); // 两人各一条
      // 次数记在**待办**上：一个节点只催一次，不因收件人是多人而提速
      expect(flowTask.remindCount).toBe(1);
    });

    it('多角色待办（会签合并的角色）命中任一角色即推送', async () => {
      seedInstance(1, 'task:1');
      seedTask({ id: 1, groupId: 1 });
      seedRole(1, 'ROLE_A');
      seedRole(2, 'ROLE_B');
      seedMember(1, 201);
      seedMember(1, 202);
      seedUserRole(201, 1);
      seedUserRole(202, 2);
      seedRoleBasedFlowTask('ROLE_A,ROLE_B', 1, {
        createdAt: new Date(Date.now() - 24 * HOUR),
      });

      const results = await service.checkReminders(new Date());

      expect([...results[0].recipients].sort()).toEqual([201, 202]);
    });

    it('角色在群内无人时不催办', async () => {
      seedInstance(1, 'task:1');
      seedTask({ id: 1, groupId: 1 });
      seedRole(1, ROLE_CODE.DEPT_MANAGER_SUPERVISING);
      seedRoleBasedFlowTask(ROLE_CODE.DEPT_MANAGER_SUPERVISING, 1, {
        createdAt: new Date(Date.now() - 24 * HOUR),
      });

      const results = await service.checkReminders(new Date());

      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });

    it('待办找不到对应流程实例/单据时不催办', async () => {
      seedRoleBasedFlowTask(ROLE_CODE.DEPT_MANAGER_SUPERVISING, 999, {
        createdAt: new Date(Date.now() - 24 * HOUR),
      });

      const results = await service.checkReminders(new Date());

      expect(results).toHaveLength(0);
      expect(wechat.sendSubscribeMessage).not.toHaveBeenCalled();
    });
  });

  describe('每日待办摘要', () => {
    it('汇总各处理人的待办并发送摘要', async () => {
      seedFlowTask({ assigneeId: 10 });
      seedFlowTask({ assigneeId: 10 });
      seedFlowTask({ assigneeId: 11 });

      const results = await service.sendDailySummary(new Date());

      const byUser = new Map(results.map((r) => [r.userId, r.pendingApprovals]));
      expect(byUser.get(10)).toBe(2);
      expect(byUser.get(11)).toBe(1);
      expect(wechat.sendSubscribeMessage).toHaveBeenCalledTimes(2);
    });

    it('已办结的待办不计入摘要', async () => {
      seedFlowTask({ assigneeId: 10 });
      seedFlowTask({ assigneeId: 10, flowStatus: FlowStatus.COMPLETED });

      const results = await service.sendDailySummary(new Date());

      expect(results).toEqual([{ userId: 10, pendingApprovals: 1 }]);
    });

    it('按角色生成的待办计入群内持有该角色的全部成员（口径与催办一致）', async () => {
      seedInstance(1, 'task:1');
      seedTask({ id: 1, groupId: 1 });
      seedRole(1, ROLE_CODE.DEPT_MANAGER_SUPERVISING);
      seedMember(1, 101);
      seedMember(1, 102);
      seedUserRole(101, 1);
      seedUserRole(102, 1);
      seedRoleBasedFlowTask(ROLE_CODE.DEPT_MANAGER_SUPERVISING, 1);

      const results = await service.sendDailySummary(new Date());

      const byUser = new Map(results.map((r) => [r.userId, r.pendingApprovals]));
      expect(byUser.get(101)).toBe(1);
      expect(byUser.get(102)).toBe(1);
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

    it('催办 cron 入口调用 checkReminders 并传入当前时间', async () => {
      const spy = jest.spyOn(service, 'checkReminders').mockResolvedValue([]);

      await service.runScheduledReminders();

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toBeInstanceOf(Date);
      spy.mockRestore();
    });

    it('每日摘要 cron 入口调用 sendDailySummary 并传入当前时间', async () => {
      const spy = jest.spyOn(service, 'sendDailySummary').mockResolvedValue([]);

      await service.runScheduledDailySummary();

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toBeInstanceOf(Date);
      spy.mockRestore();
    });
  });
});
