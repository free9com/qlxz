import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { ApprovalStep } from '../domain/approval-step.entity';
import { businessIdOf } from '../tasks/task-engine.service';
import { FlowEngineService } from '../flow/flow-engine.service';
import { NODE_TYPE } from '../flow/flow-node.entity';
import { Signature } from '../domain/signature.entity';
import { TaskSegment } from '../domain/task-segment.entity';
import { Attachment, AttachmentKind } from '../domain/attachment.entity';
import { Company } from '../domain/company.entity';
import { Config } from '../domain/config.entity';
import { User } from '../users/user.entity';
import { StorageService } from '../chat/storage.service';
import { PdfRendererService } from './pdf-renderer.service';
import { ArchiveData } from './archive.types';
import { DEFAULT_FEE_THRESHOLD } from '../tasks/task-engine.service';

/**
 * PDF 归档编排（T08）。
 * - 从已完成工单聚合渲染数据（含签名图/附件 Buffer）
 * - 调用渲染器生成 PDF，存入对象存储
 * - 更新工单状态 COMPLETED → ARCHIVED，记录 archive_key/archived_at
 */
@Injectable()
export class ArchiveService {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    @InjectRepository(ApprovalStep)
    private readonly stepsRepository: Repository<ApprovalStep>,
    @InjectRepository(Signature)
    private readonly signaturesRepository: Repository<Signature>,
    @InjectRepository(TaskSegment)
    private readonly segmentsRepository: Repository<TaskSegment>,
    @InjectRepository(Attachment)
    private readonly attachmentsRepository: Repository<Attachment>,
    @InjectRepository(Company)
    private readonly companiesRepository: Repository<Company>,
    @InjectRepository(Config)
    private readonly configRepository: Repository<Config>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly storageService: StorageService,
    private readonly renderer: PdfRendererService,
    private readonly flowEngine: FlowEngineService,
  ) {}

  /**
   * 归档工单：COMPLETED → 生成 PDF → 存对象存储 → ARCHIVED。
   * 幂等：已归档直接返回；非已完成态抛错。
   */
  async archive(taskId: number): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    if (task.status === TaskStatus.ARCHIVED && task.archiveKey) {
      return task;
    }
    if (task.status !== TaskStatus.COMPLETED) {
      throw new BadRequestException('仅已完成工单可归档');
    }

    const data = await this.buildArchiveData(task);
    const pdf = await this.renderer.render(data);

    const key = `pdf/task-${task.id}-${Date.now()}.pdf`;
    await this.storageService.put('FILE', pdf, 'pdf');

    task.status = TaskStatus.ARCHIVED;
    task.archiveKey = key;
    task.archivedAt = new Date();
    return this.tasksRepository.save(task);
  }

  /** 下载归档 PDF（返回 Buffer，供 HTTP 响应流）。 */
  async getPdf(taskId: number): Promise<{ filename: string; buffer: Buffer }> {
    const task = await this.mustGetTask(taskId);
    if (!task.archiveKey) {
      throw new BadRequestException('工单尚未归档');
    }
    const buffer = await this.storageService.get(task.archiveKey);
    return { filename: `${task.orderNo || task.id}.pdf`, buffer };
  }

  // ---------------------------------------------------------------- 数据聚合

  private async buildArchiveData(task: Task): Promise<ArchiveData> {
    const [steps, signatures, segments, attachments] = await Promise.all([
      this.stepsRepository.find({ where: { taskId: task.id }, order: { seq: 'ASC' } }),
      this.signaturesRepository.find({ where: { taskId: task.id }, order: { signedAt: 'ASC' } }),
      this.segmentsRepository.find({ where: { taskId: task.id }, order: { seq: 'ASC', id: 'ASC' } }),
      this.attachmentsRepository.find({ where: { taskId: task.id }, order: { id: 'ASC' } }),
    ]);

    // 用户姓名映射（签名人 / 审批人 / 段落作者）
    const approvalRenders = await this.buildApprovalRenders(task);
    const userIds = new Set<number>();
    for (const s of signatures) userIds.add(s.userId);
    for (const ap of approvalRenders) if (ap.approverId) userIds.add(ap.approverId);
    for (const st of steps) if (st.assigneeId) userIds.add(st.assigneeId);
    for (const seg of segments) userIds.add(seg.authorId);
    const users = await this.usersRepository.findByIds([...userIds]);
    const nameOf = new Map(users.map((u) => [u.id, u.name]));

    // 签名渲染数据（含图片 Buffer）
    const signatureRenders = await Promise.all(
      signatures.map(async (s) => ({
        role: s.role,
        name: nameOf.get(s.userId) ?? '',
        image: await this.safeGetImage(s.imageKey),
        signedAt: s.signedAt,
      })),
    );

    // 审批链渲染数据：改从流程引擎的历史任务映射，形状与渲染器期望完全一致。
    const approvals = approvalRenders.map((ap) => ({
      role: ap.role,
      name: ap.approverId ? nameOf.get(ap.approverId) ?? '' : '',
      comment: ap.comment,
      actedAt: ap.actedAt,
    }));

    // 段落渲染数据
    const segRenders = segments.map((seg) => ({
      authorName: nameOf.get(seg.authorId) ?? '',
      content: seg.content,
    }));

    // 附件渲染数据（图片/盖章件读 Buffer；视频仅列说明）
    const attachmentRenders = await Promise.all(
      attachments.map(async (a) => ({
        kind: a.kind,
        key: a.key,
        data: a.kind === AttachmentKind.VIDEO ? null : await this.safeGetImage(a.key),
        createdAt: a.createdAt,
      })),
    );

    const company = task.companyId
      ? await this.companiesRepository.findOne({ where: { id: task.companyId } })
      : null;

    const belowThreshold = task.type === TaskType.APPROVAL
      ? Number(task.amountEstimate ?? 0) < (await this.getFeeThreshold())
      : true;

    return {
      task: {
        type: task.type,
        orderNo: task.orderNo,
        taskName: task.taskName,
        taskCategory: task.taskCategory,
        plannedStartAt: task.plannedStartAt,
        siteLocation: task.siteLocation,
        contractNo: task.contractNo,
        companyName: company?.name ?? '',
        settlementMethod: task.settlementMethod,
        taskContent: task.taskContent,
        amountEstimate: task.amountEstimate,
        handlingDept: task.handlingDept,
        handlerName: task.handlerName,
        acceptanceAt: task.acceptanceAt,
        constructionDuration: task.constructionDuration,
        acceptanceContent: task.acceptanceContent,
        defectRecord: task.defectRecord,
        acceptanceOpinion: task.acceptanceOpinion,
        acceptanceConclusion: task.acceptanceConclusion,
        createdAt: task.createdAt,
      },
      approvals,
      signatures: signatureRenders,
      segments: segRenders,
      attachments: attachmentRenders,
      belowThreshold,
    };
  }

  /**
   * 从流程引擎的历史任务映射出审批链渲染数据（单据①）。
   *
   * 节点取自定义快照的办理节点并按 seq 排序，与改造前 `approval_steps` 的顺序一致；
   * 已办理的取办理人与意见，未办理的留空。渲染器看到的 `ApprovalRender[]` 形状不变。
   * 无引擎实例时（历史工单 / 非审批单）返回空数组。
   */
  private async buildApprovalRenders(
    task: Task,
  ): Promise<Array<{ role: string; approverId: number | null; comment: string | null; actedAt: Date | null }>> {
    if (task.type !== TaskType.APPROVAL) return [];
    const view = await this.flowEngine.describe(businessIdOf(task.id));
    if (!view) return [];

    return view.snapshot.nodes
      .filter((n) => n.nodeType === NODE_TYPE.MIDDLE)
      .sort((a, b) => a.seq - b.seq)
      .map((node) => {
        const done = view.history.find((h) => h.nodeCode === node.nodeCode);
        return {
          role: node.permissionFlag ?? '',
          approverId: done?.approverId ?? null,
          comment: done?.message ?? null,
          actedAt: done?.updatedAt ?? null,
        };
      });
  }

  /** 读取对象存储图片，失败返回 null（降级）。 */
  private async safeGetImage(key: string): Promise<Buffer | null> {
    try {
      return await this.storageService.get(key);
    } catch {
      return null;
    }
  }

  private async getFeeThreshold(): Promise<number> {
    const row = await this.configRepository.findOne({ where: { key: 'fee_threshold' } });
    if (!row) return DEFAULT_FEE_THRESHOLD;
    const parsed = Number(row.value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_FEE_THRESHOLD;
  }

  private async mustGetTask(taskId: number): Promise<Task> {
    const task = await this.tasksRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('工单不存在');
    }
    return task;
  }
}
