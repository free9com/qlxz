import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TasksService } from './tasks.service';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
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
  /**
   * 群成员：1 维修班长（班长）、2 外协负责人（③的签署人）、3 外协员工（只填段落）、
   * 4 兼任「业主现场代表 + 现场负责人」、99 非成员。
   */
  const GROUP_MEMBER_IDS = [1, 2, 3, 4];

  const membersRepo = {
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      if (GROUP_MEMBER_IDS.includes(opts.where.userId as number) && opts.where.groupId === 1) {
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
      if (userId === 3) return [ROLE_CODE.CONTRACTOR_WORKER];
      if (userId === 4) return [ROLE_CODE.OWNER_SITE_REP, ROLE_CODE.SITE_LEADER];
      return [];
    }),
    hasRole: jest.fn(async (userId: number, role: string) => {
      if (userId === 1) return role === ROLE_CODE.REPAIR_LEADER;
      if (userId === 2) return role === ROLE_CODE.CONTRACTOR_LEADER;
      if (userId === 3) return role === ROLE_CODE.CONTRACTOR_WORKER;
      if (userId === 4) {
        return role === ROLE_CODE.OWNER_SITE_REP || role === ROLE_CODE.SITE_LEADER;
      }
      return false;
    }),
  };
  const chatService = {
    assertMember: jest.fn(async (groupId: number, userId: number) => {
      if (groupId !== 1 || !GROUP_MEMBER_IDS.includes(userId)) {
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

    it('非班长的工程量编辑角色不出现③发起项（否则点进去必 403）', async () => {
      // userId 2 = 外协负责人：在 QUANTITY_EDITOR_ROLES 内，但 ③ 只由维修班长发起；
      // 他的入口是③详情页的分段编辑区（assertQuantityEditor），不是发起新单据。
      const panel = await service.getPanel(1, 2);
      const createTypes = panel.actions
        .filter((a) => a.kind === 'CREATE')
        .map((a) => a.taskType);
      expect(createTypes).toEqual([]);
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

  describe('单据① 详情审批链（引擎投影，不落库）', () => {
    it('提交后详情返回 4 个待办节点，形状与旧 approval_steps 一致', async () => {
      const dto = Object.assign(new CreateTaskDto(), {
        type: TaskType.APPROVAL,
        groupId: 1,
        taskName: '设备维修',
        amountEstimate: 10000,
      });
      const task = await service.createTask(1, dto);
      await service.submitTask(task.id, 1);

      const detail = await service.getDetail(task.id, 1);

      expect(detail.steps).toHaveLength(4);
      expect(detail.steps.map((s) => s.stepRole)).toEqual([
        ROLE_CODE.DEPT_MANAGER_SUPERVISING,
        ROLE_CODE.DEPT_MANAGER_CONTRACT,
        ROLE_CODE.VP_SUPERVISING,
        ROLE_CODE.VP_CONTRACT,
      ]);
      expect(detail.steps.every((s) => s.action === 'PENDING')).toBe(true);
      // 列表 key 唯一（PC 端 Table rowKey="id"）
      expect(detail.steps.map((s) => s.id)).toEqual([1, 2, 3, 4]);
      expect(detail.steps[0]).toMatchObject({ taskId: task.id, seq: 0, assigneeId: null });
    });

    it('②③④ 详情不返回审批链（签署节点不作为审批链暴露）', async () => {
      const dto = Object.assign(new CreateTaskDto(), {
        type: TaskType.TASK,
        groupId: 1,
      });
      const task = await service.createTask(1, dto);
      await service.submitTask(task.id, 1);

      const detail = await service.getDetail(task.id, 1);

      expect(detail.steps).toEqual([]);
    });
  });

  describe('上下游链路展示', () => {
    it('① 无上游、下游指向 ②；② 有上游 ①', async () => {
      const parent = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.APPROVAL,
          groupId: 1,
          taskName: '设备维修',
          amountEstimate: 10000,
        }),
      );
      const child = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
          parentId: parent.id,
        }),
      );

      const parentDetail = await service.getDetail(parent.id, 1);
      expect(parentDetail.upstream).toBeNull();
      expect(parentDetail.downstream).toEqual([
        {
          id: child.id,
          type: TaskType.TASK,
          orderNo: child.orderNo,
          taskName: '设备维修', // ② 从上游继承任务名称
          status: child.status,
        },
      ]);

      const childDetail = await service.getDetail(child.id, 1);
      expect(childDetail.upstream).toMatchObject({
        id: parent.id,
        type: TaskType.APPROVAL,
        taskName: '设备维修',
      });
      expect(childDetail.downstream).toEqual([]);
    });

    it('无上下游时为空（B 线 ② 无上游 ①）', async () => {
      const task = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
        }),
      );

      const detail = await service.getDetail(task.id, 1);
      expect(detail.upstream).toBeNull();
      expect(detail.downstream).toEqual([]);
    });

    it('跨群 parentId 不暴露上游（避免越权）', async () => {
      const foreign = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.APPROVAL,
          groupId: 1,
        }),
      );
      const child = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
          parentId: foreign.id,
        }),
      );
      // 模拟异常数据：上游被改到别群
      orders.get(foreign.id)!.groupId = 2;

      const detail = await service.getDetail(child.id, 1);
      expect(detail.upstream).toBeNull();
    });
  });

  describe('②③④ 从上游承接数据', () => {
    /** 建一张①，带上任务描述类字段 / 合同编号 / 外协单位。 */
    async function createApproval() {
      return service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.APPROVAL,
          groupId: 1,
          taskName: '72号搅拌器检查',
          taskCategory: '维修',
          taskContent: '检查并更换机械密封',
          siteLocation: '3号泵房',
          plannedStartAt: new Date('2026-09-20T09:00:00Z'),
          contractNo: 'C-2026-001',
          companyId: 9,
        }),
      );
    }

    it('② 承接 ① 的任务描述类字段、合同编号与外协单位', async () => {
      const parent = await createApproval();
      const child = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
          parentId: parent.id,
        }),
      );

      expect(child).toMatchObject({
        parentId: parent.id,
        taskName: '72号搅拌器检查',
        taskCategory: '维修',
        taskContent: '检查并更换机械密封',
        siteLocation: '3号泵房',
        contractNo: 'C-2026-001',
        companyId: 9,
      });
      expect(child.plannedStartAt).toEqual(new Date('2026-09-20T09:00:00Z'));
    });

    it('③ 从 ② 逐级承接（整条链数据一致）', async () => {
      const approval = await createApproval();
      const task2 = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
          parentId: approval.id,
        }),
      );
      const task3 = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.QUANTITY,
          groupId: 1,
          parentId: task2.id,
        }),
      );

      expect(task3).toMatchObject({
        parentId: task2.id,
        taskName: '72号搅拌器检查',
        taskCategory: '维修',
        taskContent: '检查并更换机械密封',
        siteLocation: '3号泵房',
        contractNo: 'C-2026-001',
        companyId: 9,
      });
    });

    it('本单已填的字段不被上游覆盖，未填的才继承', async () => {
      const parent = await createApproval();
      const child = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
          parentId: parent.id,
          taskName: '现场临时调整',
          siteLocation: '5号泵房',
        }),
      );

      expect(child.taskName).toBe('现场临时调整');
      expect(child.siteLocation).toBe('5号泵房');
      expect(child.taskCategory).toBe('维修'); // 未填 → 继承
    });

    it('上游类型不符时拒绝（④ 的上游必须是 ③）', async () => {
      const approval = await createApproval();
      const task2 = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
          parentId: approval.id,
        }),
      );

      await expect(
        service.createTask(
          1,
          Object.assign(new CreateTaskDto(), {
            type: TaskType.ACCEPTANCE,
            groupId: 1,
            parentId: task2.id,
          }),
        ),
      ).rejects.toThrow('完工验收单 的上游应为工程量确认单');
    });

    it('未填日期（空串经 @Type 转出的 Invalid Date）不落库，改从上游继承', async () => {
      const parent = await createApproval();
      const child = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
          parentId: parent.id,
          plannedStartAt: new Date(''), // 表单未填时 class-transformer 的产物
        }),
      );

      expect(child.plannedStartAt).toEqual(new Date('2026-09-20T09:00:00Z'));
    });

    it('无上游时未填日期不写脏值', async () => {
      const task = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.TASK,
          groupId: 1,
          plannedStartAt: new Date(''),
        }),
      );

      expect(task.plannedStartAt ?? null).toBeNull();
    });
  });

  describe('@面板：待填写工程量入口（单据③）', () => {
    /** 建一张③并提交（进入签署/填写期）。 */
    async function createSubmittedQuantity() {
      const task = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), {
          type: TaskType.QUANTITY,
          groupId: 1,
        }),
      );
      await service.submitTask(task.id, 1);
      return task;
    }

    it('外协员工（非③签署人）也能看到「待填写工程量」入口', async () => {
      const task = await createSubmittedQuantity();

      const panel = await service.getPanel(1, 3);
      const fills = panel.todos.filter((t) => t.kind === 'FILL_SEGMENT');

      expect(fills).toHaveLength(1);
      expect(fills[0]).toMatchObject({
        taskId: task.id,
        taskType: TaskType.QUANTITY,
        role: '', // 填段落不绑定单一角色（可填角色有多个）
      });
      // 外协员工不在 ③ 的签署角色集合里，所以没有 SIGN 待办——他此前只能从「我的」列表翻进来
      expect(panel.todos.filter((t) => t.kind === 'SIGN')).toEqual([]);
    });

    it('写过段落后不再提示填写', async () => {
      const task = await createSubmittedQuantity();
      await service.upsertSegment(task.id, 3, '2 号泵体已检修完毕');

      const panel = await service.getPanel(1, 3);

      expect(panel.todos.filter((t) => t.kind === 'FILL_SEGMENT')).toEqual([]);
    });

    it('签署待办带 kind=SIGN（回归）', async () => {
      const task = await createSubmittedQuantity();

      // userId 2 = 外协负责人，是 ③ 的签署人
      const panel = await service.getPanel(1, 2);
      const signs = panel.todos.filter((t) => t.kind === 'SIGN');

      expect(signs.map((t) => t.role)).toEqual([ROLE_CODE.CONTRACTOR_LEADER]);
      expect(signs[0].taskId).toBe(task.id);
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

    it('兼任多角色：一次签署按角色各存一行，签署链随之一并推进', async () => {
      const task = await service.createTask(
        1,
        Object.assign(new CreateTaskDto(), { type: TaskType.TASK, groupId: 1 }),
      );
      await service.submitTask(task.id, 1);

      // 外协负责人由 user 2 签，此时链走到「业主现场代表」
      await service.signTask(task.id, 2, {
        role: ROLE_CODE.CONTRACTOR_LEADER,
        imageKey: 'k2',
      });
      // user 4 兼任 业主代表 + 现场负责人：服务端从库里取其在本单的全部签署角色一并覆盖
      const sigs = await service.signTask(task.id, 4, {
        role: ROLE_CODE.OWNER_SITE_REP,
        imageKey: 'k4',
      });

      expect(sigs.map((s) => s.role).sort()).toEqual([
        ROLE_CODE.OWNER_SITE_REP,
        ROLE_CODE.SITE_LEADER,
      ]);

      const detail = await service.getDetail(task.id, 1);
      // 一人两角色 → 两行，加上外协负责人共三行，签署齐备判定才成立
      expect(detail.signatures).toHaveLength(3);
      expect(detail.task.status).toBe(TaskStatus.COMPLETED);
    });
  });
});
