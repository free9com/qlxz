import { ROLE_CODE } from '../domain/role.entity';
import { NODE_TYPE } from './flow-node.entity';
import { SKIP_TYPE, SkipType } from './flow-skip.entity';

/** 种子节点定义。 */
export interface SeedNode {
  nodeCode: string;
  nodeName: string;
  nodeType: number;
  /** 办理角色编码，多个用逗号分隔（会签节点）。 */
  permissionFlag: string | null;
  nodeRatio: string | null;
  seq: number;
  /** 节点扩展属性（JSON）：目前存 PDF 落位 `{ slot, row }`。 */
  ext: string | null;
}

export interface SeedSkip {
  nowNodeCode: string;
  nextNodeCode: string;
  skipType: SkipType;
  skipCondition: string | null;
}

export interface SeedDefinition {
  flowCode: string;
  flowName: string;
  nodes: SeedNode[];
  skips: SeedSkip[];
}

/** 流程编码。单据①按金额分两条，②③④ 各一条。 */
export const FLOW_CODE = {
  APPROVAL_BELOW: 'TASK_APPROVAL_BELOW', // ① 任务审批单（金额 < 阈值）
  APPROVAL_ABOVE: 'TASK_APPROVAL_ABOVE', // ① 任务审批单（金额 ≥ 阈值）
  TASK_SIGN: 'TASK_SIGN', // ② 任务单签署
  QUANTITY_SIGN: 'QUANTITY_SIGN', // ③ 工程量确认单签署
  ACCEPTANCE_SIGN: 'ACCEPTANCE_SIGN', // ④ 完工验收单签署
} as const;

/** 一条线性通过链：a → b → c … */
function passChain(codes: string[]): SeedSkip[] {
  const skips: SeedSkip[] = [];
  for (let i = 0; i < codes.length - 1; i += 1) {
    skips.push({
      nowNodeCode: codes[i],
      nextNodeCode: codes[i + 1],
      skipType: SKIP_TYPE.PASS,
      skipCondition: null,
    });
  }
  return skips;
}

/** 每个办理节点都可驳回回起点（对应既有「驳回回草稿、整链作废」语义）。 */
function rejectToStart(codes: string[]): SeedSkip[] {
  return codes.map((code) => ({
    nowNodeCode: code,
    nextNodeCode: 'start',
    skipType: SKIP_TYPE.REJECT,
    skipCondition: null,
  }));
}

/**
 * 审批节点在样表上的落位（Q17）。
 * `slot` 是 PDF 上的栏位；同一 slot 内靠 `row` 区分行——
 * 低于阈值时两位副总共用 `DIVISION_LEADER` 栏（栏内两个签名），`GENERAL_MANAGER` 栏留空。
 */
const APPROVAL_PDF_SLOT: Record<string, { slot: string; row: number }> = {
  dept_manager_supervising: { slot: 'USING_DEPT', row: 1 },
  dept_manager_contract: { slot: 'IMPL_DEPT', row: 1 },
  vp_supervising: { slot: 'DIVISION_LEADER', row: 1 },
  vp_contract: { slot: 'DIVISION_LEADER', row: 2 },
  division_leader: { slot: 'DIVISION_LEADER', row: 1 },
  general_manager: { slot: 'GENERAL_MANAGER', row: 1 },
};

/** 由角色列表构造一条审批链定义（含起止节点与驳回去向）。 */
function approvalDefinition(
  flowCode: string,
  flowName: string,
  chain: Array<{ nodeCode: string; nodeName: string; role: string }>,
): SeedDefinition {
  const codes = ['start', ...chain.map((c) => c.nodeCode), 'end'];
  return {
    flowCode,
    flowName,
    nodes: [
      {
        nodeCode: 'start',
        nodeName: '发起',
        nodeType: NODE_TYPE.START,
        permissionFlag: null,
        nodeRatio: null,
        seq: 0,
        ext: null,
      },
      ...chain.map((c, i) => ({
        nodeCode: c.nodeCode,
        nodeName: c.nodeName,
        nodeType: NODE_TYPE.MIDDLE,
        permissionFlag: c.role,
        nodeRatio: null,
        seq: i + 1,
        ext: APPROVAL_PDF_SLOT[c.nodeCode]
          ? JSON.stringify(APPROVAL_PDF_SLOT[c.nodeCode])
          : null,
      })),
      {
        nodeCode: 'end',
        nodeName: '结束',
        nodeType: NODE_TYPE.END,
        permissionFlag: null,
        nodeRatio: null,
        seq: chain.length + 1,
        ext: null,
      },
    ],
    skips: [
      ...passChain(codes),
      ...rejectToStart(chain.map((c) => c.nodeCode)),
    ],
  };
}

