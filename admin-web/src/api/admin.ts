import client from './client';
import type {
  AdminUser,
  Attachment,
  ApprovalStep,
  ChatMessage,
  ConfigItem,
  Company,
  CompanySide,
  Contract,
  ContractType,
  GroupMember,
  MachineryRequest,
  FlowDefinition,
  FlowDefinitionDetail,
  FlowNodeType,
  FlowSkipType,
  TaskSegment,
  Project,
  ProjectStatus,
  Role,
  GenerateRangeResult,
  ScheduledTaskItem,
  ScheduledTemplate,
  Signature,
  UpcomingReminderResult,
  UserStatus,
  Task,
  TaskDetail,
  TaskStatus,
  TaskType,
  ContractAttachment,
} from './types';

// ---------------------------------------------------------------- 用户

export async function listUsers(status?: UserStatus): Promise<AdminUser[]> {
  const { data } = await client.get<AdminUser[]>('/admin/users', { params: { status } });
  return data;
}

export async function listPendingUsers(): Promise<AdminUser[]> {
  const { data } = await client.get<AdminUser[]>('/admin/users/pending');
  return data;
}

export async function createUser(payload: {
  openid?: string;
  name: string;
  phone?: string;
  username?: string;
  password?: string;
  roles: string[];
}): Promise<AdminUser> {
  const { data } = await client.post<AdminUser>('/admin/users', payload);
  return data;
}

export async function updateUser(
  id: number,
  payload: {
    name?: string;
    phone?: string;
    status?: UserStatus;
    roles?: string[];
    /** 传空串表示清空登录账号；不传表示不改动。 */
    username?: string | null;
    password?: string;
  },
): Promise<AdminUser> {
  const { data } = await client.patch<AdminUser>(`/admin/users/${id}`, payload);
  return data;
}

// ---------------------------------------------------------------- 角色

export async function listRoles(): Promise<Role[]> {
  const { data } = await client.get<Role[]>('/admin/roles');
  return data;
}

export async function createRole(payload: { code: string; name: string }): Promise<Role> {
  const { data } = await client.post<Role>('/admin/roles', payload);
  return data;
}

export async function updateRole(
  id: number,
  payload: { code?: string; name?: string },
): Promise<Role> {
  const { data } = await client.put<Role>(`/admin/roles/${id}`, payload);
  return data;
}

export async function deleteRole(id: number): Promise<void> {
  await client.delete(`/admin/roles/${id}`);
}

// ---------------------------------------------------------------- 单位（甲方/乙方）

export async function listCompanies(): Promise<Company[]> {
  const { data } = await client.get<Company[]>('/admin/companies');
  return data;
}

export async function createCompany(payload: {
  name: string;
  contractNo?: string;
  contactPerson?: string;
  side?: CompanySide;
}): Promise<Company> {
  const { data } = await client.post<Company>('/admin/companies', payload);
  return data;
}

export async function updateCompany(
  id: number,
  payload: { name?: string; contractNo?: string; contactPerson?: string; side?: CompanySide },
): Promise<Company> {
  const { data } = await client.put<Company>(`/admin/companies/${id}`, payload);
  return data;
}

export async function deleteCompany(id: number): Promise<void> {
  await client.delete(`/admin/companies/${id}`);
}

// ---------------------------------------------------------------- 机械使用申请

export interface MachineryRequestPayload {
  projectId: number;
  itemName: string;
  plannedDate: string;
  plannedDuration?: string;
  vehicleModel: string;
  vehicleType?: string;
  purpose?: string;
  hours: number;
  remark?: string;
}

export async function listMachineryRequests(projectId?: number): Promise<MachineryRequest[]> {
  const { data } = await client.get<MachineryRequest[]>('/admin/machinery-requests', {
    params: { projectId },
  });
  return data;
}

export async function createMachineryRequest(
  payload: MachineryRequestPayload,
): Promise<MachineryRequest> {
  const { data } = await client.post<MachineryRequest>('/admin/machinery-requests', payload);
  return data;
}

export async function updateMachineryRequest(
  id: number,
  payload: MachineryRequestPayload,
): Promise<MachineryRequest> {
  const { data } = await client.put<MachineryRequest>(`/admin/machinery-requests/${id}`, payload);
  return data;
}

export async function deleteMachineryRequest(id: number): Promise<void> {
  await client.delete(`/admin/machinery-requests/${id}`);
}

