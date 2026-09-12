import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TasksService } from './tasks.service';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { ApprovalStep, ApprovalAction } from '../domain/approval-step.entity';
import { Signature } from '../domain/signature.entity';
import { TaskSegment } from '../domain/task-segment.entity';
import { Attachment } from '../domain/attachment.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Company } from '../domain/company.entity';
import { Config } from '../domain/config.entity';
import { Project } from '../domain/project.entity';
import { FlowEngineService } from '../flow/flow-engine.service';
import { createFlowEngineHarness } from '../flow/flow-engine.test-harness';

const flow = createFlowEngineHarness();
import { ROLE_CODE } from '../domain/role.entity';
import { UsersService } from '../users/users.service';
import { ChatService } from '../chat/chat.service';
import { StorageService } from '../chat/storage.service';
import { TaskEngineService } from './task-engine.service';
import { WatermarkService } from './watermark.service';
import { ArchiveService } from '../archive/archive.service';
import { CreateTaskDto } from './tasks.dto';

describe('TasksService', () => {
  let service: TasksService;

  const orders = new Map<number, Task>();
  const steps: ApprovalStep[] = [];
  const signatures: Signature[] = [];
  const segments: TaskSegment[] = [];
  const attachments: Attachment[] = [];
  let configRow: Config | null = null;

  const tasksRepo = {
    create: jest.fn((d: Partial<Task>) => ({ id: 0, ...d } as Task)),
    save: jest.fn(async (o: Task) => {
      if (!o.id) o.id = orders.size + 1;
      orders.set(o.id, o);
      return o;
    }),
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      const id = opts.where.id as number | undefined;
      if (id != null) return orders.get(id) ?? null;
      return null;
    }),
    find: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      const list = Array.from(orders.values());
      return list.filter((o) =>
        Object.entries(opts.where).every(([k, v]) => (o as unknown as Record<string, unknown>)[k] === v),
      );
    }),
    update: jest.fn(async () => ({ affected: 1 })),
    createQueryBuilder: jest.fn(() => ({
      where: jest.fn().mockReturnThis(),
      getCount: jest.fn(async () => 0),
    })),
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
    find: jest.fn(async (opts: { where: Record<string, unknown>; task?: unknown }) => {
      const list = steps.filter((s) =>
        Object.entries(opts.where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v),
      );
      return list.sort((a, b) => a.seq - b.seq);
    }),
    count: jest.fn(async (opts: { where: Record<string, unknown> }) =>
      steps.filter((s) =>
        Object.entries(opts.where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v),
      ).length,
    ),
    update: jest.fn(async () => ({ affected: 1 })),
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
    find: jest.fn(async () => segments),
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      const id = opts.where.id as number | undefined;
      if (id != null) return segments.find((s) => s.id === id) ?? null;
      return (
        segments.find((s) =>
          Object.entries(opts.where).every(([k, v]) => (s as unknown as Record<string, unknown>)[k] === v),
        ) ?? null
      );
    }),
  };
  const attachmentsRepo = {
    find: jest.fn(async () => attachments),
    create: jest.fn((d: Partial<Attachment>) => ({ id: 0, ...d } as Attachment)),
    save: jest.fn(async (a: Attachment) => {
      if (!a.id) a.id = attachments.length + 1;
      attachments.push(a);
      return a;
    }),
  };
  const configRepo = {
    findOne: jest.fn(async () => configRow),
  };
  const groupsRepo = {
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      if (opts.where.id === 1) return { id: 1, projectId: 1, name: '群1' } as ChatGroup;
      return null;
    }),
  };
  const membersRepo = {
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      // userId 1、2 是群成员，99 不是。
      if ((opts.where.userId === 1 || opts.where.userId === 2) && opts.where.groupId === 1) {
        return { id: 1 } as GroupMember;
      }
      return null;
    }),
  };
  const companiesRepo = {
    findOne: jest.fn(async () => ({ id: 1, name: '外协A', contractNo: 'C-001' }) as Company),
  };
  const projectsRepo = { find: jest.fn(async () => [] as Project[]) };

  const usersService = {
    getRoles: jest.fn(async (userId: number) => {
      if (userId === 1) return [ROLE_CODE.REPAIR_LEADER];
      if (userId === 2) return [ROLE_CODE.CONTRACTOR_LEADER];
      return [];
    }),
    hasRole: jest.fn(async (userId: number, role: string) => {
      if (userId === 1) return role === ROLE_CODE.REPAIR_LEADER;
      if (userId === 2) return role === ROLE_CODE.CONTRACTOR_LEADER;
      return false;
    }),
  };
  const chatService = {
    assertMember: jest.fn(async (groupId: number, userId: number) => {
      if (groupId !== 1 || (userId !== 1 && userId !== 2)) {
        const { ForbiddenException } = require('@nestjs/common');
        throw new ForbiddenException('非群成员');
      }
    }),
    sendMessage: jest.fn(async () => ({ id: 1 })),
  };
  const storageService = {
    put: jest.fn(async () => ({ key: 'img/uuid.png', size: 10 })),
  };
  const watermarkService = {
    watermarkImage: jest.fn(async (data: Buffer) => data),
  };
  const archiveService = {
    archive: jest.fn(async () => null),
  };

  beforeEach(async () => {
    orders.clear();
    steps.length = 0;
    signatures.length = 0;
    segments.length = 0;
    attachments.length = 0;
    configRow = null;
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        TasksService,
        TaskEngineService,
        { provide: getRepositoryToken(Task), useValue: tasksRepo },
        { provide: getRepositoryToken(ApprovalStep), useValue: stepsRepo },
        { provide: getRepositoryToken(Signature), useValue: signaturesRepo },
        { provide: getRepositoryToken(TaskSegment), useValue: segmentsRepo },
        { provide: getRepositoryToken(Attachment), useValue: attachmentsRepo },
        { provide: getRepositoryToken(Config), useValue: configRepo },
        { provide: getRepositoryToken(ChatGroup), useValue: groupsRepo },
        { provide: getRepositoryToken(GroupMember), useValue: membersRepo },
        { provide: getRepositoryToken(Company), useValue: companiesRepo },
        { provide: getRepositoryToken(Project), useValue: projectsRepo },
        { provide: FlowEngineService, useValue: flow.engine },
        { provide: UsersService, useValue: usersService },
        { provide: ChatService, useValue: chatService },
        { provide: StorageService, useValue: storageService },
        { provide: WatermarkService, useValue: watermarkService },
        { provide: ArchiveService, useValue: archiveService },
      ],
    }).compile();

    service = moduleRef.get(TasksService);
  });

  describe('@面板', () => {
    it('维修班长看到四类发起操作', async () => {
      const panel = await service.getPanel(1, 1);
      expect(panel.roles).toContain(ROLE_CODE.REPAIR_LEADER);
      const createTypes = panel.actions.filter((a) => a.kind === 'CREATE').map((a) => a.taskType);
      expect(createTypes).toEqual([
        TaskType.APPROVAL,
        TaskType.TASK,
        TaskType.QUANTITY,
        TaskType.ACCEPTANCE,
      ]);
    });

    it('非群成员查询面板被拒', async () => {
      await expect(service.getPanel(1, 99)).rejects.toThrow('非群成员');
    });
  });

  describe('创建单据', () => {
    it('维修班长可创建审批单（草稿态）', async () => {
      const dto = Object.assign(new CreateTaskDto(), {
        type: TaskType.APPROVAL,
        groupId: 1,
        taskName: '设备维修',
        amountEstimate: 10000,
      });
      const task = await service.createTask(1, dto);
      expect(task.status).toBe(TaskStatus.DRAFT);
      expect(task.taskName).toBe('设备维修');
      expect(task.projectId).toBe(1);
    });

    it('非维修班长创建审批单被拒', async () => {
      const dto = Object.assign(new CreateTaskDto(), {
        type: TaskType.APPROVAL,
        groupId: 1,
        taskName: 'x',
      });
      // userId 2 是群成员但角色为外协负责人，非班长。
      await expect(service.createTask(2, dto)).rejects.toThrow('仅维修班长');
    });
  });

  describe('单据③ 分段越权双重拦截', () => {
    it('作者可增改自己的段落', async () => {
      const dto = Object.assign(new CreateTaskDto(), {
        type: TaskType.QUANTITY,
        groupId: 1,
      });
      const task = await service.createTask(1, dto);
      const seg = await service.upsertSegment(task.id, 1, '我的内容');
      expect(seg.content).toBe('我的内容');
    });

    it('改他人段落被拒（service 层拦截）', async () => {
      const dto = Object.assign(new CreateTaskDto(), {
        type: TaskType.QUANTITY,
        groupId: 1,
      });
      const task = await service.createTask(1, dto);
      const seg = await service.upsertSegment(task.id, 1, '作者内容');
      const others = { id: seg.id + 1, taskId: task.id, authorId: 2, content: '他人', seq: 0 } as TaskSegment;
      segments.push(others);
      await expect(service.updateSegment(others.id, 1, '篡改')).rejects.toThrow('不能修改他人');
    });
  });

  describe('签名', () => {
    it('签名图上传返回 key', async () => {
      const res = await service.uploadSignature(1, Buffer.from('png'), 'png');
      expect(res.key).toBeTruthy();
    });
  });
});
