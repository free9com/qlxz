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
import { FlowEngineService } from '../flow/flow-engine.service';
import { FlowStatus } from '../flow/flow-instance.entity';
import { NODE_TYPE } from '../flow/flow-node.entity';
import { FLOW_CODE } from '../flow/flow-definitions.seed';
import {
  rolesForType,
  SIGN_ROLES_ACCEPTANCE,
  SIGN_ROLES_TASK,
} from './workflow.definition';

/** 工单与流程实例之间的关联键。引擎只当不透明字符串使用。 */
export function businessIdOf(taskId: number): string {
  return `task:${taskId}`;
}

/** 默认金额阈值（5 万），后台可配（configs.fee_threshold）。 */
export const DEFAULT_FEE_THRESHOLD = 50000;

export interface CreateOrderInput {
  type: TaskType;
  projectId: number;
  groupId: number;
  creatorId: number;
  parentId?: number | null;
  companyId?: number | null;
  amountEstimate?: string | number | null;
  source?: string;
  /** 显式指定是否免费工单；不传则按 source 自动判定（B 线 = 免费）。 */
  isFree?: boolean;
  [key: string]: unknown;
}

/**
 * 是否 B 线来源（定时生成 / 项目管理员手动生成）。
 * B 线跳过单据①审批，即"免费工单"。
 */
