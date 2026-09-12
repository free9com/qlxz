import { TaskType } from '../domain/task.entity';
import { FlowStatus } from '../flow/flow-instance.entity';
import { NODE_TYPE } from '../flow/flow-node.entity';
import { SKIP_TYPE } from '../flow/flow-skip.entity';
import {
  ApprovalAction,
  currentPendingStep,
  FlowView,
  projectApprovalSteps,
} from './approval-steps.view';

/** 一个办理节点的最小描述。 */
interface NodeSpec {
  nodeCode: string;
  permissionFlag: string | null;
  seq: number;
}

interface PendingSpec {
  id: number;
  nodeCode: string;
  assigneeId?: number | null;
  remindCount?: number;
}

interface DoneSpec {
  id: number;
  nodeCode: string;
  approverId: number | null;
  skipType: string;
  message?: string | null;
}

/** 构造引擎 `describe()` 的视图（只填投影会用到的字段）。 */
function makeView(opts: {
  flowStatus?: FlowStatus;
  nodes?: NodeSpec[];
  pending?: PendingSpec[];
  done?: DoneSpec[];
}): FlowView {
  const nodes = opts.nodes ?? [
    { nodeCode: 'm1', permissionFlag: 'ROLE_A', seq: 1 },
    { nodeCode: 'm2', permissionFlag: 'ROLE_B', seq: 2 },
  ];
  const createdAt = new Date('2026-09-01T08:00:00Z');
  const updatedAt = new Date('2026-09-01T09:00:00Z');

  return {
    instance: {
      flowStatus: opts.flowStatus ?? FlowStatus.RUNNING,
      createdAt,
      updatedAt,
    } as unknown as FlowView['instance'],
    snapshot: {
      nodes: [
        { nodeCode: 'start', nodeName: '发起', nodeType: NODE_TYPE.START, permissionFlag: null, nodeRatio: null, seq: 0 },
        ...nodes.map((n) => ({
          nodeCode: n.nodeCode,
          nodeName: n.nodeCode,
          nodeType: NODE_TYPE.MIDDLE,
          permissionFlag: n.permissionFlag,
          nodeRatio: null,
          seq: n.seq,
        })),
        { nodeCode: 'end', nodeName: '结束', nodeType: NODE_TYPE.END, permissionFlag: null, nodeRatio: null, seq: 99 },
      ],
      skips: [],
    },
    tasks: (opts.pending ?? []).map((p) => ({
      id: p.id,
      nodeCode: p.nodeCode,
      assigneeId: p.assigneeId ?? null,
      remindCount: p.remindCount ?? 0,
      remindedAt: null,
      flowStatus: FlowStatus.RUNNING,
      createdAt,
      updatedAt,
    })) as unknown as FlowView['tasks'],
    history: (opts.done ?? []).map((d) => ({
      id: d.id,
      nodeCode: d.nodeCode,
      approverId: d.approverId,
      skipType: d.skipType,
      message: d.message ?? null,
      createdAt,
      updatedAt,
    })) as unknown as FlowView['history'],
  };
}

const APPROVAL = TaskType.APPROVAL;

