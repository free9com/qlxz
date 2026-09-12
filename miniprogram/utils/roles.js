/**
 * 角色编码与中文名映射（与后端 ROLE_CODE 对齐）。
 */
const ROLE_LABELS = {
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

function roleLabel(code) {
  return ROLE_LABELS[code] || code;
}

/** 单据类型中文名。 */
const TASK_TYPE_LABELS = {
  1: '任务审批单',
  2: '任务单',
  3: '工程量确认单',
  4: '完工验收单',
};

function taskTypeLabel(type) {
  return TASK_TYPE_LABELS[type] || '工单';
}

/** 单据状态中文名。 */
const STATUS_LABELS = {
  DRAFT: '草稿',
  PENDING_CONFIRM: '待班长确认',
  IN_PROGRESS: '审批/签署中',
  COMPLETED: '已完成',
  ARCHIVED: '已归档',
};

function statusLabel(status) {
  return STATUS_LABELS[status] || status;
}

module.exports = { roleLabel, taskTypeLabel, statusLabel, ROLE_LABELS, TASK_TYPE_LABELS };
