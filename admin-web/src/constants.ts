// 角色编码 → 中文名映射（与后端 ROLE_CODE 对齐）。
export const ROLE_LABELS: Record<string, string> = {
  REPAIR_LEADER: '维修班长',
  DEPT_MANAGER_SUPERVISING: '主管部门经理',
  DEPT_MANAGER_CONTRACT: '合同管理部门经理',
  VP_SUPERVISING: '主管部门副总',
  VP_CONTRACT: '合同管理部门副总',
  DIVISION_LEADER: '分管领导',
  GENERAL_MANAGER: '总经理',
  CONTRACTOR_WORKER: '外协员工',
  CONTRACTOR_LEADER: '外协负责人',
  OWNER_SITE_REP: '业主现场代表',
  SITE_LEADER: '现场负责人',
  PROJECT_ADMIN: '项目管理员',
};

export function roleLabel(code: string): string {
  return ROLE_LABELS[code] ?? code;
}

// 工单类型与状态映射。
export const TASK_TYPE_LABELS: Record<number, string> = {
  1: '任务审批单',
  2: '任务单',
  3: '工程量确认单',
  4: '完工验收单',
};

export const TASK_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING_CONFIRM: '待确认',
  IN_PROGRESS: '审批/签署中',
  COMPLETED: '已完成',
  ARCHIVED: '已归档',
};

export const TASK_STATUS_COLORS: Record<string, string> = {
  DRAFT: 'default',
  PENDING_CONFIRM: 'warning',
  IN_PROGRESS: 'processing',
  COMPLETED: 'success',
  ARCHIVED: 'default',
};

export const USER_STATUS_LABELS: Record<string, string> = {
  PENDING: '待激活',
  ACTIVE: '已激活',
  DISABLED: '已停用',
};

export const CYCLE_LABELS: Record<string, string> = {
  WEEKLY: '每周',
  MONTHLY: '每月',
  QUARTERLY: '每季度',
};
