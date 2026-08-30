import { TaskType } from '../domain/task.entity';
import { ROLE_CODE, RoleCode } from '../domain/role.entity';

/**
 * 审批流节点定义。流程代码固化（无可视化编排引擎）。
 * role 为该节点要求的角色编码；assignee 由角色在提交/推进时解析为具体用户。
 */
export interface ApprovalNode {
  /** 节点要求的角色 */
  role: RoleCode;
  /** 节点顺序（从 0 起） */
  seq: number;
}

/**
 * 单据①（任务审批单）审批链，按金额分支：
 * - < 阈值：主管部门经理 → 合同管理部门经理 → 主管部门副总 → 合同管理部门副总
 * - ≥ 阈值：主管部门经理 → 合同管理部门经理 → 分管领导 → 总经理
 */
export const APPROVAL_CHAIN_BELOW: readonly ApprovalNode[] = [
  { role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, seq: 0 },
  { role: ROLE_CODE.DEPT_MANAGER_CONTRACT, seq: 1 },
  { role: ROLE_CODE.VP_SUPERVISING, seq: 2 },
  { role: ROLE_CODE.VP_CONTRACT, seq: 3 },
];

export const APPROVAL_CHAIN_ABOVE: readonly ApprovalNode[] = [
  { role: ROLE_CODE.DEPT_MANAGER_SUPERVISING, seq: 0 },
  { role: ROLE_CODE.DEPT_MANAGER_CONTRACT, seq: 1 },
  { role: ROLE_CODE.DIVISION_LEADER, seq: 2 },
  { role: ROLE_CODE.GENERAL_MANAGER, seq: 3 },
];

/**
 * 签署节点（非审批链，收集签名即可，不串行推进）。
 * 单据②任务单：外协项目负责人 + 业主现场代表/现场负责人
 * 单据③工程量确认单：外协负责人 + 业主现场代表/现场负责人
 * 单据④完工验收单：外协员工、外协负责人、现场代表、现场负责人、部门经理
 */
export const SIGN_ROLES_TASK: readonly RoleCode[] = [
  ROLE_CODE.CONTRACTOR_LEADER,
  ROLE_CODE.OWNER_SITE_REP,
  ROLE_CODE.SITE_LEADER,
];

export const SIGN_ROLES_QUANTITY: readonly RoleCode[] = [
  ROLE_CODE.CONTRACTOR_LEADER,
  ROLE_CODE.OWNER_SITE_REP,
  ROLE_CODE.SITE_LEADER,
];

export const SIGN_ROLES_ACCEPTANCE: readonly RoleCode[] = [
  ROLE_CODE.CONTRACTOR_WORKER,
  ROLE_CODE.CONTRACTOR_LEADER,
  ROLE_CODE.OWNER_SITE_REP,
  ROLE_CODE.SITE_LEADER,
  ROLE_CODE.DEPT_MANAGER_SUPERVISING,
];

/**
 * 根据单据类型返回其审批/签署节点集合。
 * ①走审批链（金额分支在提交时判定）；②③④走签名收集。
 */
export function rolesForType(type: TaskType): readonly RoleCode[] {
  switch (type) {
    case TaskType.TASK:
      return SIGN_ROLES_TASK;
    case TaskType.QUANTITY:
      return SIGN_ROLES_QUANTITY;
    case TaskType.ACCEPTANCE:
      return SIGN_ROLES_ACCEPTANCE;
    case TaskType.APPROVAL:
      // 审批单节点依赖金额分支，不在此静态返回。
      return [];
    default:
      return [];
  }
}

/**
 * 依据金额估算与阈值选择单据①审批链。
 */
export function approvalChainForAmount(
  amountEstimate: string | number | null,
  threshold: number,
): readonly ApprovalNode[] {
  const amount = Number(amountEstimate ?? 0);
  return amount >= threshold ? APPROVAL_CHAIN_ABOVE : APPROVAL_CHAIN_BELOW;
}
