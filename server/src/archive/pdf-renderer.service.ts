import { Injectable } from '@nestjs/common';
import PDFDocument = require('pdfkit');
import { TaskType } from '../domain/task.entity';
import { ArchiveData } from './archive.types';
import { PdfFontService } from './pdf-font.service';
import { ROLE_CODE } from '../domain/role.entity';

/** A4 纵向尺寸（pt） */
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 40;
const CONTENT_W = PAGE_W - MARGIN * 2;

/** 表头信息 */
const DOC_HEADER_LEFT = 'QG/WS 01.01-2022';

/**
 * pdfkit 文档实例的精简类型（仅声明本渲染器用到的成员）。
 * @types/pdfkit 将模块导出声明为实例接口（非构造函数），与运行时不符，
 * 故这里本地定义类型并显式断言构造函数。
 */
interface Doc {
  registerFont(name: string, path: string): void;
  font(name: string): Doc;
  fontSize(size: number): Doc;
  fillColor(color: string): Doc;
  lineWidth(w: number): Doc;
  text(str: string, x?: number, y?: number, opts?: Record<string, unknown>): Doc;
  widthOfString(str: string): number;
  heightOfString(str: string, opts?: Record<string, unknown>): number;
  rect(x: number, y: number, w: number, h: number): Doc;
  stroke(): Doc;
  save(): Doc;
  restore(): Doc;
  moveTo(x: number, y: number): Doc;
  lineTo(x: number, y: number): Doc;
  image(src: Buffer | string, x?: number, y?: number, opts?: Record<string, unknown>): Doc;
  addPage(): Doc;
  end(): void;
  on(event: string, cb: (...args: unknown[]) => void): Doc;
}

/** 运行时 require('pdfkit') 返回构造函数；@types/pdfkit 却声明为实例类型，故显式断言。 */
const PdfDocConstructor = PDFDocument as unknown as new (options?: Record<string, unknown>) => Doc;

