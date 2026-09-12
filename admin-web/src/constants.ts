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
  HALF_YEARLY: '每半年',
  YEARLY: '每年',
};

/**
 * 各周期对应的天数（与后端 ScheduleService 的 CYCLE_DAYS 保持一致：
 * 自然月按 30 天、季度 90 天、半年 180 天、年 365 天）。
 * 仅用于前端预估批量生成的期次数，实际生成以服务端为准。
 */
export const CYCLE_DAYS: Record<string, number> = {
  WEEKLY: 7,
  MONTHLY: 30,
  QUARTERLY: 90,
  HALF_YEARLY: 180,
  YEARLY: 365,
};

/** 定时工单开工前提醒的接收角色（与后端 UPCOMING_NOTIFY_ROLES 对齐）。 */
export const UPCOMING_NOTIFY_ROLE_CODES = [
  'REPAIR_LEADER',
  'DEPT_MANAGER_SUPERVISING',
  'CONTRACTOR_LEADER',
  'OWNER_SITE_REP',
  'SITE_LEADER',
  'PROJECT_ADMIN',
] as const;

/** 结算方式（与 form-templates.md 附表2/3/8 "综合计价法 □ 固定单价法 □" 对应）。 */
export const SETTLEMENT_METHOD_LABELS: Record<string, string> = {
  COMPREHENSIVE: '综合计价法',
  FIXED_UNIT: '固定单价法',
};
