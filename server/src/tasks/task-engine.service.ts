import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Task,
  TaskStatus,
  TaskType,
} from '../domain/task.entity';
import { ApprovalStep, ApprovalAction } from '../domain/approval-step.entity';
import { Signature } from '../domain/signature.entity';
import { TaskSegment } from '../domain/task-segment.entity';
import { Config } from '../domain/config.entity';
import { ROLE_CODE, RoleCode } from '../domain/role.entity';
import {
  approvalChainForAmount,
  rolesForType,
  SIGN_ROLES_ACCEPTANCE,
  SIGN_ROLES_TASK,
} from './workflow.definition';

/** 默认金额阈值（5 万），后台可配（configs.fee_threshold）。 */
export const DEFAULT_FEE_THRESHOLD = 50000;

export interface CreateOrderInput {
  type: TaskType;
  projectId: number;
  groupId: number;
  creatorId: number;
  parentId?: number | null;
  contractorId?: number | null;
  amountEstimate?: string | number | null;
  source?: string;
  [key: string]: unknown;
}

export interface SubmitOrderInput {
  operatorId: number;
}

export interface ApproveInput {
  operatorId: number;
  role: RoleCode;
  approve: boolean;
  comment?: string | null;
}

export interface SignInput {
  operatorId: number;
  role: RoleCode;
  imageKey: string;
}

export interface UpsertSegmentInput {
  content: string;
}