describe('projectApprovalSteps', () => {
  it('无引擎实例时返回空数组', () => {
    expect(projectApprovalSteps(7, APPROVAL, null)).toEqual([]);
  });

  it('非单据①返回空数组（②③④ 的引擎节点是签署节点，不是审批链）', () => {
    const view = makeView({ pending: [{ id: 1, nodeCode: 'm1' }] });
    expect(projectApprovalSteps(7, TaskType.TASK, view)).toEqual([]);
    expect(projectApprovalSteps(7, TaskType.QUANTITY, view)).toEqual([]);
    expect(projectApprovalSteps(7, TaskType.ACCEPTANCE, view)).toEqual([]);
  });

  it('形状与旧 approval_steps 一致：字段齐备，前端无需改动', () => {
    const steps = projectApprovalSteps(
      7,
      APPROVAL,
      makeView({ pending: [{ id: 100, nodeCode: 'm1', assigneeId: 42 }] }),
    );

    expect(steps).toHaveLength(2);
    expect(Object.keys(steps[0]).sort()).toEqual(
      [
        'actedAt',
        'action',
        'assigneeId',
        'comment',
        'createdAt',
        'id',
        'remindCount',
        'remindedAt',
        'seq',
        'stepRole',
        'taskId',
        'updatedAt',
      ].sort(),
    );
    expect(steps[0].taskId).toBe(7);
    expect(steps[0].stepRole).toBe('ROLE_A');
  });

  it('列表 key 唯一且从 1 起（PC 端 Table rowKey="id"）', () => {
    const steps = projectApprovalSteps(7, APPROVAL, makeView({}));
    expect(steps.map((s) => s.id)).toEqual([1, 2]);
  });

  it('节点按 seq 升序，seq 为 0 起的下标', () => {
    const steps = projectApprovalSteps(
      7,
      APPROVAL,
      makeView({
        nodes: [
          { nodeCode: 'later', permissionFlag: 'ROLE_B', seq: 5 },
          { nodeCode: 'earlier', permissionFlag: 'ROLE_A', seq: 2 },
        ],
      }),
    );
    expect(steps.map((s) => s.stepRole)).toEqual(['ROLE_A', 'ROLE_B']);
    expect(steps.map((s) => s.seq)).toEqual([0, 1]);
  });

  it('有待办 → PENDING，带归属人与催办状态', () => {
    const steps = projectApprovalSteps(
      7,
      APPROVAL,
      makeView({
        pending: [{ id: 100, nodeCode: 'm1', assigneeId: 42, remindCount: 1 }],
      }),
    );

    expect(steps[0]).toMatchObject({
      action: ApprovalAction.PENDING,
      assigneeId: 42,
      remindCount: 1,
      comment: null,
      actedAt: null,
    });
  });

  it('历史 PASS → APPROVED，带办理人 / 意见 / 时间', () => {
    const steps = projectApprovalSteps(
      7,
      APPROVAL,
      makeView({
        done: [{ id: 200, nodeCode: 'm1', approverId: 10, skipType: SKIP_TYPE.PASS, message: '同意' }],
        pending: [{ id: 100, nodeCode: 'm2', assigneeId: 42 }],
      }),
    );

    expect(steps[0].action).toBe(ApprovalAction.APPROVED);
    expect(steps[0].assigneeId).toBe(10);
    expect(steps[0].comment).toBe('同意');
    expect(steps[0].actedAt).not.toBeNull();
    expect(steps[1].action).toBe(ApprovalAction.PENDING);
  });

  it('历史 REJECT → REJECTED（真实办理）', () => {
    const steps = projectApprovalSteps(
      7,
      APPROVAL,
      makeView({
        flowStatus: FlowStatus.REJECTED,
        done: [
          { id: 200, nodeCode: 'm1', approverId: 10, skipType: SKIP_TYPE.PASS },
          { id: 201, nodeCode: 'm2', approverId: 11, skipType: SKIP_TYPE.REJECT, message: '金额不符' },
        ],
      }),
    );

    expect(steps[1].action).toBe(ApprovalAction.REJECTED);
    expect(steps[1].assigneeId).toBe(11);
    expect(steps[1].comment).toBe('金额不符');
  });

  it('整单被驳回时，尚未到达的节点标记为 REJECTED（剩余节点作废）', () => {
    const steps = projectApprovalSteps(
      7,
      APPROVAL,
      makeView({
        flowStatus: FlowStatus.REJECTED,
        done: [{ id: 200, nodeCode: 'm1', approverId: 10, skipType: SKIP_TYPE.REJECT }],
      }),
    );

    expect(steps.map((s) => s.action)).toEqual([
      ApprovalAction.REJECTED,
      ApprovalAction.REJECTED, // 未到达 ← 作废
    ]);
    // 作废节点没有办理人，可与真实办理区分
    expect(steps[1].assigneeId).toBeNull();
  });
});

describe('currentPendingStep', () => {
  it('取第一个未办理节点', () => {
    const steps = projectApprovalSteps(
      7,
      APPROVAL,
      makeView({
        done: [{ id: 200, nodeCode: 'm1', approverId: 10, skipType: SKIP_TYPE.PASS }],
        pending: [{ id: 100, nodeCode: 'm2', assigneeId: 42 }],
      }),
    );
    expect(currentPendingStep(steps)?.stepRole).toBe('ROLE_B');
  });

  it('全部办结时返回 null', () => {
    expect(currentPendingStep([])).toBeNull();
  });
});
