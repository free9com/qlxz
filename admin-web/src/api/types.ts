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

export type ContractorSide = 'PARTY_A' | 'PARTY_B';

export interface Contractor {
  id: number;
  name: string;
  contractNo: string;
  contact: string;
  side: ContractorSide;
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
  contractAmount: string | null;
  groupId: number | null;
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
  contractorId: number | null;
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

export interface TaskDetail {
  task: Task;
  steps: ApprovalStep[];
  signatures: Signature[];
  segments: TaskSegment[];
  attachments: Attachment[];
  contractor: Contractor | null;
}

export type ScheduleCycle = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';

export interface ScheduledTemplate {
  id: number;
  projectId: number;
  groupId: number | null;
  name: string;
  cycle: ScheduleCycle;
  payload: Record<string, unknown> | null;
  enabled: boolean;
  lastGeneratedAt: string | null;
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
