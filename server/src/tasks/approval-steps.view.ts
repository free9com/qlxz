import { TaskType } from '../domain/task.entity';
import { FlowSnapshot } from '../flow/flow-engine.service';
import { FlowHisTask } from '../flow/flow-his-task.entity';
import { FlowInstance, FlowStatus } from '../flow/flow-instance.entity';
import { NODE_TYPE } from '../flow/flow-node.entity';
import { SKIP_TYPE } from '../flow/flow-skip.entity';
import { FlowTask } from '../flow/flow-task.entity';

/**
 * 审批动作。与旧 `approval_steps.action` 的取值一致，属对外契约（前端按此判断）。
 */
export enum ApprovalAction {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

/**
 * 审批节点视图。
 *
 * **不是数据表**：由流程引擎的待办（`flow_tasks`）与历史（`flow_his_tasks`）
 * 现场投影而来。字段名与形状刻意与已下线的 `approval_steps` 实体保持一致，
 * 使详情接口（`TaskDetail.steps`）与前端无需任何改动。
 */
export interface ApprovalStepView {
  /** 列表 key：按审批链顺序生成（1 起），同一工单内唯一且跨次调用稳定。 */
  id: number;
  /** 所属工单 ID。 */
  taskId: number;
  /** 节点要求的角色编码。 */
  stepRole: string;
  /** 节点顺序（0 起）。 */
  seq: number;
  /** 实际处理人；未办理时为待办归属人（按角色生成的待办为空）。 */
  assigneeId: number | null;
  action: ApprovalAction;
  /** 处理意见（驳回时为驳回理由）。 */
  comment: string | null;
  /** 处理时间。 */
  actedAt: Date | null;
  /** 上次催办时间（仅未办结节点有值）。 */
  remindedAt: Date | null;
  /** 已催办次数（仅未办结节点有值）。 */
  remindCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/** 引擎 `describe()` 返回的视图（此处结构化声明，避免与引擎实现耦合）。 */
export interface FlowView {
  instance: FlowInstance;
  snapshot: FlowSnapshot;
  tasks: FlowTask[];
  history: FlowHisTask[];
}

/**
 * 把引擎视图投影成审批节点列表（单据①的审批链）。
 *
 * 规则与改造前 `TaskEngineService.syncApprovalSteps` 写库时逐字一致：
 * - 节点取自定义快照的中间节点，按 `seq` 升序；
 * - 有历史记录 → APPROVED（PASS）/ REJECTED（REJECT），带办理人、意见、时间；
 * - 有待办 → PENDING，带待办归属人；
 * - 整单被驳回时，尚未到达的节点一律标记 REJECTED（沿用「剩余节点作废」语义）；
 * - 非单据①（②③④ 的签署链）或无引擎实例（历史工单）→ 空数组。
 */
export function projectApprovalSteps(
  taskId: number,
  taskType: TaskType,
  view: FlowView | null,
): ApprovalStepView[] {
  // 审批链只属于单据①。②③④ 是承接上游单据数据的**下游单据**（parent_id 串联
  // ①→②→③→④ / B 线 ②→③→④），它们自己的引擎流程是签署链（节点同为 MIDDLE），
  // 不作为「审批链」暴露——与改造前「只有 ① 才会写 approval_steps」的行为一致。
  if (taskType !== TaskType.APPROVAL) return [];
  if (!view) return [];

  const { instance, snapshot, tasks, history } = view;
  const nodes = [...snapshot.nodes]
    .filter((n) => n.nodeType === NODE_TYPE.MIDDLE)
    .sort((a, b) => a.seq - b.seq);

  return nodes.map((node, index) => {
    const pending = tasks.find((t) => t.nodeCode === node.nodeCode);
    const done = history.find((h) => h.nodeCode === node.nodeCode);

    let action = ApprovalAction.PENDING;
    let assigneeId: number | null = null;
    let comment: string | null = null;
    let actedAt: Date | null = null;

    if (done) {
      action =
        done.skipType === SKIP_TYPE.PASS ? ApprovalAction.APPROVED : ApprovalAction.REJECTED;
      assigneeId = done.approverId;
      comment = done.message;
      actedAt = done.updatedAt ?? null;
    } else if (pending) {
      assigneeId = pending.assigneeId ?? null;
    } else if (instance.flowStatus === FlowStatus.REJECTED) {
      // 整单被驳回：尚未到达的节点一律作废，与真实办理的 REJECTED 区分。
      action = ApprovalAction.REJECTED;
    }

    return {
      id: index + 1,
      taskId,
      stepRole: node.permissionFlag ?? '',
      seq: index,
      assigneeId,
      action,
      comment,
      actedAt,
      remindedAt: pending?.remindedAt ?? null,
      remindCount: pending?.remindCount ?? 0,
      createdAt: pending?.createdAt ?? done?.createdAt ?? instance.createdAt,
      updatedAt: done?.updatedAt ?? pending?.updatedAt ?? instance.updatedAt,
    };
  });
}

/** 当前待办节点（尚未办理的第一步）；全部办结或未启动时返回 null。 */
export function currentPendingStep(
  steps: readonly ApprovalStepView[],
): ApprovalStepView | null {
  return steps.find((s) => s.action === ApprovalAction.PENDING) ?? null;
}