/** 签署角色的中文名（节点名，也是 PDF 栏位顺序的依据）。 */
const SIGN_ROLE_NAME: Record<string, string> = {
  [ROLE_CODE.CONTRACTOR_WORKER]: '外协员工',
  [ROLE_CODE.CONTRACTOR_LEADER]: '外协负责人',
  [ROLE_CODE.OWNER_SITE_REP]: '业主现场代表',
  [ROLE_CODE.SITE_LEADER]: '现场负责人',
  [ROLE_CODE.DEPT_MANAGER_SUPERVISING]: '主管部门经理',
};

/**
 * 由签署角色集合构造一条签署链：**每个签署角色一个节点**，按给定顺序串联。
 *
 * 为什么不是「一个会签节点」：既有的签署齐备语义是「每个角色都有人签」，
 * 而会签是「每个有资格的人都得签」——若某角色有两个人持有，会签会要求两人都签，与旧行为不符。
 * 按角色拆节点则完全等价，且节点顺序天然对齐 PDF 的「外协 → 业主」渲染顺序（Q20）。
 * 兼任多角色的用户仍只产生一条签名记录（`signatures` 按 task+user 去重），PDF 各栏位复用同一签名图（Q10）。
 */
function signatureDefinition(
  flowCode: string,
  flowName: string,
  signRoles: string[],
): SeedDefinition {
  const chain = signRoles.map((role) => ({
    nodeCode: `sign_${role.toLowerCase()}`,
    nodeName: SIGN_ROLE_NAME[role] ?? role,
    role,
  }));
  return approvalDefinition(flowCode, flowName, chain);
}

/**
 * 默认流程定义（种子数据）。
 *
 * ① 的审批链语义（含顺序与角色）由 `flow-definitions.seed.spec.ts` 用测试锁住；
 * ②③④ 的签署角色仍与 `workflow.definition.ts` 的 `SIGN_ROLES_*` 保持一致，
 * 同一份 spec 也锁住这层等价关系——切换引擎后业务语义不变。
 *
 * 注意：金额阈值**不在这里**，仍从 `configs.fee_threshold` 读取；
 * ① 的两条链由调用方按金额选 flowCode（对应旧的 `approvalChainForAmount()`）。
 */
export const DEFAULT_FLOW_DEFINITIONS: readonly SeedDefinition[] = [
  approvalDefinition(FLOW_CODE.APPROVAL_BELOW, '任务审批单（金额低于阈值）', [
    { nodeCode: 'dept_manager_supervising', nodeName: '主管部门经理', role: ROLE_CODE.DEPT_MANAGER_SUPERVISING },
    { nodeCode: 'dept_manager_contract', nodeName: '合同管理部门经理', role: ROLE_CODE.DEPT_MANAGER_CONTRACT },
    { nodeCode: 'vp_supervising', nodeName: '主管部门副总', role: ROLE_CODE.VP_SUPERVISING },
    { nodeCode: 'vp_contract', nodeName: '合同管理部门副总', role: ROLE_CODE.VP_CONTRACT },
  ]),
  approvalDefinition(FLOW_CODE.APPROVAL_ABOVE, '任务审批单（金额达到阈值）', [
    { nodeCode: 'dept_manager_supervising', nodeName: '主管部门经理', role: ROLE_CODE.DEPT_MANAGER_SUPERVISING },
    { nodeCode: 'dept_manager_contract', nodeName: '合同管理部门经理', role: ROLE_CODE.DEPT_MANAGER_CONTRACT },
    { nodeCode: 'division_leader', nodeName: '分管领导', role: ROLE_CODE.DIVISION_LEADER },
    { nodeCode: 'general_manager', nodeName: '总经理', role: ROLE_CODE.GENERAL_MANAGER },
  ]),
  signatureDefinition(FLOW_CODE.TASK_SIGN, '任务单签署', [
    ROLE_CODE.CONTRACTOR_LEADER,
    ROLE_CODE.OWNER_SITE_REP,
    ROLE_CODE.SITE_LEADER,
  ]),
  signatureDefinition(FLOW_CODE.QUANTITY_SIGN, '工程量确认单签署', [
    ROLE_CODE.CONTRACTOR_LEADER,
    ROLE_CODE.OWNER_SITE_REP,
    ROLE_CODE.SITE_LEADER,
  ]),
  signatureDefinition(FLOW_CODE.ACCEPTANCE_SIGN, '完工验收单签署', [
    ROLE_CODE.CONTRACTOR_WORKER,
    ROLE_CODE.CONTRACTOR_LEADER,
    ROLE_CODE.OWNER_SITE_REP,
    ROLE_CODE.SITE_LEADER,
    ROLE_CODE.DEPT_MANAGER_SUPERVISING,
  ]),
];
