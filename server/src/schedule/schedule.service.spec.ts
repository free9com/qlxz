import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ScheduleService } from './schedule.service';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { ScheduledTaskTemplate, ScheduleCycle } from '../domain/scheduled-task-template.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { TaskEngineService } from '../tasks/task-engine.service';
import { UsersService } from '../users/users.service';

describe('ScheduleService', () => {
  let service: ScheduleService;

  const orders = new Map<number, Task>();
  const templates = new Map<number, ScheduledTaskTemplate>();
  let nextId = 1;

  const tasksRepo = {
    create: jest.fn((d: Partial<Task>) => ({ id: 0, ...d } as Task)),
    save: jest.fn(async (o: Task) => {
      if (!o.id) o.id = nextId++;
      orders.set(o.id, o);
      return o;
    }),
    findOne: jest.fn(async (opts: { where: { id: number } }) => orders.get(opts.where.id) ?? null),
    find: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      Array.from(orders.values()).filter((o) =>
        Object.entries(opts.where).every(([k, v]) => (o as unknown as Record<string, unknown>)[k] === v),
      ),
    ),
  };
  const templatesRepo = {
    create: jest.fn((d: Partial<ScheduledTaskTemplate>) => ({ id: 0, ...d } as ScheduledTaskTemplate)),
    save: jest.fn(async (t: ScheduledTaskTemplate) => {
      if (!t.id) t.id = nextId++;
      templates.set(t.id, t);
      return t;
    }),
    findOne: jest.fn(async (opts: { where: { id: number } }) => templates.get(opts.where.id) ?? null),
    find: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      Array.from(templates.values()).filter((t) =>
        Object.entries(opts.where).every(([k, v]) => (t as unknown as Record<string, unknown>)[k] === v),
      ),
    ),
  };
  const groupsRepo = {
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      if (opts.where.id === 1 || opts.where.projectId === 1) {
        return { id: 1, projectId: 1, name: '群1' } as ChatGroup;
      }
      return null;
    }),
  };

  const engine = {
    createTask: jest.fn(async (input: Record<string, unknown>) => {
      const task = { id: nextId++, ...input } as Task;
      orders.set(task.id, task);
      return task;
    }),
  };

  const usersService = {
    hasRole: jest.fn(async (userId: number, role: string) => {
      // userId 1 = 维修班长；userId 2 = 项目管理员。
      if (userId === 1) return role === ROLE_CODE.REPAIR_LEADER;
      if (userId === 2) return role === ROLE_CODE.PROJECT_ADMIN;
      return false;
    }),
  };

  beforeEach(async () => {
    orders.clear();
    templates.clear();
    nextId = 1;
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ScheduleService,
        { provide: getRepositoryToken(Task), useValue: tasksRepo },
        { provide: getRepositoryToken(ScheduledTaskTemplate), useValue: templatesRepo },
        { provide: getRepositoryToken(ChatGroup), useValue: groupsRepo },
        { provide: TaskEngineService, useValue: engine },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = moduleRef.get(ScheduleService);
  });

  function seedTemplate(overrides: Partial<ScheduledTaskTemplate> = {}): ScheduledTaskTemplate {
    const t = {
      id: nextId++,
      projectId: 1,
      groupId: 1,
      name: '周保养',
      cycle: ScheduleCycle.WEEKLY,
      payload: { taskName: '每周设备保养' },
      enabled: true,
      lastGeneratedAt: null,
    } as unknown as ScheduledTaskTemplate;
    Object.assign(t, overrides);
    templates.set(t.id, t);
    return t;
  }

  describe('定时工单生成', () => {
    it('从未生成的周模板到期即生成②任务单（待确认态）', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, lastGeneratedAt: null });
      const now = new Date('2026-08-21T10:00:00');

      const created = await service.generateFromTemplates(now);

      expect(created).toHaveLength(1);
      const task = created[0];
      expect(task.type).toBe(TaskType.TASK);
      expect(task.status).toBe(TaskStatus.PENDING_CONFIRM);
      expect(task.source).toBe('SCHEDULED');
      expect(task.taskName).toBe('每周设备保养');
      // 模板 lastGeneratedAt 已更新
      expect(templates.get(1)!.lastGeneratedAt).toEqual(now);
    });

    it('周期未到不重复生成（模拟时钟）', async () => {
      seedTemplate({
        cycle: ScheduleCycle.WEEKLY,
        lastGeneratedAt: new Date('2026-08-21T10:00:00'),
      });
      // 3 天后，未满 7 天
      const now = new Date('2026-08-24T10:00:00');

      const created = await service.generateFromTemplates(now);
      expect(created).toHaveLength(0);
    });

    it('周期已到（7 天后）再次生成', async () => {
      seedTemplate({
        cycle: ScheduleCycle.WEEKLY,
        lastGeneratedAt: new Date('2026-08-21T10:00:00'),
      });
      const now = new Date('2026-08-28T10:00:00');

      const created = await service.generateFromTemplates(now);
      expect(created).toHaveLength(1);
      expect(templates.get(1)!.lastGeneratedAt).toEqual(now);
    });

    it('禁用模板不生成', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, enabled: false, lastGeneratedAt: null });
      const created = await service.generateFromTemplates(new Date('2026-08-21T10:00:00'));
      expect(created).toHaveLength(0);
    });
  });

  describe('项目管理员手动生成免费工单', () => {
    it('管理员可手动生成②任务单（待确认态）', async () => {
      const task = await service.generateManual(2, 1, {
        taskName: '临时免费工单',
        taskCategory: '保养',
      });

      expect(task.type).toBe(TaskType.TASK);
      expect(task.projectId).toBe(1);
      expect(task.groupId).toBe(1);
      expect(task.status).toBe(TaskStatus.PENDING_CONFIRM);
      expect(task.source).toBe('MANUAL_ADMIN');
      expect(task.taskName).toBe('临时免费工单');
    });

    it('非管理员手动生成被拒', async () => {
      await expect(
        service.generateManual(1, 1, { taskName: 'x' }),
      ).rejects.toThrow('仅项目管理员');
    });
  });

  describe('维修班长确认门禁', () => {
    async function seedPendingOrder(): Promise<Task> {
      const task = {
        id: nextId++,
        type: TaskType.TASK,
        projectId: 1,
        groupId: 1,
        creatorId: 0,
        status: TaskStatus.PENDING_CONFIRM,
        source: 'SCHEDULED',
        taskName: '周保养',
      } as Task;
      orders.set(task.id, task);
      return task;
    }

    it('班长确认后正式派发（转 IN_PROGRESS）', async () => {
      const task = await seedPendingOrder();
      const confirmed = await service.confirmTask(task.id, 1);
      expect(confirmed.status).toBe(TaskStatus.IN_PROGRESS);
      expect(confirmed.confirmedAt).toBeInstanceOf(Date);
    });

    it('非班长确认被拒', async () => {
      const task = await seedPendingOrder();
      await expect(service.confirmTask(task.id, 2)).rejects.toThrow('仅维修班长');
    });

    it('非待确认态工单不可确认', async () => {
      const task = await seedPendingOrder();
      task.status = TaskStatus.DRAFT;
      await expect(service.confirmTask(task.id, 1)).rejects.toThrow('仅待确认');
    });
  });
});