export function isBLineSource(source: string | null | undefined): boolean {
  return source === 'SCHEDULED' || source === 'MANUAL_ADMIN';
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
  /**
   * 操作者持有的全部角色。兼任多角色时一次签署即覆盖其所有角色节点（Q10）；
   * 不传则按 `role` 单项处理。
   */
  roles?: string[];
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
    private readonly flowEngine: FlowEngineService,
  ) {}

  // ---------------------------------------------------------------- 发起

  async createTask(input: CreateOrderInput): Promise<Task> {
    const source = input.source ?? 'MANUAL';
    const task = this.tasksRepository.create({
      type: input.type,
      projectId: input.projectId,
      groupId: input.groupId,
      creatorId: input.creatorId,
      parentId: input.parentId ?? null,
      companyId: input.companyId ?? null,
      amountEstimate: input.amountEstimate != null ? String(input.amountEstimate) : null,
      source,
      // 免费工单：B 线（定时/管理员生成）免单据①审批；可与 source 一致地显式覆盖。
      isFree: input.isFree ?? isBLineSource(source),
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
      const amount = Number(task.amountEstimate ?? 0);
      const flowCode =
        amount >= threshold ? FLOW_CODE.APPROVAL_ABOVE : FLOW_CODE.APPROVAL_BELOW;
      // 重提：先作废上一轮实例，保证审批链从头生成（Q12）。
      await this.flowEngine.cancelByBusinessId(businessIdOf(task.id));
      await this.flowEngine.start({
        flowCode,
        businessId: businessIdOf(task.id),
        variable: { amount, feeThreshold: threshold },
      });
    } else {
      // 单据②③④：签署链（每个签署角色一个节点，按 PDF 渲染顺序串联）。
      await this.flowEngine.cancelByBusinessId(businessIdOf(task.id));
      await this.flowEngine.start({
        flowCode: this.flowCodeForType(task.type),
        businessId: businessIdOf(task.id),
      });
    }

    task.status = TaskStatus.IN_PROGRESS;
    const saved = await this.tasksRepository.save(task);
    if (task.type === TaskType.APPROVAL) {
      await this.syncApprovalSteps(saved);
    }
    return saved;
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

    const view = await this.flowEngine.describe(businessIdOf(task.id));
    if (!view) {
      throw new BadRequestException('审批流程未启动，无法审批');
    }
    const target = view.tasks.find((t) => {
      if (!t.permissionFlag) return true;
      const allowed = t.permissionFlag.split(',').map((r) => r.trim()).filter(Boolean);
      return allowed.length === 0 || allowed.includes(input.role);
    });
    if (!target) {
      const expected = view.tasks
        .map((t) => t.permissionFlag)
        .filter((f): f is string => !!f)
        .join(' / ');
      throw new ForbiddenException(`当前节点需角色 ${expected}，而非 ${input.role}`);
    }

    await this.flowEngine.complete({
      taskId: target.id,
      operatorId: input.operatorId,
      approve: input.approve,
      message: input.comment ?? null,
      role: input.role,
    });

    // 流程态 → 工单业务态：工单状态只表达业务含义，不编码审批进度。
    const after = await this.flowEngine.findByBusinessId(businessIdOf(task.id));
    if (after?.flowStatus === FlowStatus.COMPLETED) {
      task.status = TaskStatus.COMPLETED;
    } else if (after?.flowStatus === FlowStatus.REJECTED) {
      task.status = TaskStatus.DRAFT; // 驳回回草稿，待发起人修改后重提
    } else {
      task.status = TaskStatus.IN_PROGRESS;
    }

    const saved = await this.tasksRepository.save(task);
    await this.syncApprovalSteps(saved);
    return saved;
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

    // 单据①走引擎：已有任何办理痕迹即不可撤回（Q12）。
    if (task.type === TaskType.APPROVAL) {
      const view = await this.flowEngine.describe(businessIdOf(task.id));
      if (view && view.history.length > 0) {
        throw new BadRequestException('已有审批动作，不可撤回');
      }
      await this.flowEngine.cancelByBusinessId(businessIdOf(task.id));
      task.status = TaskStatus.DRAFT;
      const saved = await this.tasksRepository.save(task);
      await this.syncApprovalSteps(saved);
      return saved;
    }

    // 单据②③④ 仍走签名集合（ticket 08 迁移）。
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
    const savedSignature = await this.signaturesRepository.save(signature);

    // 推进引擎：完成本次签署人命中的所有签署节点（兼任多角色一次签完）。
    await this.advanceSigning(task, input);
    return savedSignature;
  }

  /**
   * 推进签署链：完成当前用户命中的所有待办节点，全部签完后工单转已完成。
   *
   * 兼任多角色的用户一次签署即覆盖其所有角色节点（Q10），
   * 与 `signatures` 表「同人只留一条记录」的行为保持一致。
   */
  private async advanceSigning(task: Task, input: SignInput): Promise<void> {
    if (task.type === TaskType.APPROVAL) return; // 审批单走 approveStep
    const view = await this.flowEngine.describe(businessIdOf(task.id));
    if (!view) return; // 未走引擎的旧工单，保持原行为

    const roles = new Set<string>(input.roles ?? [input.role]);
    roles.add(input.role);
    const targets = view.tasks.filter((t) => {
      if (!t.permissionFlag) return true;
      const allowed = t.permissionFlag.split(',').map((r) => r.trim()).filter(Boolean);
      return allowed.length === 0 || allowed.some((r) => roles.has(r));
    });
    if (targets.length === 0) return;

    for (const target of targets) {
      await this.flowEngine.complete({
        taskId: target.id,
        operatorId: input.operatorId,
        approve: true,
        role: input.role,
      });
    }

    const after = await this.flowEngine.findByBusinessId(businessIdOf(task.id));
    if (after?.flowStatus === FlowStatus.COMPLETED && task.status === TaskStatus.IN_PROGRESS) {
      task.status = TaskStatus.COMPLETED;
      await this.tasksRepository.save(task);
    }
  }

  /** 单据类型 → 签署流程编码。 */
  private flowCodeForType(type: TaskType): string {
    switch (type) {
      case TaskType.TASK:
        return FLOW_CODE.TASK_SIGN;
      case TaskType.QUANTITY:
        return FLOW_CODE.QUANTITY_SIGN;
      case TaskType.ACCEPTANCE:
        return FLOW_CODE.ACCEPTANCE_SIGN;
      default:
        throw new BadRequestException(`单据类型 ${type} 无对应流程定义`);
    }
  }

  /** 完成签署：所有签署角色均被覆盖后，工单 → 已完成。 */
  async completeSigning(taskId: number): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    // 引擎已在最后一次签署时判定齐备并转已完成，此处幂等返回。
    if (task.status === TaskStatus.COMPLETED) {
      return task;
    }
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

  /**
   * 把引擎里的流程状态投影回 `approval_steps`，供详情展示与 PDF 存档读取。
   *
   * 引擎是唯一真相，本表只是投影：每次流转后整表重建。
   * 节点按定义快照的 seq 排序；有待办 = PENDING，有历史 = APPROVED/REJECTED；
   * 历史中「驳回作废」的记录（无办理人）也落成 REJECTED，与真实办理区分。
   */
  private async syncApprovalSteps(task: Task): Promise<void> {
    const view = await this.flowEngine.describe(businessIdOf(task.id));
    await this.stepsRepository.delete({ taskId: task.id });
    if (!view) return;

    const { snapshot, tasks, history } = view;
    const nodes = [...snapshot.nodes]
      .filter((n) => n.nodeType === NODE_TYPE.MIDDLE)
      .sort((a, b) => a.seq - b.seq);

    const rows = nodes.map((node, index) => {
      const pending = tasks.find((t) => t.nodeCode === node.nodeCode);
      const done = history.find((h) => h.nodeCode === node.nodeCode);
      let action = ApprovalAction.PENDING;
      let assigneeId: number | null = null;
      let comment: string | null = null;
      let actedAt: Date | null = null;

      if (done) {
        action =
          done.skipType === 'PASS' ? ApprovalAction.APPROVED : ApprovalAction.REJECTED;
        assigneeId = done.approverId;
        comment = done.message;
        actedAt = done.updatedAt ?? null;
      } else if (pending) {
        assigneeId = pending.assigneeId ?? null;
      } else if (view.instance.flowStatus === FlowStatus.REJECTED) {
        // 整单被驳回：尚未到达的节点一律作废（沿用既有「剩余节点作废」语义）。
        action = ApprovalAction.REJECTED;
      }

      return this.stepsRepository.create({
        taskId: task.id,
        stepRole: node.permissionFlag ?? '',
        seq: index,
        assigneeId,
        comment,
        actedAt,
        action,
      });
    });

    if (rows.length > 0) {
      await this.stepsRepository.save(rows);
    }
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

  /**
   * 当前金额阈值（configs.fee_threshold，默认 50000 元）。
   * 公开以便定时工单等"未填具体金额"流程也能据此写入 amountEstimate 占位。
   */
  async getFeeThreshold(): Promise<number> {
    const row = await this.configRepository.findOne({ where: { key: 'fee_threshold' } });
    if (!row) {
      return DEFAULT_FEE_THRESHOLD;
    }
    const parsed = Number(row.value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_FEE_THRESHOLD;
  }
}
