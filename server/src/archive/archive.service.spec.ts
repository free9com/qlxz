import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ArchiveService } from './archive.service';
import { PdfRendererService } from './pdf-renderer.service';
import { StorageService } from '../chat/storage.service';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { ApprovalStep } from '../domain/approval-step.entity';
import { FlowEngineService } from '../flow/flow-engine.service';
import { createFlowEngineHarness } from '../flow/flow-engine.test-harness';

const flow = createFlowEngineHarness();
import { Signature } from '../domain/signature.entity';
import { TaskSegment } from '../domain/task-segment.entity';
import { Attachment, AttachmentKind } from '../domain/attachment.entity';
import { Company } from '../domain/company.entity';
import { Config } from '../domain/config.entity';
import { User } from '../users/user.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { BadRequestException } from '@nestjs/common';

describe('ArchiveService', () => {
  let service: ArchiveService;

  let task: Task;
  const steps: ApprovalStep[] = [];
  const signatures: Signature[] = [];
  const segments: TaskSegment[] = [];
  const attachments: Attachment[] = [];
  const users = new Map<number, User>();

  const tasksRepo = {
    findOne: jest.fn(async (opts: { where: Record<string, unknown> }) => {
      if (opts.where.id === task.id) return task;
      return null;
    }),
    save: jest.fn(async (o: Task) => {
      task = o;
      return o;
    }),
  };
  const stepsRepo = { find: jest.fn(async () => steps) };
  const signaturesRepo = { find: jest.fn(async () => signatures) };
  const segmentsRepo = { find: jest.fn(async () => segments) };
  const attachmentsRepo = { find: jest.fn(async () => attachments) };
  const companiesRepo = {
    findOne: jest.fn(async () => ({ id: 1, name: '外协A', contractNo: 'C-001' }) as Company),
  };
  const configRepo = { findOne: jest.fn(async () => null) };
  const usersRepo = {
    findByIds: jest.fn(async (ids: number[]) => ids.map((id) => users.get(id)).filter(Boolean) as User[]),
  };
  const storageService = {
    put: jest.fn(async (_kind: string, _data: Buffer, _ext: string) => ({ key: 'pdf/x.pdf', size: 100 })),
    get: jest.fn(async (_key: string) => Buffer.from('%PDF-fake')),
  };
  const renderer = {
    render: jest.fn(async () => Buffer.from('%PDF-fake-content')),
  };

  beforeEach(async () => {
    task = {
      id: 1,
      type: TaskType.TASK,
      projectId: 1,
      groupId: 1,
      parentId: null,
      status: TaskStatus.COMPLETED,
      creatorId: 1,
      companyId: 1,
      orderNo: '20260822-0001',
      taskName: '设备维修',
      taskCategory: '维修',
      plannedStartAt: new Date(),
      siteLocation: '一号车间',
      contractNo: 'C-001',
      settlementMethod: '综合计价法',
      taskContent: '内容',
      amountEstimate: null,
      handlingDept: '设备部',
      handlerName: '张三',
      acceptanceAt: null,
      constructionDuration: '',
      acceptanceContent: null,
      defectRecord: null,
      acceptanceOpinion: null,
      acceptanceConclusion: null,
      source: 'MANUAL',
      confirmedAt: null,
      archiveKey: null,
      archivedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as Task;

    steps.length = 0;
    signatures.length = 0;
    segments.length = 0;
    attachments.length = 0;
    users.clear();
    users.set(1, { id: 1, name: '张三' } as User);
    jest.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        ArchiveService,
        { provide: getRepositoryToken(Task), useValue: tasksRepo },
        { provide: getRepositoryToken(ApprovalStep), useValue: stepsRepo },
        { provide: FlowEngineService, useValue: flow.engine },
        { provide: getRepositoryToken(Signature), useValue: signaturesRepo },
        { provide: getRepositoryToken(TaskSegment), useValue: segmentsRepo },
        { provide: getRepositoryToken(Attachment), useValue: attachmentsRepo },
        { provide: getRepositoryToken(Company), useValue: companiesRepo },
        { provide: getRepositoryToken(Config), useValue: configRepo },
        { provide: getRepositoryToken(User), useValue: usersRepo },
        { provide: StorageService, useValue: storageService },
        { provide: PdfRendererService, useValue: renderer },
      ],
    }).compile();

    service = moduleRef.get(ArchiveService);
  });

  it('完成工单归档：生成 PDF 存对象存储，状态转 ARCHIVED', async () => {
    const result = await service.archive(1);
    expect(result.status).toBe(TaskStatus.ARCHIVED);
    expect(result.archiveKey).toMatch(/^pdf\/task-1-/);
    expect(result.archivedAt).toBeInstanceOf(Date);
    expect(storageService.put).toHaveBeenCalledWith('FILE', expect.any(Buffer), 'pdf');
    expect(renderer.render).toHaveBeenCalled();
  });

  it('非完成态工单归档被拒', async () => {
    task.status = TaskStatus.IN_PROGRESS;
    await expect(service.archive(1)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('已归档工单幂等：直接返回不重复渲染', async () => {
    task.status = TaskStatus.ARCHIVED;
    task.archiveKey = 'pdf/x.pdf';
    const result = await service.archive(1);
    expect(result.archiveKey).toBe('pdf/x.pdf');
    expect(renderer.render).not.toHaveBeenCalled();
  });

  it('下载归档 PDF 返回文件名与 Buffer', async () => {
    task.status = TaskStatus.ARCHIVED;
    task.archiveKey = 'pdf/x.pdf';
    const res = await service.getPdf(1);
    expect(res.filename).toBe('20260822-0001.pdf');
    expect(res.buffer.toString()).toBe('%PDF-fake');
  });

  it('未归档工单下载被拒', async () => {
    await expect(service.getPdf(1)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('工单不存在抛 NotFound', async () => {
    task.id = 999;
    const { NotFoundException } = require('@nestjs/common');
    await expect(service.archive(1)).rejects.toBeInstanceOf(NotFoundException);
  });
});
