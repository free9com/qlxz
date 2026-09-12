import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ScheduleService } from './schedule.service';
import { TaskEngineService, DEFAULT_FEE_THRESHOLD } from '../tasks/task-engine.service';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { ScheduledTaskTemplate, ScheduleCycle } from '../domain/scheduled-task-template.entity';
import { ScheduledTaskReminder } from '../domain/scheduled-task-reminder.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Contract } from '../domain/contract.entity';
import { Project } from '../domain/project.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { UsersService } from '../users/users.service';

describe('ScheduleService', () => {
  let service: ScheduleService;

  const orders = new Map<number, Task>();
  const templates = new Map<number, ScheduledTaskTemplate>();
  const reminders = new Map<number, ScheduledTaskReminder>();
  const projects = new Map<number, Project>();
  const contracts = new Map<number, Contract>();
  let nextId = 1;

  /**
   * 简化版 where 匹配：额外支持 TypeORM 的 In() 操作符（其余按相等比较），
   * 让 mock 仓库能处理 find({ where: { taskId: In([...]) } }) 这类真实调用。
   */
  function matchWhere<T extends object>(rows: T[], where?: Record<string, unknown>): T[] {
    if (!where) return rows;
    return rows.filter((row) =>
      Object.entries(where).every(([k, v]) => {
        const actual = (row as unknown as Record<string, unknown>)[k];
        const op = v as { type?: string; value?: unknown[] } | null;
        if (op && typeof op === 'object' && op.type === 'in') {
          return (op.value ?? []).includes(actual);
        }
        return actual === v;
      }),
    );
  }

  const tasksRepo = {
    create: jest.fn((d: Partial<Task>) => ({ id: 0, ...d } as Task)),
    save: jest.fn(async (o: Task) => {
      if (!o.id) o.id = nextId++;
      orders.set(o.id, o);
      return o;
    }),
    findOne: jest.fn(async (opts: { where: { id: number } }) => orders.get(opts.where.id) ?? null),
    find: jest.fn(async (opts?: { where?: Record<string, unknown> }) => {
      const where = opts?.where ?? {};
      return Array.from(orders.values()).filter((o) =>
        Object.entries(where).every(([k, v]) => (o as unknown as Record<string, unknown>)[k] === v),
      );
    }),
  };
  const templatesRepo = {
    create: jest.fn((d: Partial<ScheduledTaskTemplate>) => ({ id: 0, ...d } as ScheduledTaskTemplate)),
    save: jest.fn(async (t: ScheduledTaskTemplate) => {
      if (!t.id) t.id = nextId++;
      templates.set(t.id, t);
      return t;
    }),
    findOne: jest.fn(async (opts: { where: { id: number } }) => templates.get(opts.where.id) ?? null),
    find: jest.fn(async (opts?: { where?: Record<string, unknown> }) => {
      const where = opts?.where ?? {};
      return Array.from(templates.values()).filter((t) =>
        Object.entries(where).every(([k, v]) => (t as unknown as Record<string, unknown>)[k] === v),
      );
    }),
    delete: jest.fn(async (id: number) => {
      templates.delete(id);
    }),
  };
  const groupsRepo = {
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      if (opts.where.id === 1 || opts.where.projectId === 1) {
        return { id: 1, projectId: 1, name: '群1' } as ChatGroup;
      }
      return null;
    }),
  };
  /** 群成员仓库：默认「用户 2（项目管理员）是群 1 成员」，用于群内派发的群隔离校验。 */
  const membersRepo = {
    findOne: jest.fn(async (opts: { where: { groupId: number; userId: number } }) => {
      const { groupId, userId } = opts.where;
      return groupId === 1 && userId === 2 ? ({ id: 1, groupId, userId } as GroupMember) : null;
    }),
  };
  const projectsRepo = {
    findOne: jest.fn(async (opts: { where: { id: number } }) => projects.get(opts.where.id) ?? null),
  };
  const contractsRepo = {
    findOne: jest.fn(async (opts: { where: { id: number } }) => contracts.get(opts.where.id) ?? null),
  };

  /**
   * 开工前提醒仓库。find 走 matchWhere（支持 TypeORM 的 In() 操作符），
   * 其余按相等比较，与上面的简化仓库保持一致。
   */
  const remindersRepo = {
    create: jest.fn(
      (d: Partial<ScheduledTaskReminder>) => ({ id: 0, ...d } as ScheduledTaskReminder),
    ),
    save: jest.fn(async (r: ScheduledTaskReminder) => {
      if (!r.id) r.id = nextId++;
      reminders.set(r.id, r);
      return r;
    }),
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      const where = opts?.where ?? {};
      return (
        Array.from(reminders.values()).find((r) =>
          Object.entries(where).every(
            ([k, v]) => (r as unknown as Record<string, unknown>)[k] === v,
          ),
        ) ?? null
      );
    }),
    find: jest.fn(async (opts?: { where?: Record<string, unknown> }) =>
      matchWhere(Array.from(reminders.values()), opts?.where),
    ),
  };

  const engine = {
    createTask: jest.fn(async (input: Record<string, unknown>) => {
      const task = { id: nextId++, ...input } as Task;
      orders.set(task.id, task);
      return task;
    }),
    getFeeThreshold: jest.fn(async () => DEFAULT_FEE_THRESHOLD),
  };

  const usersService: {
    hasRole: (userId: number, role: string) => Promise<boolean>;
    findByUsername: (username: string) => Promise<{ id: number } | null>;
  } = {
    hasRole: jest.fn(async (userId: number, role: string) => {
      // userId 1 = 维修班长；userId 2 = 项目管理员。
      if (userId === 1) return role === ROLE_CODE.REPAIR_LEADER;
      if (userId === 2) return role === ROLE_CODE.PROJECT_ADMIN;
      return false;
    }),
    // 占位系统用户（username='system'），由 migration seed；测试中用固定 id 模拟。
    findByUsername: jest.fn(async (username: string) =>
      username === 'system' ? { id: 999 } : null,
    ),
  };

  beforeEach(async () => {
    orders.clear();
    templates.clear();
    reminders.clear();
    projects.clear();
    contracts.clear();
    nextId = 1;
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ScheduleService,
        { provide: getRepositoryToken(Task), useValue: tasksRepo },
        { provide: getRepositoryToken(ScheduledTaskTemplate), useValue: templatesRepo },
        { provide: getRepositoryToken(ScheduledTaskReminder), useValue: remindersRepo },
        { provide: getRepositoryToken(ChatGroup), useValue: groupsRepo },
        { provide: getRepositoryToken(GroupMember), useValue: membersRepo },
        { provide: getRepositoryToken(Project), useValue: projectsRepo },
        { provide: getRepositoryToken(Contract), useValue: contractsRepo },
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
      startAt: null,
    } as unknown as ScheduledTaskTemplate;
    Object.assign(t, overrides);
    templates.set(t.id, t);
    return t;
  }

  /** 项目（乙方单位 + 关联合同），用于验证"项目属性兜底"。 */
  function seedProject(overrides: Partial<Project> = {}): Project {
    const p = {
      id: 1,
      contractedCompanyId: 7,
      contractId: 3,
    } as unknown as Project;
    Object.assign(p, overrides);
    projects.set(p.id, p);
    return p;
  }

  function seedContract(overrides: Partial<Contract> = {}): Contract {
    const c = { id: 3, contractNo: 'HT-2026-001' } as unknown as Contract;
    Object.assign(c, overrides);
    contracts.set(c.id, c);
    return c;
  }

  describe('定时工单生成', () => {
    it('从未生成的周模板到期即生成②任务单（待确认态）', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: null });
      const now = new Date('2026-08-21T10:00:00');

      const created = await service.generateFromTemplates(now);

      expect(created).toHaveLength(1);
      const task = created[0];
      expect(task.type).toBe(TaskType.TASK);
      expect(task.status).toBe(TaskStatus.PENDING_CONFIRM);
      expect(task.source).toBe('SCHEDULED');
      expect(task.taskName).toBe('每周设备保养');
      // 模板 startAt 已更新
      expect(templates.get(1)!.startAt).toEqual(now);
    });

    it('定时生成使用占位系统用户作 creatorId（避免外键 0 报错）', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: null });
      const [task] = await service.generateFromTemplates(new Date('2026-08-21T10:00:00'));
      // usersService.findByUsername('system') mock 返回 id=999
      expect(task.creatorId).toBe(999);
    });

    it('模板载荷里的外协单位/合同编号/结算方式/金额估算均回填到新工单', async () => {
      seedTemplate({
        cycle: ScheduleCycle.WEEKLY,
        startAt: null,
        payload: {
          taskName: '每周设备保养',
          companyId: 7,
          contractNo: 'HT-2026-001',
          settlementMethod: 'COMPREHENSIVE',
          amountEstimate: 12345.67,
        },
      });
      const [task] = await service.generateFromTemplates(new Date('2026-09-05T10:00:00'));
      expect(task.companyId).toBe(7);
      expect(task.contractNo).toBe('HT-2026-001');
      expect(task.settlementMethod).toBe('COMPREHENSIVE');
      expect(task.amountEstimate).toBe('12345.67');
      // 兼容字符串形式的金额估算
      const amt = '8888.88';
      seedTemplate({
        id: 100,
        cycle: ScheduleCycle.WEEKLY,
        startAt: null,
        payload: { amountEstimate: amt },
      });
      const [task2] = await service.generateFromTemplates(new Date('2026-09-05T10:00:00'));
      expect(task2.amountEstimate).toBe(amt);
    });

    it('模板载荷缺字段时不影响其它字段继承', async () => {
      seedTemplate({
        cycle: ScheduleCycle.WEEKLY,
        startAt: null,
        payload: { contractNo: 'HT-ONLY' },
      });
      const [task] = await service.generateFromTemplates(new Date('2026-09-05T10:00:00'));
      expect(task.contractNo).toBe('HT-ONLY');
      // 缺失字段应保留默认（mock 引擎未给字段时为 undefined，TypeORM 层为 null；两者都算"未设置"）
      expect(task.companyId).toBeFalsy();
      expect(task.settlementMethod == null || task.settlementMethod === '').toBe(true);
      expect(task.amountEstimate).toBeFalsy();
      expect(task.taskName).toBe('周保养'); // 模板名兜底
    });

    it('周期未到不重复生成（模拟时钟）', async () => {
      seedTemplate({
        cycle: ScheduleCycle.WEEKLY,
        startAt: new Date('2026-08-21T10:00:00'),
      });
      // 3 天后，未满 7 天
      const now = new Date('2026-08-24T10:00:00');

      const created = await service.generateFromTemplates(now);
      expect(created).toHaveLength(0);
    });

    it('周期已到（7 天后）再次生成', async () => {
      seedTemplate({
        cycle: ScheduleCycle.WEEKLY,
        startAt: new Date('2026-08-21T10:00:00'),
      });
      const now = new Date('2026-08-28T10:00:00');

      const created = await service.generateFromTemplates(now);
      expect(created).toHaveLength(1);
      expect(templates.get(1)!.startAt).toEqual(now);
    });

    it('每半年模板：未满 180 天不生成，满 180 天生成', async () => {
      seedTemplate({
        cycle: ScheduleCycle.HALF_YEARLY,
        startAt: new Date('2026-01-01T00:00:00'),
      });
      // 2026-06-29 距 01-01 为 179 天
      expect(
        await service.generateFromTemplates(new Date('2026-06-29T00:00:00')),
      ).toHaveLength(0);
      // 2026-06-30 为 180 天
      expect(
        await service.generateFromTemplates(new Date('2026-06-30T00:00:00')),
      ).toHaveLength(1);
    });

    it('每年模板：未满 365 天不生成，满 365 天生成', async () => {
      seedTemplate({
        cycle: ScheduleCycle.YEARLY,
        startAt: new Date('2025-01-01T00:00:00'),
      });
      expect(
        await service.generateFromTemplates(new Date('2025-12-31T00:00:00')),
      ).toHaveLength(0);
      // 2026-01-01 距 2025-01-01 为 365 天
      expect(
        await service.generateFromTemplates(new Date('2026-01-01T00:00:00')),
      ).toHaveLength(1);
    });

    it('禁用模板不生成', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, enabled: false, startAt: null });
      const created = await service.generateFromTemplates(new Date('2026-08-21T10:00:00'));
      expect(created).toHaveLength(0);
    });
  });

  describe('金额估算 ≥5万 / <5万 单选语义', () => {
    it('amountAboveThreshold=true 写入阈值+1 元（≥阈值分支）', async () => {
      seedTemplate({ payload: { taskName: '周保养', amountAboveThreshold: true } });

      const [task] = await service.generateFromTemplates(new Date('2026-09-10T10:00:00'));

      expect(task.amountEstimate).toBe((DEFAULT_FEE_THRESHOLD + 1).toFixed(2));
    });

    it('amountAboveThreshold=false 写入 0.00（<阈值分支）', async () => {
      seedTemplate({ payload: { taskName: '周保养', amountAboveThreshold: false } });

      const [task] = await service.generateFromTemplates(new Date('2026-09-10T10:00:00'));

      expect(task.amountEstimate).toBe('0.00');
    });

    it('payload 未带 amountAboveThreshold 时不影响（保留数字兼容）', async () => {
      seedTemplate({ payload: { taskName: '周保养', amountEstimate: 12345.67 } });

      const [task] = await service.generateFromTemplates(new Date('2026-09-10T10:00:00'));

      expect(task.amountEstimate).toBe('12345.67');
    });
  });

  describe('项目属性兜底（外协单位 / 合同编号）', () => {
    it('模板未配置时继承项目的乙方单位与合同编号', async () => {
      seedProject({ id: 1, contractedCompanyId: 7, contractId: 3 });
      seedContract({ id: 3, contractNo: 'HT-2026-001' });
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: null });

      const [task] = await service.generateFromTemplates(new Date('2026-09-01T05:00:00'));

      expect(task.companyId).toBe(7);
      expect(task.contractNo).toBe('HT-2026-001');
    });

    it('模板已配置时不覆盖（允许逐模板覆盖项目值）', async () => {
      seedProject({ id: 1, contractedCompanyId: 7, contractId: 3 });
      seedContract({ id: 3, contractNo: 'HT-2026-001' });
      seedTemplate({
        cycle: ScheduleCycle.WEEKLY,
        startAt: null,
        payload: { taskName: '周保养', companyId: 9, contractNo: 'HT-2025-999' },
      });

      const [task] = await service.generateFromTemplates(new Date('2026-09-01T05:00:00'));

      expect(task.companyId).toBe(9);
      expect(task.contractNo).toBe('HT-2025-999');
    });

    it('管理员手动生成的免费工单同样继承项目属性', async () => {
      seedProject({ id: 1, contractedCompanyId: 7, contractId: 3 });
      seedContract({ id: 3, contractNo: 'HT-2026-001' });

      const task = await service.generateManual(2, 1, { taskName: '临时免费工单' });

      expect(task.companyId).toBe(7);
      expect(task.contractNo).toBe('HT-2026-001');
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

  describe('模板管理（修改/删除/指定时间生成）', () => {
    it('管理员可更新模板（名称/周期/启用）', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, name: '周保养' });
      const updated = await service.updateTemplate(2, 1, {
        name: '双周保养',
        cycle: ScheduleCycle.MONTHLY,
        enabled: false,
      });
      expect(updated.name).toBe('双周保养');
      expect(updated.cycle).toBe(ScheduleCycle.MONTHLY);
      expect(updated.enabled).toBe(false);
    });

    it('非管理员更新模板被拒', async () => {
      seedTemplate();
      await expect(service.updateTemplate(1, 1, { name: 'x' })).rejects.toThrow(
        '仅项目管理员',
      );
    });

    it('更新不存在的模板抛 404', async () => {
      await expect(service.updateTemplate(2, 999, { name: 'x' })).rejects.toThrow(
        '模板不存在',
      );
    });

    it('管理员可删除模板', async () => {
      seedTemplate();
      await service.deleteTemplate(2, 1);
      expect(templates.has(1)).toBe(false);
    });

    it('非管理员删除模板被拒', async () => {
      seedTemplate();
      await expect(service.deleteTemplate(1, 1)).rejects.toThrow('仅项目管理员');
    });

    it('按指定时间生成定时工单（计划开工时间 + startAt 同步）', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, payload: { taskName: '每周设备保养' } });
      const at = new Date('2026-09-05T09:00:00');

      const task = await service.generateTemplateNow(2, 1, { at: at.toISOString() });

      expect(task.type).toBe(TaskType.TASK);
      expect(task.status).toBe(TaskStatus.PENDING_CONFIRM);
      expect(task.source).toBe('SCHEDULED');
      expect(task.taskName).toBe('每周设备保养');
      expect(task.plannedStartAt).toEqual(at);
      expect(templates.get(1)!.startAt).toEqual(at);
    });

    it('按指定时间生成时也继承模板的外协单位/合同编号/结算方式/金额估算', async () => {
      seedTemplate({
        cycle: ScheduleCycle.MONTHLY,
        payload: {
          taskName: '月度保养',
          companyId: 11,
          contractNo: 'HT-M-001',
          settlementMethod: 'FIXED_UNIT',
          amountEstimate: 30000,
        },
      });
      const task = await service.generateTemplateNow(2, 1, { at: '2026-09-15T09:00:00Z' });
      expect(task.companyId).toBe(11);
      expect(task.contractNo).toBe('HT-M-001');
      expect(task.settlementMethod).toBe('FIXED_UNIT');
      expect(task.amountEstimate).toBe('30000.00');
    });

    it('未指定时间时默认取当前时刻', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, payload: {} });
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-09-05T10:00:00'));
      try {
        const task = await service.generateTemplateNow(2, 1);
        expect(task.plannedStartAt).toEqual(new Date('2026-09-05T10:00:00'));
        expect(templates.get(1)!.startAt).toEqual(new Date('2026-09-05T10:00:00'));
      } finally {
        jest.useRealTimers();
      }
    });

    it('非管理员生成被拒', async () => {
      seedTemplate();
      await expect(service.generateTemplateNow(1, 1)).rejects.toThrow('仅项目管理员');
    });

    it('生成时间在未来时写入开工前提醒（notifyAt = 计划开工 - 提前天数）', async () => {
      seedTemplate({ cycle: ScheduleCycle.MONTHLY, payload: { taskName: '月度保养' } });

      const task = await service.generateTemplateNow(2, 1, {
        at: '2026-09-15T09:00:00Z',
        notifyLeadDays: 7,
        now: new Date('2026-08-20T00:00:00Z'),
      });

      const reminder = Array.from(reminders.values()).find((r) => r.taskId === task.id);
      expect(reminder).toBeDefined();
      expect(reminder!.notifyAt.toISOString()).toBe('2026-09-08T09:00:00.000Z');
      expect(reminder!.sentAt).toBeNull();
    });

    it('生成时间已过提醒窗口时不写提醒（不补发过期提醒）', async () => {
      seedTemplate({ cycle: ScheduleCycle.MONTHLY, payload: { taskName: '月度保养' } });

      await service.generateTemplateNow(2, 1, {
        at: '2026-09-15T09:00:00Z',
        notifyLeadDays: 30,
        // 计划开工 09-15 的提醒时间是 08-16，早于此刻 → 不补发
        now: new Date('2026-09-10T00:00:00Z'),
      });

      expect(reminders.size).toBe(0);
    });
  });

  describe('按区间批量生成定时工单（开始时间 → 结束时间）', () => {
    const FROM = new Date('2026-09-01T09:00:00Z');
    const UNTIL = new Date('2026-09-22T09:00:00Z');
    const NOW = new Date('2026-08-20T00:00:00Z');

    it('生成区间内每一期，计划开工时间依次为各期时间点', async () => {
      seedTemplate({
        cycle: ScheduleCycle.WEEKLY,
        startAt: FROM,
        completedAt: UNTIL,
        payload: { taskName: '每周设备保养' },
      });

      const result = await service.generateTemplateRange(2, 1, { now: NOW });

      // 09-01 / 09-08 / 09-15 / 09-22 共四期
      expect(result.created).toHaveLength(4);
      expect(result.skipped).toBe(0);
      expect(result.created.map((t) => t.plannedStartAt!.toISOString())).toEqual([
        '2026-09-01T09:00:00.000Z',
        '2026-09-08T09:00:00.000Z',
        '2026-09-15T09:00:00.000Z',
        '2026-09-22T09:00:00.000Z',
      ]);
      for (const task of result.created) {
        expect(task.type).toBe(TaskType.TASK);
        expect(task.status).toBe(TaskStatus.PENDING_CONFIRM);
        expect(task.source).toBe('SCHEDULED');
        expect(task.templateId).toBe(1);
        expect(task.taskName).toBe('每周设备保养');
      }
      // 周期计时推进到最后一期，避免 cron 把已生成的区间再生成一遍
      expect(templates.get(1)!.startAt!.toISOString()).toBe('2026-09-22T09:00:00.000Z');
    });

    it('重复执行按「模板 + 计划开工时间」幂等跳过', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: FROM, completedAt: UNTIL });
      const range = {
        from: FROM.toISOString(),
        until: UNTIL.toISOString(),
        now: NOW,
      } as const;

      await service.generateTemplateRange(2, 1, range);
      const again = await service.generateTemplateRange(2, 1, range);

      expect(again.created).toHaveLength(0);
      expect(again.skipped).toBe(4);
      expect(orders.size).toBe(4);
    });

    it('未指定起止时取模板的开始时间 / 完成时间', async () => {
      seedTemplate({
        cycle: ScheduleCycle.MONTHLY,
        startAt: new Date('2026-01-15T09:00:00Z'),
        completedAt: new Date('2026-04-15T09:00:00Z'),
      });

      const result = await service.generateTemplateRange(2, 1, { now: NOW });

      expect(result.from).toBe('2026-01-15T09:00:00.000Z');
      expect(result.until).toBe('2026-04-15T09:00:00.000Z');
      expect(result.created.map((t) => t.plannedStartAt!.toISOString())).toEqual([
        '2026-01-15T09:00:00.000Z',
        '2026-02-14T09:00:00.000Z',
        '2026-03-16T09:00:00.000Z',
        '2026-04-15T09:00:00.000Z',
      ]);
    });

    it('模板与入参都没有结束时间时报错（避免无界生成）', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: FROM, completedAt: null });
      await expect(service.generateTemplateRange(2, 1, { now: NOW })).rejects.toThrow(
        '结束时间',
      );
    });

    it('结束时间早于开始时间时报错', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: FROM, completedAt: UNTIL });
      await expect(
        service.generateTemplateRange(2, 1, {
          from: '2026-09-22T09:00:00Z',
          until: '2026-09-01T09:00:00Z',
          now: NOW,
        }),
      ).rejects.toThrow('不能早于');
    });

    it('非管理员批量生成被拒', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: FROM, completedAt: UNTIL });
      await expect(
        service.generateTemplateRange(1, 1, { now: NOW }),
      ).rejects.toThrow('仅项目管理员');
    });

    it('每期写入开工前提醒（提前天数默认 7 天）', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: FROM, completedAt: UNTIL });

      const result = await service.generateTemplateRange(2, 1, { now: NOW });

      expect(result.reminders).toBe(4);
      const taskIds = result.created.map((t) => t.id);
      const written = Array.from(reminders.values()).filter((r) => taskIds.includes(r.taskId));
      expect(written).toHaveLength(4);
      // 首期 09-01 开工 → 提醒 08-25
      const first = written.find((r) => r.taskId === result.created[0].id);
      expect(first!.notifyAt.toISOString()).toBe('2026-08-25T09:00:00.000Z');
      expect(first!.sentAt).toBeNull();
    });

    it('自定义提前天数生效；已过提醒窗口的期次不补发', async () => {
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: FROM, completedAt: UNTIL });

      // now = 09-13：09-01/09-08/09-15 的提醒时间（提前 3 天：08-29/09-05/09-12）均已过，
      // 仅 09-22 开工那期的 09-19 未到 → 只写 1 条提醒
      const result = await service.generateTemplateRange(2, 1, {
        from: FROM.toISOString(),
        until: UNTIL.toISOString(),
        notifyLeadDays: 3,
        now: new Date('2026-09-13T00:00:00Z'),
      });

      expect(result.created).toHaveLength(4);
      expect(result.reminders).toBe(1);
      const written = Array.from(reminders.values());
      expect(written).toHaveLength(1);
      expect(written[0].notifyAt.toISOString()).toBe('2026-09-19T09:00:00.000Z');
    });

    it('批量生成继承模板载荷与项目属性', async () => {
      seedProject({ id: 1, contractedCompanyId: 7, contractId: 3 });
      seedContract({ id: 3, contractNo: 'HT-2026-001' });
      seedTemplate({ cycle: ScheduleCycle.WEEKLY, startAt: FROM, completedAt: UNTIL });

      const [task] = (await service.generateTemplateRange(2, 1, { now: NOW })).created;

      expect(task.companyId).toBe(7);
      expect(task.contractNo).toBe('HT-2026-001');
    });
  });

  describe('定时工单列表（已生成 + 计划生成）', () => {
    it('已生成的定时工单保留工单编号/状态/生成时间', async () => {
      const createdAt = new Date('2026-08-21T05:00:00');
      const plannedStartAt = new Date('2026-08-21T09:00:00');
      const task = {
        id: nextId++,
        type: TaskType.TASK,
        projectId: 1,
        groupId: 1,
        creatorId: 999,
        status: TaskStatus.PENDING_CONFIRM,
        source: 'SCHEDULED',
        taskName: '每周设备保养',
        orderNo: 'T-001',
        createdAt,
        plannedStartAt,
      } as unknown as Task;
      orders.set(task.id, task);

      const list = await service.listScheduledTasks(1);

      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({
        kind: 'GENERATED',
        projectId: 1, // 新增项目 id 字段，全选视图用于按项目归类
        taskId: task.id,
        orderNo: 'T-001',
        name: '每周设备保养',
        status: TaskStatus.PENDING_CONFIRM,
      });
      expect(list[0].generatedAt).toBe(createdAt.toISOString());
      expect(list[0].plannedAt).toBe(plannedStartAt.toISOString());
    });

    it('不传 projectId 时返回全部项目的定时工单（含 PLANNED 的 projectId）', async () => {
      // 项目 1：已生成 + 启用模板
      const taskA = {
        id: nextId++,
        type: TaskType.TASK,
        projectId: 1,
        groupId: 1,
        creatorId: 999,
        status: TaskStatus.PENDING_CONFIRM,
        source: 'SCHEDULED',
        taskName: '项目1的工单',
        orderNo: 'T-A',
        createdAt: new Date('2026-08-21T05:00:00'),
        plannedStartAt: new Date('2026-08-21T09:00:00'),
      } as unknown as Task;
      orders.set(taskA.id, taskA);
      seedTemplate({
        name: '模板1',
        projectId: 1,
        cycle: ScheduleCycle.WEEKLY,
        startAt: null,
      });
      // 项目 2：仅启用模板
      seedTemplate({
        name: '模板2',
        projectId: 2,
        cycle: ScheduleCycle.MONTHLY,
        startAt: new Date('2026-08-01T05:00:00'),
      });

      const list = await service.listScheduledTasks();

      expect(list).toHaveLength(3); // 1 已生成 + 2 已启用模板
      const projectIds = list.map((x) => x.projectId).sort();
      expect(projectIds).toEqual([1, 1, 2]);
    });

    it('不传 projectId 列出全部定时模板', async () => {
      seedTemplate({ projectId: 1, name: '模板A' });
      seedTemplate({ projectId: 2, name: '模板B' });

      const list = await service.listTemplates(2 /* adminId */);

      expect(list.map((t) => t.name).sort()).toEqual(['模板A', '模板B']);
    });

    it('传 projectId 时仍按项目过滤定时模板', async () => {
      seedTemplate({ projectId: 1, name: '模板A' });
      seedTemplate({ projectId: 2, name: '模板B' });

      const list = await service.listTemplates(2, 1);

      expect(list.map((t) => t.name)).toEqual(['模板A']);
    });

    it('启用模板按"开始时间 + 周期"推算计划生成时间；未开始过待触发；禁用模板不入列', async () => {
      const startAt = new Date('2026-08-21T05:00:00');
      seedTemplate({
        name: '周保养',
        cycle: ScheduleCycle.WEEKLY,
        startAt,
      });
      seedTemplate({
        name: '月保养',
        cycle: ScheduleCycle.MONTHLY,
        startAt: null,
      });
      seedTemplate({
        name: '停用模板',
        cycle: ScheduleCycle.WEEKLY,
        enabled: false,
        startAt: null,
      });

      const list = await service.listScheduledTasks(1);

      expect(list).toHaveLength(2);
      // 未生成过的模板排最前（下次定时扫描即生成，无计划时间）
      expect(list[0]).toMatchObject({
        kind: 'PLANNED',
        projectId: 1,
        templateName: '月保养',
        plannedAt: null,
        startAt: null,
      });
      expect(list[1]).toMatchObject({ kind: 'PLANNED', projectId: 1, templateName: '周保养' });
      expect(list[1].plannedAt).toBe(
        new Date(startAt.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      );
    });

    it('已生成工单带出开工前提醒的提醒时间与发送状态', async () => {
      const template = seedTemplate({
        name: '周保养',
        projectId: 1,
        cycle: ScheduleCycle.WEEKLY,
        notifyLeadDays: 7,
      });
      const task = {
        id: nextId++,
        type: TaskType.TASK,
        projectId: 1,
        groupId: 1,
        creatorId: 999,
        status: TaskStatus.PENDING_CONFIRM,
        source: 'SCHEDULED',
        templateId: template.id,
        taskName: '每周设备保养',
        orderNo: 'T-001',
        createdAt: new Date('2026-08-21T05:00:00Z'),
        plannedStartAt: new Date('2026-09-01T09:00:00Z'),
      } as unknown as Task;
      orders.set(task.id, task);
      reminders.set(nextId, {
        id: nextId++,
        taskId: task.id,
        notifyAt: new Date('2026-08-25T09:00:00Z'),
        sentAt: null,
      } as ScheduledTaskReminder);

      const list = await service.listScheduledTasks(1);

      expect(list[0].templateId).toBe(template.id);
      expect(list[0].templateName).toBe('周保养');
      expect(list[0].notifyLeadDays).toBe(7);
      expect(list[0].reminderAt).toBe('2026-08-25T09:00:00.000Z');
      expect(list[0].reminderSentAt).toBeNull();
    });
  });

  describe('定时 Cron 触发', () => {
    it('cron 入口调用 generateFromTemplates 并传入当前时间', async () => {
      const spy = jest
        .spyOn(service, 'generateFromTemplates')
        .mockResolvedValue([]);

      await service.generateScheduledTasks();

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toBeInstanceOf(Date);
      spy.mockRestore();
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
