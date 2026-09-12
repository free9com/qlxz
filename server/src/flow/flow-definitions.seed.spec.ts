import {
  SIGN_ROLES_ACCEPTANCE,
  SIGN_ROLES_QUANTITY,
  SIGN_ROLES_TASK,
} from '../tasks/workflow.definition';
import { ROLE_CODE } from '../domain/role.entity';
import { NODE_TYPE } from './flow-node.entity';
import { SKIP_TYPE } from './flow-skip.entity';
import {
  DEFAULT_FLOW_DEFINITIONS,
  FLOW_CODE,
  SeedDefinition,
} from './flow-definitions.seed';

function seedOf(flowCode: string): SeedDefinition {
  const def = DEFAULT_FLOW_DEFINITIONS.find((d) => d.flowCode === flowCode);
  if (!def) throw new Error(`种子定义缺失：${flowCode}`);
  return def;
}

/** 按 seq 升序取中间节点（办理节点）的角色序列。 */
function approvalRoles(def: SeedDefinition): string[] {
  return def.nodes
    .filter((n) => n.nodeType === NODE_TYPE.MIDDLE)
    .sort((a, b) => a.seq - b.seq)
    .map((n) => n.permissionFlag ?? '');
}

function parseRoles(flag: string | null): string[] {
  return (flag ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);
}

/** 单据① <阈值 链：主管经理 → 合同经理 → 主管副总 → 合同副总。 */
const EXPECTED_APPROVAL_BELOW = [
  ROLE_CODE.DEPT_MANAGER_SUPERVISING,
  ROLE_CODE.DEPT_MANAGER_CONTRACT,
  ROLE_CODE.VP_SUPERVISING,
  ROLE_CODE.VP_CONTRACT,
];

/** 单据① ≥阈值 链：主管经理 → 合同经理 → 分管领导 → 总经理。 */
const EXPECTED_APPROVAL_ABOVE = [
  ROLE_CODE.DEPT_MANAGER_SUPERVISING,
  ROLE_CODE.DEPT_MANAGER_CONTRACT,
  ROLE_CODE.DIVISION_LEADER,
  ROLE_CODE.GENERAL_MANAGER,
];

describe('流程种子定义与固化流程语义一致', () => {
  it('①低于阈值：审批链为 主管经理→合同经理→主管副总→合同副总', () => {
    expect(approvalRoles(seedOf(FLOW_CODE.APPROVAL_BELOW))).toEqual(
      EXPECTED_APPROVAL_BELOW,
    );
  });

  it('①达到阈值：审批链为 主管经理→合同经理→分管领导→总经理', () => {
    expect(approvalRoles(seedOf(FLOW_CODE.APPROVAL_ABOVE))).toEqual(
      EXPECTED_APPROVAL_ABOVE,
    );
  });

  it('②任务单：签署链与 SIGN_ROLES_TASK 一致（含顺序）', () => {
    expect(approvalRoles(seedOf(FLOW_CODE.TASK_SIGN))).toEqual([...SIGN_ROLES_TASK]);
  });

  it('③工程量确认单：签署链与 SIGN_ROLES_QUANTITY 一致（含顺序）', () => {
    expect(approvalRoles(seedOf(FLOW_CODE.QUANTITY_SIGN))).toEqual([...SIGN_ROLES_QUANTITY]);
  });

  it('④完工验收单：签署链与 SIGN_ROLES_ACCEPTANCE 一致（含顺序）', () => {
    expect(approvalRoles(seedOf(FLOW_CODE.ACCEPTANCE_SIGN))).toEqual([...SIGN_ROLES_ACCEPTANCE]);
  });

  it('签署链按角色拆节点，每个节点只配一个角色（非会签比例）', () => {
    for (const code of [FLOW_CODE.TASK_SIGN, FLOW_CODE.QUANTITY_SIGN, FLOW_CODE.ACCEPTANCE_SIGN]) {
      const nodes = seedOf(code).nodes.filter((n) => n.nodeType === NODE_TYPE.MIDDLE);
      expect(nodes.length).toBeGreaterThan(0);
      for (const node of nodes) {
        expect(parseRoles(node.permissionFlag)).toHaveLength(1);
        expect(node.nodeRatio ?? null).toBeNull();
      }
    }
  });
});