// ---------------------------------------------------------------- 流程定义

export interface FlowNodePayload {
  nodeCode: string;
  nodeName?: string | null;
  nodeType?: FlowNodeType;
  permissionFlag?: string | null;
  seq?: number;
  ext?: string | null;
}

export interface FlowSkipPayload {
  nowNodeCode: string;
  nextNodeCode: string;
  skipType?: FlowSkipType;
  skipCondition?: string | null;
}

export interface CreateFlowDefinitionPayload {
  flowCode: string;
  flowName: string;
  version?: string;
  isPublished?: boolean;
  activityStatus?: boolean;
}

export interface UpdateFlowDefinitionPayload {
  flowName?: string;
  version?: string;
  isPublished?: boolean;
  activityStatus?: boolean;
  nodes?: FlowNodePayload[];
  skips?: FlowSkipPayload[];
}

export async function listFlowDefinitions(): Promise<FlowDefinition[]> {
  const { data } = await client.get<FlowDefinition[]>('/admin/flow-definitions');
  return data;
}

export async function getFlowDefinition(id: number): Promise<FlowDefinitionDetail> {
  const { data } = await client.get<FlowDefinitionDetail>(`/admin/flow-definitions/${id}`);
  return data;
}

export async function createFlowDefinition(
  payload: CreateFlowDefinitionPayload,
): Promise<FlowDefinition> {
  const { data } = await client.post<FlowDefinition>('/admin/flow-definitions', payload);
  return data;
}

export async function updateFlowDefinition(
  id: number,
  payload: UpdateFlowDefinitionPayload,
): Promise<FlowDefinitionDetail> {
  const { data } = await client.put<FlowDefinitionDetail>(
    `/admin/flow-definitions/${id}`,
    payload,
  );
  return data;
}

export async function publishFlowDefinition(id: number): Promise<FlowDefinition> {
  const { data } = await client.post<FlowDefinition>(`/admin/flow-definitions/${id}/publish`);
  return data;
}

export async function deleteFlowDefinition(id: number): Promise<void> {
  await client.delete(`/admin/flow-definitions/${id}`);
}

// ---------------------------------------------------------------- 合同

export async function listContracts(): Promise<Contract[]> {
  const { data } = await client.get<Contract[]>('/admin/contracts');
  return data;
}

export async function createContract(payload: {
  contractNo: string;
  name: string;
  type?: ContractType;
  partyA?: string;
  partyB?: string;
  amount?: string;
  signDate?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}): Promise<Contract> {
  const { data } = await client.post<Contract>('/admin/contracts', payload);
  return data;
}

export async function updateContract(
  id: number,
  payload: {
    contractNo?: string;
    name?: string;
    type?: ContractType;
    partyA?: string;
    partyB?: string;
    amount?: string;
    signDate?: string;
    startDate?: string;
    endDate?: string;
    description?: string;
  },
): Promise<Contract> {
  const { data } = await client.put<Contract>(`/admin/contracts/${id}`, payload);
  return data;
}

export async function deleteContract(id: number): Promise<void> {
  await client.delete(`/admin/contracts/${id}`);
}

// ---------------------------------------------------------------- 合同附件

export async function listContractAttachments(
  contractId: number,
): Promise<ContractAttachment[]> {
  const { data } = await client.get<ContractAttachment[]>(
    `/admin/contracts/${contractId}/attachments`,
  );
  return data;
}

export async function uploadContractAttachment(
  contractId: number,
  file: File,
): Promise<ContractAttachment> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await client.post<ContractAttachment>(
    `/admin/contracts/${contractId}/attachments`,
    form,
    { timeout: 60000 },
  );
  return data;
}

export async function deleteContractAttachment(attachmentId: number): Promise<void> {
  await client.delete(`/admin/contracts/attachments/${attachmentId}`);
}

/** 下载附件（带 JWT），返回可直接用于 <a download> 的 blob URL。 */
export async function downloadContractAttachmentUrl(attachmentId: number): Promise<string> {
  const resp = await client.get(`/admin/contracts/attachments/${attachmentId}/download`, {
    responseType: 'blob',
  });
  const blob = resp.data as Blob;
  return URL.createObjectURL(blob);
}

// ---------------------------------------------------------------- 项目

export async function listProjects(): Promise<Project[]> {
  const { data } = await client.get<Project[]>('/admin/projects');
  return data;
}

