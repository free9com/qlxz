import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TaskEngineService, DEFAULT_FEE_THRESHOLD } from './task-engine.service';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { ApprovalStep, ApprovalAction } from '../domain/approval-step.entity';
import { Signature } from '../domain/signature.entity';
import { TaskSegment } from '../domain/task-segment.entity';
import { Config } from '../domain/config.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { FlowEngineService } from '../flow/flow-engine.service';
import { createFlowEngineHarness } from '../flow/flow-engine.test-harness';

describe('TaskEngineService', () => {
  let service: TaskEngineService;
  const flow = createFlowEngineHarness();

  const orders = new Map<number, Task>();
  const steps: ApprovalStep[] = [];
  const signatures: Signature[] = [];
  const segments: TaskSegment[] = [];
  let configRow: Config | null = null;

  const tasksRepo = {
    create: jest.fn((d: Partial<Task>) => ({ id: 0, ...d } as Task)),
    save: jest.fn(async (o: Task) => {
      if (!o.id) o.id = orders.size + 1;
      orders.set(o.id, o);
      return o;
    }),
    findOne: jest.fn(async (opts: { where: { id: number } }) => orders.get(opts.where.id) ?? null),
    update: jest.fn(async () => ({ affected: 1 })),
  };
  const stepsRepo = {
    create: jest.fn((d: Partial<ApprovalStep>) => ({ id: 0, ...d } as ApprovalStep)),
    save: jest.fn(async (s: ApprovalStep | ApprovalStep[]) => {
      const list = Array.isArray(s) ? s : [s];
      for (const step of list) {
        if (!step.id) step.id = steps.length + 1;
        if (!steps.some((x) => x.id === step.id)) steps.push(step);
      }
      return s;
    }),
    find: jest.fn(async (opts: { where: { taskId: number; action: ApprovalAction }; order: { seq: 'ASC' } }) =>
      steps
        .filter((s) => s.taskId === opts.where.taskId && s.action === opts.where.action)
        .sort((a, b) => a.seq - b.seq),
    ),
    count: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      steps.filter((s) =>
        Object.entries(opts.where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v),
      ).length,
    ),
    update: jest.fn(async (where: Record<string, unknown>, set: Partial<ApprovalStep>) => {
      for (const s of steps) {
        if (Object.entries(where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v)) {
          Object.assign(s, set);
        }
      }
      return { affected: 1 };
    }),
    // syncApprovalSteps 每次流转后整表重建投影，需要 delete。
    delete: jest.fn(async (where: Record<string, unknown>) => {
      for (let i = steps.length - 1; i >= 0; i -= 1) {
        const s = steps[i];
        if (Object.entries(where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v)) {
          steps.splice(i, 1);
        }
      }
      return { affected: 0 };
    }),
  };
  const signaturesRepo = {
    create: jest.fn((d: Partial<Signature>) => ({ id: 0, ...d } as Signature)),
    save: jest.fn(async (s: Signature) => {
      if (!s.id) s.id = signatures.length + 1;
      if (!signatures.some((x) => x.id === s.id)) signatures.push(s);
      return s;
    }),
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      signatures.find((s) =>
        Object.entries(opts.where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v),
      ) ?? null,
    ),
    find: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      signatures.filter((s) =>
        Object.entries(opts.where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v),
      ),
    ),
  };
  const segmentsRepo = {
    create: jest.fn((d: Partial<TaskSegment>) => ({ id: 0, ...d } as TaskSegment)),
    save: jest.fn(async (s: TaskSegment) => {
      if (!s.id) s.id = segments.length + 1;
      if (!segments.some((x) => x.id === s.id)) segments.push(s);
      return s;
    }),
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      if (opts.where.id != null) return segments.find((s) => s.id === opts.where.id) ?? null;
      return (
        segments.find((s) =>
          Object.entries(opts.where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v),
        ) ?? null
      );
    }),
  };
  const configRepo = {
    findOne: jest.fn(async () => configRow),
  };

  beforeEach(async () => {
    orders.clear();
    steps.length = 0;
    signatures.length = 0;
    segments.length = 0;
    configRow = null;
    flow.reset();
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        TaskEngineService,
        { provide: getRepositoryToken(Task), useValue: tasksRepo },
        { provide: getRepositoryToken(ApprovalStep), useValue: stepsRepo },
        { provide: getRepositoryToken(Signature), useValue: signaturesRepo },
        { provide: getRepositoryToken(TaskSegment), useValue: segmentsRepo },
        { provide: getRepositoryToken(Config), useValue: configRepo },
        { provide: FlowEngineService, useValue: flow.engine },
      ],
    }).compile();

    service = moduleRef.get(TaskEngineService);
  });

  async function createApprovalOrder(amount: string | number | null) {
    return service.createTask({
      type: TaskType.APPROVAL,
      projectId: 1,
      groupId: 1,
      creatorId: 1,
      amountEstimate: amount,
    });
  }

  async function submitAndReturn(task: Task) {
    await service.submitTask(task.id, task.creatorId);
    return orders.get(task.id)!;
  }

  function getOrder(id: number): Task {
    return orders.get(id)!;
  }

  describe('is_free（是否免费工单）自动置位', () => {
    it('A 线（默认 source=MANUAL）为付费工单', async () => {
      const task = await service.createTask({
        type: TaskType.APPROVAL,
        projectId: 1,
        groupId: 1,
        creatorId: 1,
      });
      expect(task.source).toBe('MANUAL');
      expect(task.isFree).toBe(false);
    });

    it('B 线定时生成（SCHEDULED）为免费工单', async () => {
      const task = await service.createTask({
        type: TaskType.TASK,
        projectId: 1,
        groupId: 1,
        creatorId: 1,
        source: 'SCHEDULED',
      });
      expect(task.isFree).toBe(true);
    });

    it('B 线管理员手动生成（MANUAL_ADMIN）为免费工单', async () => {
      const task = await service.createTask({
        type: TaskType.TASK,
        projectId: 1,
        groupId: 1,
        creatorId: 1,
        source: 'MANUAL_ADMIN',
      });
      expect(task.isFree).toBe(true);
    });

    it('显式 isFree 覆盖 source 推导结果', async () => {
      const task = await service.createTask({
        type: TaskType.TASK,
        projectId: 1,
        groupId: 1,
        creatorId: 1,
        source: 'SCHEDULED',
        isFree: false,
      });
      expect(task.isFree).toBe(false);
    });
  });

  describe('A 线 ① 审批单 · <5万 分支', () => {
    it('生成 4 个审批节点，链为 主管经理→合同经理→主管副总→合同副总', async () => {
      const task = await createApprovalOrder(10000);
      const submitted = await submitAndReturn(task);

      expect(submitted.status).toBe(TaskStatus.IN_PROGRESS);
      const chain = steps.filter((s) => s.taskId === task.id).sort((a, b) => a.seq - b.seq);
      expect(chain.map((s) => s.stepRole)).toEqual([
        ROLE_CODE.DEPT_MANAGER_SUPERVISING,
        ROLE_CODE.DEPT_MANAGER_CONTRACT,
        ROLE_CODE.VP_SUPERVISING,
        ROLE_CODE.VP_CONTRACT,
      ]);
    });

    it('依次审批通过后状态为已完成', async () => {
      const task = await createApprovalOrder(10000);
      await service.submitTask(task.id, 1);
      await service.approveStep(task.id, { operatorId: 10, role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, approve: true });
      await service.approveStep(task.id, { operatorId: 11, role: ROLE_CODE.DEPT_MANAGER_CONTRACT, approve: true });
      await service.approveStep(task.id, { operatorId: 12, role: ROLE_CODE.VP_SUPERVISING, approve: true });
      await service.approveStep(task.id, { operatorId: 13, role: ROLE_CODE.VP_CONTRACT, approve: true });

      const updated = getOrder(task.id);
      expect(updated.status).toBe(TaskStatus.COMPLETED);
    });

    it('审批角色不匹配当前节点时拒绝', async () => {
      const task = await createApprovalOrder(10000);
      await service.submitTask(task.id, 1);
      await expect(
        service.approveStep(task.id, { operatorId: 10, role: ROLE_CODE.VP_CONTRACT, approve: true }),
      ).rejects.toThrow('当前节点需角色');
    });
  });

  describe('A 线 ① 审批单 · ≥5万 分支', () => {
    it('生成 主管经理→合同经理→分管领导→总经理 链', async () => {
      const task = await createApprovalOrder(60000);
      await service.submitTask(task.id, 1);
      const chain = steps.filter((s) => s.taskId === task.id).sort((a, b) => a.seq - b.seq);
      expect(chain.map((s) => s.stepRole)).toEqual([
        ROLE_CODE.DEPT_MANAGER_SUPERVISING,
        ROLE_CODE.DEPT_MANAGER_CONTRACT,
        ROLE_CODE.DIVISION_LEADER,
        ROLE_CODE.GENERAL_MANAGER,
      ]);
    });

    it('金额阈值可配置：阈值为 100000 时 60000 走 <阈值 链', async () => {
      configRow = { key: 'fee_threshold', value: '100000' } as Config;
      const task = await createApprovalOrder(60000);
      await service.submitTask(task.id, 1);
      const chain = steps.filter((s) => s.taskId === task.id).sort((a, b) => a.seq - b.seq);
      expect(chain[2].stepRole).toBe(ROLE_CODE.VP_SUPERVISING);
      expect(chain[3].stepRole).toBe(ROLE_CODE.VP_CONTRACT);
    });
  });

  describe('驳回与重提', () => {
    it('驳回后回到草稿态，剩余节点作废', async () => {
      const task = await createApprovalOrder(10000);
      await service.submitTask(task.id, 1);
      await service.approveStep(task.id, { operatorId: 10, role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, approve: true });
      await service.approveStep(task.id, { operatorId: 11, role: ROLE_CODE.DEPT_MANAGER_CONTRACT, approve: false });

      const updated = getOrder(task.id);
      expect(updated.status).toBe(TaskStatus.DRAFT);
      // 后两个节点被标记作废（REJECTED）
      const rejected = steps.filter((s) => s.taskId === task.id && s.action === ApprovalAction.REJECTED);
      expect(rejected.length).toBe(3);
    });

    it('重提后审批链从头生成（4 个全新 pending 节点）', async () => {
      const task = await createApprovalOrder(10000);
      await service.submitTask(task.id, 1);
      await service.approveStep(task.id, { operatorId: 10, role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, approve: false });

      await service.submitTask(task.id, 1); // 重提
      const pending = steps.filter((s) => s.taskId === task.id && s.action === ApprovalAction.PENDING);
      expect(pending.length).toBe(4);
      expect(pending.map((s) => s.stepRole)).toEqual([
        ROLE_CODE.DEPT_MANAGER_SUPERVISING,
        ROLE_CODE.DEPT_MANAGER_CONTRACT,
        ROLE_CODE.VP_SUPERVISING,
        ROLE_CODE.VP_CONTRACT,
      ]);
    });
  });

  describe('撤回', () => {
    it('无审批动作时发起人可撤回 → 草稿', async () => {
      const task = await createApprovalOrder(10000);
      await service.submitTask(task.id, 1);
      const updated = await service.withdrawTask(task.id, 1);
      expect(updated.status).toBe(TaskStatus.DRAFT);
    });

    it('已有审批动作后不可撤回', async () => {
      const task = await createApprovalOrder(10000);
      await service.submitTask(task.id, 1);
      await service.approveStep(task.id, { operatorId: 10, role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, approve: true });
      await expect(service.withdrawTask(task.id, 1)).rejects.toThrow('已有审批动作');
    });

    it('非发起人不可撤回', async () => {
      const task = await createApprovalOrder(10000);
      await service.submitTask(task.id, 1);
      await expect(service.withdrawTask(task.id, 99)).rejects.toThrow('仅发起人');
    });
  });

  describe('B 线 ② 任务单（签署）', () => {
    it('提交后无审批链，走签名收集；签署齐备后完成', async () => {
      const task = await service.createTask({
        type: TaskType.TASK,
        projectId: 1,
        groupId: 1,
        creatorId: 1,
        source: 'SCHEDULED',
      });
      await service.submitTask(task.id, 1);
      expect(steps.filter((s) => s.taskId === task.id).length).toBe(0);

      await service.signTask(task.id, { operatorId: 20, role: ROLE_CODE.CONTRACTOR_LEADER, imageKey: 'k1' });
      await service.signTask(task.id, { operatorId: 21, role: ROLE_CODE.OWNER_SITE_REP, imageKey: 'k2' });
      await service.signTask(task.id, { operatorId: 22, role: ROLE_CODE.SITE_LEADER, imageKey: 'k3' });

      const updated = await service.completeSigning(task.id);
      expect(updated.status).toBe(TaskStatus.COMPLETED);
    });
  });

  describe('单据③ 分段锁定', () => {
    it('可增改自己的段落', async () => {
      const task = await service.createTask({ type: TaskType.QUANTITY, projectId: 1, groupId: 1, creatorId: 1 });
      await service.upsertSegment(task.id, 1, { content: '第一版' });
      const seg = await service.upsertSegment(task.id, 1, { content: '第二版' });
      expect(seg.content).toBe('第二版');
      expect(segments.length).toBe(1);
    });

    it('越权改他人段落被拒绝', async () => {
      const task = await service.createTask({ type: TaskType.QUANTITY, projectId: 1, groupId: 1, creatorId: 1 });
      const seg = await service.upsertSegment(task.id, 1, { content: '甲的段落' });
      await expect(service.updateSegment(seg.id, 2, '乙篡改')).rejects.toThrow('不能修改他人');
    });

    it('非③单据不支持分段填写', async () => {
      const task = await service.createTask({ type: TaskType.TASK, projectId: 1, groupId: 1, creatorId: 1 });
      await expect(service.upsertSegment(task.id, 1, { content: 'x' })).rejects.toThrow('仅工程量确认单');
    });
  });

  describe('同人兼角色去重签名', () => {
    it('同一人签署两个角色只保留一条签名记录', async () => {
      const task = await service.createTask({ type: TaskType.TASK, projectId: 1, groupId: 1, creatorId: 1 });
      await service.submitTask(task.id, 1);

      await service.signTask(task.id, { operatorId: 30, role: ROLE_CODE.OWNER_SITE_REP, imageKey: 'img' });
      await service.signTask(task.id, { operatorId: 30, role: ROLE_CODE.SITE_LEADER, imageKey: 'img' });

      const sigs = signatures.filter((s) => s.taskId === task.id && s.userId === 30);
      expect(sigs.length).toBe(1);
      expect(sigs[0].role).toBe(ROLE_CODE.SITE_LEADER);
    });

    it('签字时角色不在签署集合内被拒绝', async () => {
      const task = await service.createTask({ type: TaskType.TASK, projectId: 1, groupId: 1, creatorId: 1 });
      await service.submitTask(task.id, 1);
      await expect(
        service.signTask(task.id, { operatorId: 30, role: ROLE_CODE.GENERAL_MANAGER, imageKey: 'img' }),
      ).rejects.toThrow('不在本单据签署角色集合');
    });
  });
});
