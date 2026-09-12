import { TaskType } from '../domain/task.entity';
import { ROLE_CODE, RoleCode } from '../domain/role.entity';

/**
 * 单据②③④ 的签署角色集合（流程代码固化）。
 *
 * 单据① 的审批链已完全交由流程引擎的定义承载
 * （`flow/flow-definitions.seed.ts` 的 `TASK_APPROVAL_BELOW` / `TASK_APPROVAL_ABOVE`），
 * 代码里不再保留一份常量副本——审批链的语义由 `flow-definitions.seed.spec.ts` 锁住。
 *
 * 下列签署角色集合仍是**在用**常量：`TaskEngineService.signRolesFor` 用它校验
 * 签署角色是否合法，@面板也据此判断「待我签字」的角色。待签署链也改为从引擎定义
 * 读取后，这些常量即可一并移除。
 */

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
 * 根据单据类型返回其签署节点集合。
 * ① 走审批链（金额分支由引擎按 flowCode 选定），不在此静态返回。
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
      // 审批链由流程引擎定义承载，不在此静态返回。
      return [];
    default:
      return [];
  }
}