@Injectable()
export class TaskEngineService {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    @InjectRepository(ApprovalStep)
    private readonly stepsRepository: Repository<ApprovalStep>,
    @InjectRepository(Signature)
    private readonly signaturesRepository: Repository<Signature>,
    @InjectRepository(TaskSegment)
    private readonly segmentsRepository: Repository<TaskSegment>,
    @InjectRepository(Config)
    private readonly configRepository: Repository<Config>,
  ) {}

  // ---------------------------------------------------------------- 发起

  async createTask(input: CreateOrderInput): Promise<Task> {
    const task = this.tasksRepository.create({
      type: input.type,
      projectId: input.projectId,
      groupId: input.groupId,
      creatorId: input.creatorId,
      parentId: input.parentId ?? null,
      contractorId: input.contractorId ?? null,
      amountEstimate: input.amountEstimate != null ? String(input.amountEstimate) : null,
      source: input.source ?? 'MANUAL',
      status: TaskStatus.DRAFT,
    });
    return this.tasksRepository.save(task);
  }

  // ---------------------------------------------------------------- 提交

  /**
   * 提交工单：草稿 → 审批/签署中。
   * 单据①按金额分支生成审批链并落 ApprovalStep；
   * 单据②③④生成签署节点（不落 step，签名由 Signature 收集）。
   */
  async submitTask(taskId: number, operatorId: number): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    if (task.creatorId !== operatorId) {
      throw new ForbiddenException('仅发起人可提交工单');
    }
    if (task.status !== TaskStatus.DRAFT) {
      throw new BadRequestException('仅草稿态可提交');
    }

    if (task.type === TaskType.APPROVAL) {
      const threshold = await this.getFeeThreshold();
      const chain = approvalChainForAmount(task.amountEstimate, threshold);
      const steps = chain.map((node) =>
        this.stepsRepository.create({
          taskId: task.id,
          stepRole: node.role,
          seq: node.seq,
          action: ApprovalAction.PENDING,
        }),
      );
      await this.stepsRepository.save(steps);
    }

    task.status = TaskStatus.IN_PROGRESS;
    return this.tasksRepository.save(task);
  }

  // ---------------------------------------------------------------- 审批

  /**
   * 单据①审批动作。按 seq 顺序串行推进：
   * 任一驳回 → 回草稿态，审批链作废（重提后从头生成）；全部通过 → 已完成。
   */
  async approveStep(taskId: number, input: ApproveInput): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    if (task.type !== TaskType.APPROVAL) {
      throw new BadRequestException('该单据类型不走审批链');
    }
    if (task.status !== TaskStatus.IN_PROGRESS) {
      throw new BadRequestException('当前状态不可审批');
    }

    const pending = await this.stepsRepository.find({
      where: { taskId: task.id, action: ApprovalAction.PENDING },
      order: { seq: 'ASC' },
    });
    const current = pending[0];
    if (!current) {
      throw new BadRequestException('无待处理审批节点');
    }
    if (current.stepRole !== input.role) {
      throw new ForbiddenException(
        `当前节点需角色 ${current.stepRole}，而非 ${input.role}`,
      );
    }

    current.assigneeId = input.operatorId;
    current.comment = input.comment ?? null;
    current.actedAt = new Date();
    current.action = input.approve ? ApprovalAction.APPROVED : ApprovalAction.REJECTED;
    await this.stepsRepository.save(current);

    if (!input.approve) {
      // 驳回：回草稿态；剩余未处理节点作废。
      await this.stepsRepository.update(
        { taskId: task.id, action: ApprovalAction.PENDING },
        { action: ApprovalAction.REJECTED, actedAt: new Date() },
      );
      task.status = TaskStatus.DRAFT;
      return this.tasksRepository.save(task);
    }

    const remaining = pending.slice(1);
    if (remaining.length === 0) {
      task.status = TaskStatus.COMPLETED;
      return this.tasksRepository.save(task);
    }
    return task;
  }

  // ---------------------------------------------------------------- 撤回

  /** 撤回：无任何审批动作前，发起人可将审批中单据退回草稿。 */
  async withdrawTask(taskId: number, operatorId: number): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    if (task.creatorId !== operatorId) {
      throw new ForbiddenException('仅发起人可撤回');
    }
    if (task.status !== TaskStatus.IN_PROGRESS) {
      throw new BadRequestException('仅审批/签署中可撤回');
    }

    const actedCount = await this.stepsRepository.count({
      where: { taskId: task.id, action: ApprovalAction.PENDING },
    });
    const totalSteps = await this.stepsRepository.count({ where: { taskId: task.id } });
    if (totalSteps > 0 && actedCount !== totalSteps) {
      throw new BadRequestException('已有审批动作，不可撤回');
    }

    task.status = TaskStatus.DRAFT;
    return this.tasksRepository.save(task);
  }

  // ---------------------------------------------------------------- 签名

  /**
   * 签名。同一人兼任多个签署角色时只签一次（task+user 唯一），
   * Signature.role 记录其签署角色；PDF 各栏位渲染同一签名图。
   */
  async signTask(taskId: number, input: SignInput): Promise<Signature> {
    const task = await this.mustGetTask(taskId);
    if (task.status !== TaskStatus.IN_PROGRESS) {
      throw new BadRequestException('仅审批/签署中可签名');
    }

    const allowed = this.signRolesFor(task);
    if (!allowed.includes(input.role)) {
      throw new ForbiddenException(`角色 ${input.role} 不在本单据签署角色集合内`);
    }

    const existing = await this.signaturesRepository.findOne({
      where: { taskId: task.id, userId: input.operatorId },
    });
    if (existing) {
      // 同人兼任：只保留一条签名记录，更新为当前签署角色。
      existing.role = input.role;
      existing.imageKey = input.imageKey;
      existing.signedAt = new Date();
      return this.signaturesRepository.save(existing);
    }

    const signature = this.signaturesRepository.create({
      taskId: task.id,
      userId: input.operatorId,
      role: input.role,
      imageKey: input.imageKey,
      signedAt: new Date(),
    });
    return this.signaturesRepository.save(signature);
  }

  /** 完成签署：所有签署角色均被覆盖后，工单 → 已完成。 */
  async completeSigning(taskId: number): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    if (task.status !== TaskStatus.IN_PROGRESS) {
      throw new BadRequestException('仅审批/签署中可完成签署');
    }
    const allowed = this.signRolesFor(task);
    const signatures = await this.signaturesRepository.find({
      where: { taskId: task.id },
    });
    const signedRoles = new Set(signatures.map((s) => s.role));
    const missing = allowed.filter((r) => !signedRoles.has(r));
    if (missing.length > 0) {
      throw new BadRequestException(`缺少签署角色：${missing.join(', ')}`);
    }
    task.status = TaskStatus.COMPLETED;
    return this.tasksRepository.save(task);
  }

  // ---------------------------------------------------------------- 单据③分段

  /**
   * 单据③分段填写：实际工作内容按作者分段锁定。
   * 可增改自己的段落，不能改他人的。
   */
  async upsertSegment(taskId: number, operatorId: number, input: UpsertSegmentInput): Promise<TaskSegment> {
    const task = await this.mustGetTask(taskId);
    if (task.type !== TaskType.QUANTITY) {
      throw new BadRequestException('仅工程量确认单支持分段填写');
    }
    const existing = await this.segmentsRepository.findOne({
      where: { taskId: task.id, authorId: operatorId },
    });
    if (existing) {
      existing.content = input.content;
      return this.segmentsRepository.save(existing);
    }
    const segment = this.segmentsRepository.create({
      taskId: task.id,
      authorId: operatorId,
      content: input.content,
    });
    return this.segmentsRepository.save(segment);
  }

  /** 更新他人段落（越权）→ 拒绝。 */
  async updateSegment(
    segmentId: number,
    operatorId: number,
    content: string,
  ): Promise<TaskSegment> {
    const segment = await this.segmentsRepository.findOne({ where: { id: segmentId } });
    if (!segment) {
      throw new NotFoundException('段落不存在');
    }
    if (segment.authorId !== operatorId) {
      throw new ForbiddenException('不能修改他人填写的段落');
    }
    segment.content = content;
    return this.segmentsRepository.save(segment);
  }

  // ---------------------------------------------------------------- 内部工具

  private async mustGetTask(taskId: number): Promise<Task> {
    const task = await this.tasksRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('工单不存在');
    }
    return task;
  }

  private signRolesFor(task: Task): RoleCode[] {
    if (task.type === TaskType.APPROVAL) {
      throw new BadRequestException('审批单不走签名收集');
    }
    if (task.type === TaskType.TASK) {
      return [...SIGN_ROLES_TASK];
    }
    if (task.type === TaskType.ACCEPTANCE) {
      return [...SIGN_ROLES_ACCEPTANCE];
    }
    return [...rolesForType(task.type)];
  }

  private async getFeeThreshold(): Promise<number> {
    const row = await this.configRepository.findOne({ where: { key: 'fee_threshold' } });
    if (!row) {
      return DEFAULT_FEE_THRESHOLD;
    }
    const parsed = Number(row.value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_FEE_THRESHOLD;
  }
}
