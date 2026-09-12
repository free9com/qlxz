// 与后端实体对齐的类型定义（T09 前端）。

export type UserStatus = 'PENDING' | 'ACTIVE' | 'DISABLED';

export interface LoginResult {
  token: string | null;
  status: UserStatus;
  roles: string[];
  userId: number | null;
}

export interface AdminUser {
  id: number;
  openid: string;
  username: string | null;
  name: string;
  phone: string;
  nickname: string;
  avatarUrl: string | null;
  sex: 'male' | 'female' | 'other' | null;
  birthday: string | null;
  email: string | null;
  positionId: number | null;
  positionName: string | null;
  departmentId: number | null;
  departmentName: string | null;
  roles: string[];
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Role {
  id: number;
  code: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/** 单位性质：甲方（业主）/ 乙方（外协）。 */
export type CompanySide = 'PARTY_A' | 'PARTY_B';

/** 单位（甲方业主 / 乙方外协）。 */
export interface Company {
  id: number;
  name: string;
  address: string | null;
  contactPerson: string | null;
  contactPhone: string | null;
  contractNo: string;
  side: CompanySide;
  createdAt: string;
  updatedAt: string;
}

export type ProjectStatus = 'planning' | 'ongoing' | 'completed' | 'suspended';

/** 合同类型：合同 / 采购。 */
export type ContractType = 'CONTRACT' | 'PURCHASE';

/** 合同（一个合同可关联多个项目，即项目多对一关联合同）。 */
export interface Contract {
  id: number;
  contractNo: string;
  name: string;
  type: ContractType;
  partyA: string;
  partyB: string;
  amount: string | null;
  signDate: string | null;
  startDate: string | null;
  endDate: string | null;
  description: string;
  createdAt: string;
  updatedAt: string;
  /** 附件数量（仅列表接口返回）。 */
  attachmentCount?: number;
}

/** 合同附件（扫描件/文档）。 */
export interface ContractAttachment {
  id: number;
  contractId: number;
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploaderId: number;
  createdAt: string;
}

export interface Project {
  id: number;
  name: string;
  description: string;
  startDate: string | null;
  endDate: string | null;
  status: ProjectStatus;
  managerId: number | null;
  managerName: string | null;
  contractedCompanyId: number | null;
  contractedCompanyName: string | null;
  clientCompanyId: number | null;
  clientCompanyName: string | null;
  contractId: number | null;
  contractName: string | null;
  /** 关联合同的合同编号（定时工单等按项目继承）。 */
  contractNo: string | null;
  contractAmount: string | null;
  groupId: number | null;
  /** 该项目下的工单数量（仅列表接口返回）。 */
  taskCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMember {
  id: number;
  userId: number;
  name: string;
  phone: string;
  roles: string[];
  joinedAt: string;
}

export interface ConfigItem {
  id: number;
  key: string;
  value: string;
  description: string;
}

/** 机械使用申请（施工车辆/机械租赁台账）。 */
export interface MachineryRequest {
  id: number;
  projectId: number;
  itemName: string;
  plannedDate: string;
  plannedDuration: string;
  vehicleModel: string;
  vehicleType: string;
  purpose: string;
  hours: number;
  remark: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 流程节点类型：0 开始 / 1 中间 / 2 结束 / 3 互斥网关 / 4 并行网关。 */
export type FlowNodeType = 0 | 1 | 2 | 3 | 4;

/** 流转类型：通过 / 驳回。 */
export type FlowSkipType = 'PASS' | 'REJECT';

/** 流程定义。 */
export interface FlowDefinition {
  id: number;
  flowCode: string;
  flowName: string;
  version: string;
  isPublished: boolean;
  activityStatus: boolean;
  createdAt: string;
  updatedAt: string;
  /** 节点数量（仅列表接口返回）。 */
  nodeCount?: number;
}

/** 流程节点。 */
export interface FlowNode {
  id: number;
  definitionId: number;
  nodeCode: string;
  nodeName: string | null;
  nodeType: FlowNodeType;
  permissionFlag: string | null;
  seq: number;
  ext: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 节点跳转（流转边）。 */
export interface FlowSkip {
  id: number;
  definitionId: number;
  nowNodeCode: string;
  nextNodeCode: string;
  skipType: FlowSkipType;
  skipCondition: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 流程定义详情（含节点与跳转）。 */
export interface FlowDefinitionDetail extends FlowDefinition {
  nodes: FlowNode[];
  skips: FlowSkip[];
}

export type TaskType = 1 | 2 | 3 | 4;
export type TaskStatus =
  | 'DRAFT'
  | 'PENDING_CONFIRM'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'ARCHIVED';

export interface Task {
  id: number;
  type: TaskType;
  projectId: number;
  groupId: number;
  parentId: number | null;
  status: TaskStatus;
  creatorId: number;
  companyId: number | null;
  orderNo: string;
  taskName: string;
  taskCategory: string;
  taskContent: string | null;
  amountEstimate: string | null;
  handlingDept: string;
  handlerName: string;
  contractNo: string;
  settlementMethod: string;
  plannedStartAt: string | null;
  siteLocation: string;
  source: string;
  /** 是否免费工单（B 线免单据①审批）。 */
  isFree: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalStep {
  id: number;
  taskId: number;
  stepRole: string;
  seq: number;
  assigneeId: number | null;
  action: 'PENDING' | 'APPROVED' | 'REJECTED';
  comment: string | null;
  actedAt: string | null;
}

export interface Signature {
  id: number;
  taskId: number;
  userId: number;
  role: string;
  imageKey: string;
  signedAt: string;
}

export interface TaskSegment {
  id: number;
  taskId: number;
  authorId: number;
  content: string | null;
  seq: number;
}

export interface Attachment {
  id: number;
  taskId: number;
  kind: 'IMAGE' | 'VIDEO' | 'SEAL';
  key: string;
  watermarked: boolean;
  uploaderId: number;
  createdAt: string;
}

/** 单据链路上的相邻单据摘要（上游 / 下游）。 */
export interface TaskLineageItem {
  id: number;
  type: TaskType;
  orderNo: string;
  taskName: string;
  status: TaskStatus;
}

export interface TaskDetail {
  task: Task;
  steps: ApprovalStep[];
  signatures: Signature[];
  segments: TaskSegment[];
  attachments: Attachment[];
  company: Company | null;
  /** 上游单据（承接来源）；无上游时为 null。 */
  upstream: TaskLineageItem | null;
  /** 下游单据（由本单承接产生的下一环）。 */
  downstream: TaskLineageItem[];
}

export type ScheduleCycle =
  | 'WEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'HALF_YEARLY'
  | 'YEARLY';

export interface ScheduledTemplate {
  id: number;
  projectId: number;
  groupId: number | null;
  name: string;
  cycle: ScheduleCycle;
  payload: Record<string, unknown> | null;
  enabled: boolean;
  /** 开始时间（周期计时起点，生成工单时写入）。 */
  startAt: string | null;
  /** 完成时间（本轮定时工单的完成时间）。 */
  completedAt: string | null;
  /** 开工前提醒的提前天数（默认 7 天）。 */
  notifyLeadDays: number | null;
}

/** 按模板批量生成（开始时间 → 结束时间内所有期次）的结果。 */
export interface GenerateRangeResult {
  templateId: number;
  /** 实际采用的区间起点。 */
  from: string;
  /** 实际采用的区间终点。 */
  until: string;
  /** 本次新生成的工单。 */
  created: Task[];
  /** 因同模板 + 同计划开工时间已存在而跳过的期次数。 */
  skipped: number;
  /** 本次写入的开工前提醒条数。 */
  reminders: number;
}

/** 定时工单列表项：GENERATED 已生成 / PLANNED 计划生成。 */
export interface ScheduledTaskItem {
  kind: 'GENERATED' | 'PLANNED';
  /** 所属项目 id（全选视图下用于按项目归类展示）。 */
  projectId: number | null;
  templateId: number | null;
  templateName: string | null;
  cycle: ScheduleCycle | null;
  name: string;
  taskId: number | null;
  orderNo: string | null;
  status: TaskStatus | null;
  generatedAt: string | null;
  plannedAt: string | null;
  /** 模板开始时间（仅计划生成有值）。 */
  startAt: string | null;
  /** 模板完成时间（仅计划生成有值）。 */
  completedAt: string | null;
  /** 开工前提醒的提前天数（模板配置）。 */
  notifyLeadDays: number | null;
  /** 开工前提醒的提醒时间（已生成工单有提醒记录时有值）。 */
  reminderAt: string | null;
  /** 开工前提醒的实际发送时间（为空表示待发送）。 */
  reminderSentAt: string | null;
}

/** 一次开工前提醒的发送结果（手动触发时返回）。 */
export interface UpcomingReminderResult {
  reminderId: number;
  taskId: number;
  groupId: number | null;
  notifyAt: string | null;
  /** 目标人数（群内命中提醒角色的成员，去重）。 */
  recipients: number;
  /** 实际推送成功人数。 */
  sent: number;
}

export interface ChatGroup {
  id: number;
  projectId: number;
  name: string;
}

export interface ChatMessage {
  id: number;
  groupId: number;
  senderId: number;
  type: string;
  content: string | null;
  refTaskId: number | null;
  createdAt: string;
}
