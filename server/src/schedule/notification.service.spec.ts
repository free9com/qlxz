import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotificationService } from './notification.service';
import { ApprovalStep, ApprovalAction } from '../domain/approval-step.entity';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { WechatService } from '../wechat/wechat.service';

const HOUR = 60 * 60 * 1000;

describe('NotificationService', () => {
  let service: NotificationService;

  const steps = new Map<number, ApprovalStep>();
  const orders = new Map<number, Task>();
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
  };
  const wechat = {
    sendSubscribeMessage: jest.fn(async () => true),
  };

  beforeEach(async () => {
    steps.clear();
    orders.clear();
    nextId = 1;
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        NotificationService,
        { provide: getRepositoryToken(ApprovalStep), useValue: stepsRepo },
        { provide: getRepositoryToken(Task), useValue: tasksRepo },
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
});