function fmtDate(d: Date | null | undefined): string {
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fmtDateTime(d: Date | null | undefined): string {
  if (!d) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${fmtDate(d)} ${hh}:${mm}`;
}

/**
 * PDF 渲染器（T08）。
 * 按 docs/form-templates.md 四张版式 1:1 渲染，纯渲染逻辑、无 DB 依赖。
 */
@Injectable()
export class PdfRendererService {
  constructor(private readonly fonts: PdfFontService) {}

  /** 渲染单据 PDF，返回 Buffer。 */
  async render(data: ArchiveData): Promise<Buffer> {
    const doc = new PdfDocConstructor({ size: 'A4', margin: MARGIN });
    this.registerFonts(doc);

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

    switch (data.task.type) {
      case TaskType.APPROVAL:
        this.renderApproval(doc, data);
        break;
      case TaskType.TASK:
        this.renderTask(doc, data);
        break;
      case TaskType.QUANTITY:
        this.renderQuantity(doc, data);
        break;
      case TaskType.ACCEPTANCE:
        this.renderAcceptance(doc, data);
        break;
      default:
        break;
    }

    // 附件页（图片/盖章件附后）
    this.renderAttachmentPages(doc, data);

    doc.end();
    return done;
  }

  private registerFonts(doc: Doc): void {
    doc.registerFont('fangsong', this.fonts.fangsongPath);
    doc.registerFont('hei', this.fonts.heiPath);
  }

  // ---------------------------------------------------------------- 通用绘制

  /** 页面表头：左上附表号 + 页眉 + 居中标题 + 编号/时间。 */
  private drawHeader(doc: Doc, appendix: string, title: string, orderNo: string, time: string): void {
    const top = MARGIN;
    doc.font('fangsong').fontSize(10);
    doc.fillColor('#000');

    // 页眉（右上）与附表号（左上）同行
    doc.text(appendix, MARGIN, top, { width: 120 });
    doc.text(DOC_HEADER_LEFT, PAGE_W - MARGIN - 140, top, { width: 140, align: 'right' });

    // 居中标题（黑体）
    doc.font('hei').fontSize(16);
    doc.text(title, MARGIN, top + 24, { width: CONTENT_W, align: 'center' });

    // 编号 / 时间
    doc.font('fangsong').fontSize(10);
    const noLabel = orderNo ? `编号：${orderNo}` : '编号：';
    const timeLabel = time ? `时间：${time}` : '时间：';
    doc.text(noLabel, MARGIN, top + 52, { width: CONTENT_W / 2 });
    doc.text(timeLabel, MARGIN + CONTENT_W / 2, top + 52, { width: CONTENT_W / 2, align: 'right' });
  }

  /** 画单元格边框矩形。 */
  private rect(doc: Doc, x: number, y: number, w: number, h: number): void {
    doc.save().lineWidth(0.8).rect(x, y, w, h).stroke().restore();
  }

  /** 在单元格内画文本（自动换行，超出高度截断由调用方控制行高）。 */
  private cellText(doc: Doc, text: string, x: number, y: number, w: number, opts?: { size?: number; align?: 'left' | 'center' }): number {
    doc.font('fangsong').fontSize(opts?.size ?? 10).fillColor('#000');
    doc.text(text || '', x + 4, y + 4, { width: w - 8, align: opts?.align ?? 'left', lineGap: 2 });
    return doc.heightOfString(text || '', { width: w - 8 });
  }

  /** 勾选框：□ 未选 / 勾选。返回绘制后的 x 位置。 */
  private checkbox(doc: Doc, label: string, checked: boolean, x: number, y: number, boxSize = 11): number {
    const labelW = doc.widthOfString(label);
    doc.font('fangsong').fontSize(10).fillColor('#000');
    doc.text(label, x, y, { width: labelW });
    const bx = x + labelW + 2;
    doc.save().lineWidth(0.8).rect(bx, y + 1, boxSize, boxSize).stroke().restore();
    if (checked) {
      // 框内打勾
      doc.save().lineWidth(1.2).moveTo(bx + 2, y + boxSize / 2).lineTo(bx + boxSize / 2 - 1, y + boxSize - 2).lineTo(bx + boxSize - 1, y + 2).stroke().restore();
    }
    return bx + boxSize;
  }

  /** 签名落位：在签字区内嵌入签名图 + 姓名 + 时间。返回占用的行。 */
  private drawSignature(doc: Doc, sig: { name: string; image: Buffer | null; signedAt: Date }, x: number, y: number, w: number, h: number): void {
    if (sig.image) {
      try {
        doc.image(sig.image, x + 4, y + 4, { height: Math.min(h - 30, 60), fit: [w - 8, h - 30] });
      } catch {
        // 图片损坏时降级为姓名文本。
      }
    }
    doc.font('fangsong').fontSize(9).fillColor('#000');
    doc.text(sig.name || '', x + 4, y + h - 26, { width: w - 8, align: 'center' });
    doc.text(fmtDateTime(sig.signedAt), x + 4, y + h - 14, { width: w - 8, align: 'center' });
  }

  /** 画签字区大框 + 标题。 */
  private signArea(doc: Doc, title: string, x: number, y: number, w: number, h: number, signatures: { name: string; image: Buffer | null; signedAt: Date }[]): void {
    this.rect(doc, x, y, w, h);
    doc.font('fangsong').fontSize(10).fillColor('#000');
    doc.text(title, x + 4, y + 4, { width: w - 8 });
    const innerTop = y + 22;
    if (signatures.length === 0) {
      return;
    }
    const slotW = w / signatures.length;
    signatures.forEach((s, i) => {
      this.drawSignature(doc, s, x + slotW * i, innerTop, slotW, h - 22);
    });
  }

  /** 换页到下一页（当前页剩余空间不足时）。 */
  private ensureSpace(doc: Doc, y: number, need: number): number {
    if (y + need > PAGE_H - MARGIN) {
      doc.addPage();
      return MARGIN;
    }
    return y;
  }

  // ---------------------------------------------------------------- 附表2 审批单

  private renderApproval(doc: Doc, data: ArchiveData): void {
    const o = data.task;
    this.drawHeader(doc, '附表2', '设备外协维修改造任务审批单', o.orderNo, fmtDate(o.createdAt));

    const x0 = MARGIN;
    const y0 = MARGIN + 80;
    const rowH = 30;

    // 行1：经办部门 | 经办人
    let y = y0;
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '经办部门：', x0, y, 120);
    this.cellText(doc, o.handlingDept, x0 + 120, y, CONTENT_W / 2 - 120);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '经办人：', x0 + CONTENT_W / 2, y, 90);
    this.cellText(doc, o.handlerName, x0 + CONTENT_W / 2 + 90, y, CONTENT_W / 2 - 90);

    // 行2：任务名称 | 任务类别（勾选）
    y += rowH;
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '任务名称：', x0, y, 90);
    this.cellText(doc, o.taskName, x0 + 90, y, CONTENT_W / 2 - 90);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '任务类别：', x0 + CONTENT_W / 2, y, 90);
    let cx = x0 + CONTENT_W / 2 + 90;
    cx = this.checkbox(doc, '维修', o.taskCategory === '维修', cx, y + 9);
    cx = this.checkbox(doc, '保养', o.taskCategory === '保养', cx + 10, y + 9);
    cx = this.checkbox(doc, '改造', o.taskCategory === '改造', cx + 10, y + 9);

    // 行3：计划实施时间 | 实施地点
    y += rowH;
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '计划实施时间：', x0, y, 120);
    this.cellText(doc, fmtDate(o.plannedStartAt), x0 + 120, y, CONTENT_W / 2 - 120);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '实施地点：', x0 + CONTENT_W / 2, y, 90);
    this.cellText(doc, o.siteLocation, x0 + CONTENT_W / 2 + 90, y, CONTENT_W / 2 - 90);

    // 行4：外协单位名称及合同编号 | 结算方式（勾选）
    y += rowH;
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '外协单位名称及合同编号：', x0, y, 150);
    const contractLabel = o.contractorName ? `${o.contractorName}${o.contractNo ? ' / ' + o.contractNo : ''}` : o.contractNo;
    this.cellText(doc, contractLabel, x0 + 150, y, CONTENT_W / 2 - 150);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '结算方式：', x0 + CONTENT_W / 2, y, 90);
    let sx = x0 + CONTENT_W / 2 + 90;
    sx = this.checkbox(doc, '综合计价法', o.settlementMethod === '综合计价法', sx, y + 9);
    sx = this.checkbox(doc, '固定单价法', o.settlementMethod === '固定单价法', sx + 8, y + 9);

    // 行5：任务理由/内容/费用估算（大文本区）
    y += rowH;
    const bigH = 110;
    this.rect(doc, x0, y, CONTENT_W, bigH);
    this.cellText(doc, '任务理由、内容及费用估算：', x0, y, CONTENT_W);
    this.cellText(doc, o.taskContent ?? '', x0, y + 22, CONTENT_W - 8, { size: 10 });
    y += bigH;

    // 行6-9：审批签字区（使用部门意见 / 实施部门意见 / 分管领导审批 / 总经理审批）
    const approveH = 70;
    const approveTitles = [
      '使用部门意见',
      '实施部门意见',
      '分管领导审批',
      '总经理审批',
    ];
    // 映射：审批链节点角色 → 栏位
    const byRole = new Map(data.approvals.map((a) => [a.role, a]));

    for (let i = 0; i < 4; i++) {
      y = this.ensureSpace(doc, y, approveH);
      this.rect(doc, x0, y, CONTENT_W, approveH);
      const title = approveTitles[i];
      const signatures: { name: string; image: Buffer | null; signedAt: Date }[] = [];

      if (i === 2) {
        // 分管领导审批栏：<5万 双副总同栏；≥5万 分管领导单签
        if (data.belowThreshold) {
          const vp1 = byRole.get(ROLE_CODE.VP_SUPERVISING);
          const vp2 = byRole.get(ROLE_CODE.VP_CONTRACT);
          signatures.push(this.approvalSig(vp1, '主管部门副总'));
          signatures.push(this.approvalSig(vp2, '合同管理部门副总'));
        } else {
          const leader = byRole.get(ROLE_CODE.DIVISION_LEADER);
          signatures.push(this.approvalSig(leader, '分管领导'));
        }
      } else if (i === 3) {
        // 总经理审批栏：仅 ≥5万 时签名
        if (!data.belowThreshold) {
          const gm = byRole.get(ROLE_CODE.GENERAL_MANAGER);
          signatures.push(this.approvalSig(gm, '总经理'));
        }
      } else {
        const role = i === 0 ? ROLE_CODE.DEPT_MANAGER_SUPERVISING : ROLE_CODE.DEPT_MANAGER_CONTRACT;
        const step = byRole.get(role);
        const label = i === 0 ? '主管部门经理' : '合同管理部门经理';
        signatures.push(this.approvalSig(step, label));
      }

      this.signArea(doc, title, x0, y, CONTENT_W, approveH, signatures);
      y += approveH;
    }

    // 备注
    y += 6;
    doc.font('fangsong').fontSize(9);
    doc.text('备注：费用估算 5 万元以上需总经理审批；本任务单一式一份。', x0, y, { width: CONTENT_W });
  }

  private approvalSig(step: { name: string; actedAt: Date | null } | undefined, roleLabel: string): { name: string; image: Buffer | null; signedAt: Date } {
    if (!step) {
      return { name: '', image: null, signedAt: new Date(0) };
    }
    return { name: `${roleLabel}：${step.name}`, image: null, signedAt: step.actedAt ?? new Date(0) };
  }

  // ---------------------------------------------------------------- 附表3 任务单

  private renderTask(doc: Doc, data: ArchiveData): void {
    const o = data.task;
    this.drawHeader(doc, '附表3', '设备外协维修改造任务单', o.orderNo, fmtDate(o.createdAt));

    const x0 = MARGIN;
    const y0 = MARGIN + 80;
    const rowH = 34;
    let y = y0;

    // 行1：任务名称 | 任务类别（勾选）
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '任务名称：', x0, y, 90);
    this.cellText(doc, o.taskName, x0 + 90, y, CONTENT_W / 2 - 90);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '任务类别：', x0 + CONTENT_W / 2, y, 90);
    let cx = x0 + CONTENT_W / 2 + 90;
    cx = this.checkbox(doc, '维修', o.taskCategory === '维修', cx, y + 12);
    cx = this.checkbox(doc, '保养', o.taskCategory === '保养', cx + 10, y + 12);
    cx = this.checkbox(doc, '改造', o.taskCategory === '改造', cx + 10, y + 12);

    // 行2：计划实施时间 | 结算方式（勾选）
    y += rowH;
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '计划实施时间：', x0, y, 120);
    this.cellText(doc, fmtDate(o.plannedStartAt), x0 + 120, y, CONTENT_W / 2 - 120);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '结算方式：', x0 + CONTENT_W / 2, y, 90);
    let sx = x0 + CONTENT_W / 2 + 90;
    sx = this.checkbox(doc, '综合计价法', o.settlementMethod === '综合计价法', sx, y + 12);
    sx = this.checkbox(doc, '固定单价法', o.settlementMethod === '固定单价法', sx + 8, y + 12);

    // 行3：任务内容/要求（大文本区）
    y += rowH;
    const bigH = 140;
    this.rect(doc, x0, y, CONTENT_W, bigH);
    this.cellText(doc, '任务内容及要求：', x0, y, CONTENT_W);
    this.cellText(doc, o.taskContent ?? '', x0, y + 22, CONTENT_W - 8);
    y += bigH;

    // 行4：现场代表 / 现场负责人 签字栏
    const signH = 90;
    this.rect(doc, x0, y, CONTENT_W, signH);
    const half = CONTENT_W / 2;
    this.cellText(doc, '现场代表：', x0, y, half);
    this.cellText(doc, '现场负责人：', x0 + half, y, half);
    doc.moveTo(x0 + half, y).lineTo(x0 + half, y + signH).stroke();

    const owner = data.signatures.find((s) => s.role === ROLE_CODE.OWNER_SITE_REP);
    const siteLeader = data.signatures.find((s) => s.role === ROLE_CODE.SITE_LEADER);
    this.drawSignature(doc, this.toSig(owner), x0, y + 22, half, signH - 22);
    this.drawSignature(doc, this.toSig(siteLeader), x0 + half, y + 22, half, signH - 22);
    y += signH;

    // 表下：外协单位名称 / 施受理人签字 / 受理日期
    const footH = 70;
    this.rect(doc, x0, y, CONTENT_W, footH);
    this.cellText(doc, `外协单位名称：${o.contractorName || ''}`, x0, y, CONTENT_W);
    const contractorLeader = data.signatures.find((s) => s.role === ROLE_CODE.CONTRACTOR_LEADER);
    this.cellText(doc, '施受理人（签字）：', x0, y + 24, half);
    this.drawSignature(doc, this.toSig(contractorLeader), x0 + half - 20, y + 22, half + 20, footH - 22);
    this.cellText(doc, `受理日期：${fmtDate(o.createdAt)}`, x0 + half, y + 24, half);

    y += footH + 6;
    doc.font('fangsong').fontSize(9);
    doc.text('备注：本任务单一式两份，双方各执一份。', x0, y, { width: CONTENT_W });
  }

  private toSig(s: { name: string; image: Buffer | null; signedAt: Date } | undefined): { name: string; image: Buffer | null; signedAt: Date } {
    return s ?? { name: '', image: null, signedAt: new Date(0) };
  }

  // ---------------------------------------------------------------- 附表8 工程量确认单

  private renderQuantity(doc: Doc, data: ArchiveData): void {
    const o = data.task;
    this.drawHeader(doc, '附表8', '设备外协维修改造工程量确认单', o.orderNo, fmtDate(o.createdAt));

    const x0 = MARGIN;
    const y0 = MARGIN + 80;
    const rowH = 34;
    let y = y0;

    // 行1：任务名称 | 任务类别（勾选）
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '任务名称：', x0, y, 90);
    this.cellText(doc, o.taskName, x0 + 90, y, CONTENT_W / 2 - 90);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '任务类别：', x0 + CONTENT_W / 2, y, 90);
    let cx = x0 + CONTENT_W / 2 + 90;
    cx = this.checkbox(doc, '维修', o.taskCategory === '维修', cx, y + 12);
    cx = this.checkbox(doc, '保养', o.taskCategory === '保养', cx + 10, y + 12);
    cx = this.checkbox(doc, '改造', o.taskCategory === '改造', cx + 10, y + 12);

    // 行2：合同单位名称及编号 | 结算方式（勾选）
    y += rowH;
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '合同单位、名称及编号：', x0, y, 150);
    this.cellText(doc, o.contractNo, x0 + 150, y, CONTENT_W / 2 - 150);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '结算方式：', x0 + CONTENT_W / 2, y, 90);
    let sx = x0 + CONTENT_W / 2 + 90;
    sx = this.checkbox(doc, '综合计价法', o.settlementMethod === '综合计价法', sx, y + 12);
    sx = this.checkbox(doc, '固定单价法', o.settlementMethod === '固定单价法', sx + 8, y + 12);

    // 行3：实际实施时间 | 实施地点
    y += rowH;
    this.rect(doc, x0, y, CONTENT_W, rowH);
    this.cellText(doc, '实际实施时间：', x0, y, 120);
    this.cellText(doc, fmtDate(o.plannedStartAt), x0 + 120, y, CONTENT_W / 2 - 120);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + rowH).stroke();
    this.cellText(doc, '实施地点：', x0 + CONTENT_W / 2, y, 90);
    this.cellText(doc, o.siteLocation, x0 + CONTENT_W / 2 + 90, y, CONTENT_W / 2 - 90);

    // 行4：实际工作内容、工程量或费用（多方分段填写）
    y += rowH;
    const bigH = 200;
    this.rect(doc, x0, y, CONTENT_W, bigH);
    this.cellText(doc, '实际工作内容、工程量或费用：', x0, y, CONTENT_W);
    let segY = y + 24;
    for (const seg of data.segments) {
      const text = `${seg.authorName}：${seg.content ?? ''}`;
      doc.font('fangsong').fontSize(10).fillColor('#000');
      doc.text(text, x0 + 4, segY, { width: CONTENT_W - 8, lineGap: 2 });
      segY += doc.heightOfString(text, { width: CONTENT_W - 8 }) + 6;
    }
    y += bigH;

    // 行5：外协单位项目负责人签字
    const signH = 70;
    y = this.ensureSpace(doc, y, signH);
    this.rect(doc, x0, y, CONTENT_W, signH);
    this.cellText(doc, '外协单位项目负责人：', x0, y, CONTENT_W);
    const contractorLeader = data.signatures.find((s) => s.role === ROLE_CODE.CONTRACTOR_LEADER);
    this.drawSignature(doc, this.toSig(contractorLeader), x0, y + 22, CONTENT_W, signH - 22);
    y += signH;

    // 行6：业主现场代表、现场负责人签字
    y = this.ensureSpace(doc, y, signH);
    this.rect(doc, x0, y, CONTENT_W, signH);
    this.cellText(doc, '业主现场代表、现场负责人签字：', x0, y, CONTENT_W);
    const half = CONTENT_W / 2;
    const owner = data.signatures.find((s) => s.role === ROLE_CODE.OWNER_SITE_REP);
    const siteLeader = data.signatures.find((s) => s.role === ROLE_CODE.SITE_LEADER);
    this.drawSignature(doc, this.toSig(owner), x0, y + 22, half, signH - 22);
    this.drawSignature(doc, this.toSig(siteLeader), x0 + half, y + 22, half, signH - 22);
  }

  // ---------------------------------------------------------------- 附表10 完工验收单

  private renderAcceptance(doc: Doc, data: ArchiveData): void {
    const o = data.task;
    this.drawHeader(doc, '附表10', '设备外协维修改造完工验收单', o.orderNo, fmtDate(o.acceptanceAt ?? o.createdAt));

    const x0 = MARGIN;
    const y0 = MARGIN + 80;
    let y = y0;

    // 表头：任务单编号
    this.rect(doc, x0, y, CONTENT_W, 30);
    this.cellText(doc, `任务单编号：${o.orderNo}`, x0, y, CONTENT_W);
    y += 30;

    // 行1：任务名称 | 验收时间
    this.rect(doc, x0, y, CONTENT_W, 34);
    this.cellText(doc, '任务名称：', x0, y, 90);
    this.cellText(doc, o.taskName, x0 + 90, y, CONTENT_W / 2 - 90);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + 34).stroke();
    this.cellText(doc, '验收时间：', x0 + CONTENT_W / 2, y, 90);
    this.cellText(doc, fmtDate(o.acceptanceAt), x0 + CONTENT_W / 2 + 90, y, CONTENT_W / 2 - 90);
    y += 34;

    // 行2：外协单位 | 施工工期
    this.rect(doc, x0, y, CONTENT_W, 34);
    this.cellText(doc, '外协单位：', x0, y, 90);
    this.cellText(doc, o.contractorName, x0 + 90, y, CONTENT_W / 2 - 90);
    doc.moveTo(x0 + CONTENT_W / 2, y).lineTo(x0 + CONTENT_W / 2, y + 34).stroke();
    this.cellText(doc, '施工工期：', x0 + CONTENT_W / 2, y, 90);
    this.cellText(doc, o.constructionDuration, x0 + CONTENT_W / 2 + 90, y, CONTENT_W / 2 - 90);
    y += 34;

    // 行3-6：验收内容 / 不良记录 / 验收情况及意见 / 验收结论（大文本区）
    const fields: [string, string | null][] = [
      ['验收内容', o.acceptanceContent],
      ['不良记录情况', o.defectRecord],
      ['验收情况及意见（实际完成工程量及质量情况，补充及整改意见）', o.acceptanceOpinion],
      ['验收结论（补充及整改完成情况）', o.acceptanceConclusion],
    ];
    for (const [label, val] of fields) {
      const h = 70;
      y = this.ensureSpace(doc, y, h);
      this.rect(doc, x0, y, CONTENT_W, h);
      this.cellText(doc, label + '：', x0, y, CONTENT_W);
      this.cellText(doc, val ?? '', x0, y + 22, CONTENT_W - 8);
      y += h;
    }

    // 行7：验收成员签字（大通栏，按 外协→业主 顺序）
    const signH = 120;
    y = this.ensureSpace(doc, y, signH);
    this.rect(doc, x0, y, CONTENT_W, signH);
    this.cellText(doc, '验收成员签字', x0, y, CONTENT_W, { align: 'center' });

    // 顺序：外协员工 → 外协负责人 → 现场代表 → 现场负责人 → 部门经理
    const orderRoles = [
      ROLE_CODE.CONTRACTOR_WORKER,
      ROLE_CODE.CONTRACTOR_LEADER,
      ROLE_CODE.OWNER_SITE_REP,
      ROLE_CODE.SITE_LEADER,
      ROLE_CODE.DEPT_MANAGER_SUPERVISING,
    ];
    const sigs = orderRoles
      .map((r) => data.signatures.find((s) => s.role === r))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    const innerTop = y + 26;
    if (sigs.length > 0) {
      const slotW = CONTENT_W / sigs.length;
      sigs.forEach((s, i) => {
        this.drawSignature(doc, this.toSig(s), x0 + slotW * i, innerTop, slotW, signH - 26);
      });
    }
    y += signH;

    y += 6;
    doc.font('fangsong').fontSize(9);
    doc.text('注：零星工程验收需外协单位签字或盖章；设备维修及保养服务类需外协单位提供盖章的服务报告或在验收单上签字盖章。', x0, y, { width: CONTENT_W });
  }

  // ---------------------------------------------------------------- 附件页

  private renderAttachmentPages(doc: Doc, data: ArchiveData): void {
    const images = data.attachments.filter((a) => a.kind === 'IMAGE' || a.kind === 'SEAL');
    const videos = data.attachments.filter((a) => a.kind === 'VIDEO');
    if (images.length === 0 && videos.length === 0) {
      return;
    }

    doc.addPage();
    let y = MARGIN;
    doc.font('hei').fontSize(14);
    doc.text('附件', MARGIN, y, { width: CONTENT_W, align: 'center' });
    y += 30;

    // 每张图片预留的最大显示高度（pt）。
    const IMG_MAX_H = 400;
    for (const img of images) {
      const label = img.kind === 'SEAL' ? '盖章件' : '图片取证';
      y = this.ensureSpace(doc, y, IMG_MAX_H + 40);
      doc.font('fangsong').fontSize(10).fillColor('#000');
      doc.text(`${label}（${fmtDateTime(img.createdAt)}）`, MARGIN, y, { width: CONTENT_W });
      y += 18;
      if (img.data) {
        try {
          doc.image(img.data, MARGIN, y, { fit: [CONTENT_W, IMG_MAX_H] });
          y += IMG_MAX_H + 10;
        } catch {
          y += 10;
        }
      }
    }

    for (const vid of videos) {
      doc.font('fangsong').fontSize(10).fillColor('#000');
      doc.text(`录像取证（${fmtDateTime(vid.createdAt)}）：见对象存储 ${vid.key}`, MARGIN, y, { width: CONTENT_W });
      y += 20;
    }
  }
}