describe('流程种子定义自身完整性', () => {
  it('五条定义齐备且流程编码唯一', () => {
    expect(DEFAULT_FLOW_DEFINITIONS).toHaveLength(5);
    const codes = DEFAULT_FLOW_DEFINITIONS.map((d) => d.flowCode);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it.each(DEFAULT_FLOW_DEFINITIONS.map((d) => [d.flowCode, d] as const))(
    '%s 有且仅有一个开始与一个结束节点',
    (_code, def) => {
      expect(def.nodes.filter((n) => n.nodeType === NODE_TYPE.START)).toHaveLength(1);
      expect(def.nodes.filter((n) => n.nodeType === NODE_TYPE.END)).toHaveLength(1);
    },
  );

  it.each(DEFAULT_FLOW_DEFINITIONS.map((d) => [d.flowCode, d] as const))(
    '%s 的节点编码唯一',
    (_code, def) => {
      const codes = def.nodes.map((n) => n.nodeCode);
      expect(new Set(codes).size).toBe(codes.length);
    },
  );

  it.each(DEFAULT_FLOW_DEFINITIONS.map((d) => [d.flowCode, d] as const))(
    '%s 的跳转两端节点都存在',
    (_code, def) => {
      const codes = new Set(def.nodes.map((n) => n.nodeCode));
      for (const skip of def.skips) {
        expect(codes.has(skip.nowNodeCode)).toBe(true);
        expect(codes.has(skip.nextNodeCode)).toBe(true);
      }
    },
  );

  it.each(DEFAULT_FLOW_DEFINITIONS.map((d) => [d.flowCode, d] as const))(
    '%s 从开始节点可达结束节点',
    (_code, def) => {
      const edges = def.skips.filter((s) => s.skipType === (SKIP_TYPE.PASS as string));
      const adjacency = new Map<string, string[]>();
      for (const e of edges) {
        adjacency.set(e.nowNodeCode, [...(adjacency.get(e.nowNodeCode) ?? []), e.nextNodeCode]);
      }
      const seen = new Set<string>();
      const stack = ['start'];
      while (stack.length > 0) {
        const code = stack.pop() as string;
        if (seen.has(code)) continue;
        seen.add(code);
        for (const next of adjacency.get(code) ?? []) stack.push(next);
      }
      expect(seen.has('end')).toBe(true);
    },
  );
});

describe('流程种子定义 · PDF 落位元数据（Q17）', () => {
  function pdfSlotOf(flowCode: string, nodeCode: string): { slot: string; row: number } {
    const node = seedOf(flowCode).nodes.find((n) => n.nodeCode === nodeCode);
    if (!node?.ext) throw new Error(`节点 ${nodeCode} 未配落位元数据`);
    return JSON.parse(node.ext) as { slot: string; row: number };
  }

  it('低于阈值：两位副总落在同一栏「分管领导审批」，行号不同', () => {
    const vp1 = pdfSlotOf(FLOW_CODE.APPROVAL_BELOW, 'vp_supervising');
    const vp2 = pdfSlotOf(FLOW_CODE.APPROVAL_BELOW, 'vp_contract');
    expect(vp1.slot).toBe('DIVISION_LEADER');
    expect(vp2.slot).toBe('DIVISION_LEADER');
    expect(vp1.row).not.toBe(vp2.row);
  });

  it('低于阈值：两名经理分处「使用部门意见」与「实施部门意见」栏', () => {
    expect(pdfSlotOf(FLOW_CODE.APPROVAL_BELOW, 'dept_manager_supervising').slot).toBe('USING_DEPT');
    expect(pdfSlotOf(FLOW_CODE.APPROVAL_BELOW, 'dept_manager_contract').slot).toBe('IMPL_DEPT');
  });

  it('达到阈值：分管领导与总经理分处不同栏，总经理栏不被低额链占用', () => {
    expect(pdfSlotOf(FLOW_CODE.APPROVAL_ABOVE, 'division_leader').slot).toBe('DIVISION_LEADER');
    expect(pdfSlotOf(FLOW_CODE.APPROVAL_ABOVE, 'general_manager').slot).toBe('GENERAL_MANAGER');
    const belowSlots = seedOf(FLOW_CODE.APPROVAL_BELOW)
      .nodes.filter((n) => n.ext)
      .map((n) => JSON.parse(n.ext as string).slot as string);
    expect(belowSlots).not.toContain('GENERAL_MANAGER');
  });
});

describe('流程种子定义不硬编码金额阈值', () => {
  it('任何跳转条件都不出现具体金额数字', () => {
    for (const def of DEFAULT_FLOW_DEFINITIONS) {
      for (const skip of def.skips) {
        if (!skip.skipCondition) continue;
        expect(skip.skipCondition).not.toMatch(/\d{4,}/);
      }
    }
  });

  it('① 的两条链靠 flowCode 区分，而非靠条件表达式', () => {
    for (const code of [FLOW_CODE.APPROVAL_BELOW, FLOW_CODE.APPROVAL_ABOVE]) {
      for (const skip of seedOf(code).skips) {
        expect(skip.skipCondition ?? null).toBeNull();
      }
    }
  });
});
