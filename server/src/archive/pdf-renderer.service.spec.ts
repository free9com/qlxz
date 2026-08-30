import { Test } from '@nestjs/testing';
import { PdfRendererService } from './pdf-renderer.service';
import { PdfFontService } from './pdf-font.service';
import { TaskType } from '../domain/task.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { ArchiveData } from './archive.types';

/** 1x1 透明 PNG（pdfkit 可嵌入的最小有效图）。 */
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('PdfRendererService', () => {
  let renderer: PdfRendererService;

  const baseTask = {
    orderNo: '20260822-0001',
    taskName: '设备外协维修',
    taskCategory: '维修',
    plannedStartAt: new Date('2026-08-22T10:00:00'),
    siteLocation: '一号车间',
    contractNo: 'C-001',
    contractorName: '外协单位A',
    settlementMethod: '综合计价法',
    taskContent: '设备检修与零部件更换',
    amountEstimate: '10000.00',
    handlingDept: '设备部',
    handlerName: '张三',
    acceptanceAt: new Date('2026-08-22T16:00:00'),
    constructionDuration: '2 天',
    acceptanceContent: '完成检修',
    defectRecord: '无',
    acceptanceOpinion: '合格',
    acceptanceConclusion: '通过验收',
    createdAt: new Date('2026-08-22T09:00:00'),
  };

  function makeData(type: TaskType, overrides: Partial<ArchiveData> = {}): ArchiveData {
    const data: ArchiveData = {
      task: { ...baseTask, type },
      approvals: [],
      signatures: [],
      segments: [],
      attachments: [],
      belowThreshold: true,
      ...overrides,
    };
    return data;
  }

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        PdfRendererService,
        {
          provide: PdfFontService,
          useValue: {
            fangsongPath: 'assets/fonts/simfang.ttf',
            heiPath: 'assets/fonts/simhei.ttf',
            onModuleInit: jest.fn(),
          },
        },
      ],
    }).compile();
    renderer = moduleRef.get(PdfRendererService);
  });

  it('渲染审批单（<5万 双副总同栏，总经理栏留空）', async () => {
    const data = makeData(TaskType.APPROVAL, {
      approvals: [
        { role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, name: '经理A', comment: '同意', actedAt: new Date() },
        { role: ROLE_CODE.DEPT_MANAGER_CONTRACT, name: '经理B', comment: '同意', actedAt: new Date() },
        { role: ROLE_CODE.VP_SUPERVISING, name: '副总A', comment: '同意', actedAt: new Date() },
        { role: ROLE_CODE.VP_CONTRACT, name: '副总B', comment: '同意', actedAt: new Date() },
      ],
      belowThreshold: true,
    });
    const pdf = await renderer.render(data);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.length).toBeGreaterThan(1000);
  });

  it('渲染审批单（≥5万 分管领导+总经理）', async () => {
    const data = makeData(TaskType.APPROVAL, {
      approvals: [
        { role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, name: '经理A', comment: '同意', actedAt: new Date() },
        { role: ROLE_CODE.DEPT_MANAGER_CONTRACT, name: '经理B', comment: '同意', actedAt: new Date() },
        { role: ROLE_CODE.DIVISION_LEADER, name: '领导C', comment: '同意', actedAt: new Date() },
        { role: ROLE_CODE.GENERAL_MANAGER, name: '总经理D', comment: '同意', actedAt: new Date() },
      ],
      belowThreshold: false,
    });
    const pdf = await renderer.render(data);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('渲染任务单（含签名图）', async () => {
    const data = makeData(TaskType.TASK, {
      signatures: [
        { role: ROLE_CODE.CONTRACTOR_LEADER, name: '外协负责人', image: PNG_1PX, signedAt: new Date() },
        { role: ROLE_CODE.OWNER_SITE_REP, name: '现场代表', image: PNG_1PX, signedAt: new Date() },
        { role: ROLE_CODE.SITE_LEADER, name: '现场负责人', image: PNG_1PX, signedAt: new Date() },
      ],
    });
    const pdf = await renderer.render(data);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('渲染工程量确认单（含分段 + 附件图片）', async () => {
    const data = makeData(TaskType.QUANTITY, {
      segments: [
        { authorName: '班长', content: '第一段工作内容' },
        { authorName: '外协员工', content: '第二段工作内容' },
      ],
      signatures: [
        { role: ROLE_CODE.CONTRACTOR_LEADER, name: '外协负责人', image: PNG_1PX, signedAt: new Date() },
      ],
      attachments: [
        { kind: 'IMAGE', key: 'img/1.png', data: PNG_1PX, createdAt: new Date() },
      ],
    });
    const pdf = await renderer.render(data);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('渲染完工验收单（验收成员通栏签字 + 盖章件附件页）', async () => {
    const data = makeData(TaskType.ACCEPTANCE, {
      signatures: [
        { role: ROLE_CODE.CONTRACTOR_WORKER, name: '外协员工', image: PNG_1PX, signedAt: new Date() },
        { role: ROLE_CODE.CONTRACTOR_LEADER, name: '外协负责人', image: PNG_1PX, signedAt: new Date() },
        { role: ROLE_CODE.OWNER_SITE_REP, name: '现场代表', image: PNG_1PX, signedAt: new Date() },
        { role: ROLE_CODE.SITE_LEADER, name: '现场负责人', image: PNG_1PX, signedAt: new Date() },
        { role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, name: '部门经理', image: PNG_1PX, signedAt: new Date() },
      ],
      attachments: [
        { kind: 'SEAL', key: 'seal/1.png', data: PNG_1PX, createdAt: new Date() },
        { kind: 'VIDEO', key: 'video/1.mp4', data: null, createdAt: new Date() },
      ],
    });
    const pdf = await renderer.render(data);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('签名图缺失时降级为姓名（不抛异常）', async () => {
    const data = makeData(TaskType.TASK, {
      signatures: [
        { role: ROLE_CODE.CONTRACTOR_LEADER, name: '外协负责人', image: null, signedAt: new Date() },
      ],
    });
    const pdf = await renderer.render(data);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });
});