export async function createProject(payload: {
  name: string;
  description?: string;
  status?: ProjectStatus;
  managerId?: number;
  contractedCompanyId?: number;
  clientCompanyId?: number;
  contractId?: number;
  contractAmount?: string;
  startDate?: string;
  endDate?: string;
}): Promise<Project> {
  const { data } = await client.post<Project>('/admin/projects', payload);
  return data;
}

export async function updateProject(
  id: number,
  payload: {
    name?: string;
    description?: string;
    status?: ProjectStatus;
    managerId?: number | null;
    contractedCompanyId?: number | null;
    clientCompanyId?: number | null;
    contractId?: number | null;
    contractAmount?: string | null;
    startDate?: string | null;
    endDate?: string | null;
  },
): Promise<Project> {
  const { data } = await client.put<Project>(`/admin/projects/${id}`, payload);
  return data;
}

export async function deleteProject(id: number): Promise<void> {
  await client.delete(`/admin/projects/${id}`);
}

// ---------------------------------------------------------------- 群成员

export async function listGroupMembers(groupId: number): Promise<GroupMember[]> {
  const { data } = await client.get<GroupMember[]>(`/admin/groups/${groupId}/members`);
  return data;
}

export async function addGroupMember(groupId: number, userId: number): Promise<GroupMember> {
  const { data } = await client.post<GroupMember>(`/admin/groups/${groupId}/members`, { userId });
  return data;
}

export async function removeGroupMember(groupId: number, userId: number): Promise<void> {
  await client.delete(`/admin/groups/${groupId}/members/${userId}`);
}

// ---------------------------------------------------------------- 配置

export async function listConfigs(): Promise<ConfigItem[]> {
  const { data } = await client.get<ConfigItem[]>('/admin/configs');
  return data;
}

export async function upsertConfig(key: string, value: string): Promise<ConfigItem> {
  const { data } = await client.put<ConfigItem>('/admin/configs', { key, value });
  return data;
}

// ---------------------------------------------------------------- 台账

export async function listTasks(params: {
  projectId?: number;
  groupId?: number;
  type?: TaskType;
  status?: TaskStatus;
  isFree?: boolean;
  orderNo?: string;
}): Promise<Task[]> {
  const { data } = await client.get<Task[]>('/admin/tasks', { params });
  return data;
}

export async function getTaskDetail(id: number): Promise<TaskDetail> {
  const { data } = await client.get<TaskDetail>(`/tasks/${id}`);
  return data;
}

export async function approveTask(
  id: number,
  payload: { role: string; approve: boolean; comment?: string },
): Promise<Task> {
  const { data } = await client.post<Task>(`/tasks/${id}/approve`, payload);
  return data;
}

export async function downloadPdfUrl(id: number): Promise<string> {
  // 经后端下载 PDF（带 JWT）。前端用带 token 的请求获取 blob。
  const resp = await client.get(`/archive/${id}/download`, { responseType: 'blob' });
  return URL.createObjectURL(resp.data as Blob);
}

// ---------------------------------------------------------------- 定时模板

/**
 * 列出定时模板。
 * - 不传 projectId：列出全部项目的所有模板（管理后台"全选"视图）
 * - 传 projectId：仅列出该项目的模板
 */
export async function listTemplates(projectId?: number): Promise<ScheduledTemplate[]> {
  const { data } = await client.get<ScheduledTemplate[]>('/schedule/templates', {
    params: projectId !== undefined ? { projectId } : {},
  });
  return data;
}

export async function createTemplate(payload: {
  projectId: number;
  groupId?: number;
  name: string;
  cycle: string;
  /** 开始时间（ISO 8601 本地时间串）；null 表示未开始。 */
  startAt?: string | null;
  /** 完成时间（ISO 8601 本地时间串）；null 表示未完成。 */
  completedAt?: string | null;
  /** 开工前提醒的提前天数（默认 7 天）。 */
  notifyLeadDays?: number;
  payload?: Record<string, unknown>;
  enabled?: boolean;
}): Promise<ScheduledTemplate> {
  const { data } = await client.post<ScheduledTemplate>('/schedule/templates', payload);
  return data;
}

export async function generateManualTask(payload: {
  projectId: number;
  taskName: string;
  taskCategory?: string;
  taskContent?: string;
}): Promise<Task> {
  const { data } = await client.post<Task>('/schedule/tasks/manual', payload);
  return data;
}

export async function updateTemplate(
  id: number,
  payload: {
    name?: string;
    cycle?: string;
    /** 开始时间（ISO 8601 本地时间串）；null 表示清空。 */
    startAt?: string | null;
    /** 完成时间（ISO 8601 本地时间串）；null 表示清空。 */
    completedAt?: string | null;
    /** 开工前提醒的提前天数（默认 7 天）。 */
    notifyLeadDays?: number;
    groupId?: number;
    payload?: Record<string, unknown>;
    enabled?: boolean;
  },
): Promise<ScheduledTemplate> {
  const { data } = await client.patch<ScheduledTemplate>(`/schedule/templates/${id}`, payload);
  return data;
}

export async function deleteTemplate(id: number): Promise<void> {
  await client.delete(`/schedule/templates/${id}`);
}

/** 从指定模板生成单个定时工单（需指定生成时间 at）。 */
export async function generateTemplateNow(id: number, at: string): Promise<Task> {
  const { data } = await client.post<Task>(`/schedule/templates/${id}/generate`, { at });
  return data;
}

/**
 * 按模板批量生成定时工单：生成 from → until 区间内按周期推出的每一期，
 * 并为每期写入开工前提醒（提前 notifyLeadDays 天）。重复提交按计划开工时间幂等跳过。
 */
export async function generateTemplateRange(
  id: number,
  payload: { from: string; until: string; notifyLeadDays?: number },
): Promise<GenerateRangeResult> {
  const { data } = await client.post<GenerateRangeResult>(
    `/schedule/templates/${id}/generate-range`,
    payload,
  );
  return data;
}

/** 手动触发定时工单开工前提醒（默认每天 09:00 自动执行）。 */
export async function runUpcomingReminders(): Promise<UpcomingReminderResult[]> {
  const { data } = await client.post<UpcomingReminderResult[]>('/schedule/run/upcoming-reminders');
  return data;
}

/**
 * 列出定时工单全景：已生成的②任务单 + 按模板周期推算的计划生成。
 * - 不传 projectId：列出全部项目的定时工单
 * - 传 projectId：仅列出该项目的定时工单
 */
export async function listScheduledTasks(projectId?: number): Promise<ScheduledTaskItem[]> {
  const { data } = await client.get<ScheduledTaskItem[]>('/schedule/tasks', {
    params: projectId !== undefined ? { projectId } : {},
  });
  return data;
}

export async function confirmTask(id: number): Promise<Task> {
  const { data } = await client.post<Task>(`/schedule/tasks/${id}/confirm`);
  return data;
}

/** 立即触发定时工单生成：扫描所有启用的模板，按周期到期生成。返回本次新生成的工单列表。 */
export async function runGenerateNow(): Promise<Task[]> {
  const { data } = await client.post<Task[]>('/schedule/run/generate');
  return data;
}

// ---------------------------------------------------------------- 聊天检索

export async function listGroups(): Promise<{ groupId: number; name: string; projectId: number; unread: number; lastMessage: ChatMessage | null }[]> {
  const { data } = await client.get('/chat/groups');
  return data;
}

export async function searchMessages(
  groupId: number,
  params: { keyword?: string; from?: string; to?: string; limit?: number },
): Promise<ChatMessage[]> {
  const { data } = await client.get<ChatMessage[]>(`/chat/groups/${groupId}/search`, { params });
  return data;
}

/**
 * 拉取群聊天记录（倒序，最新在前）。
 * - 不传 before：最近 limit 条；
 * - 传 before：id < before 的更早 limit 条（向上翻页）。
 */
export async function listGroupMessages(
  groupId: number,
  params: { before?: number; limit?: number } = {},
): Promise<ChatMessage[]> {
  const { data } = await client.get<ChatMessage[]>(`/chat/groups/${groupId}/messages`, { params });
  return data;
}

// 复用导出类型（避免页面重复 import）。
export type {
  AdminUser,
  Attachment,
  ApprovalStep,
  ChatMessage,
  ConfigItem,
  Company,
  CompanySide,
  Contract,
  ContractType,
  GroupMember,
  MachineryRequest,
  TaskSegment,
  Project,
  ProjectStatus,
  Role,
  ScheduledTaskItem,
  ScheduledTemplate,
  Signature,
  Task,
  TaskDetail,
};
