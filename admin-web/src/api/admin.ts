import client from './client';
import type {
  AdminUser,
  Attachment,
  ApprovalStep,
  ChatMessage,
  ConfigItem,
  Contract,
  Contractor,
  ContractorSide,
  ContractType,
  GroupMember,
  TaskSegment,
  Project,
  ProjectStatus,
  Role,
  ScheduledTemplate,
  Signature,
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

// ---------------------------------------------------------------- 外协单位

export async function listContractors(): Promise<Contractor[]> {
  const { data } = await client.get<Contractor[]>('/admin/contractors');
  return data;
}

export async function createContractor(payload: {
  name: string;
  contractNo?: string;
  contact?: string;
  side?: ContractorSide;
}): Promise<Contractor> {
  const { data } = await client.post<Contractor>('/admin/contractors', payload);
  return data;
}

export async function updateContractor(
  id: number,
  payload: { name?: string; contractNo?: string; contact?: string; side?: ContractorSide },
): Promise<Contractor> {
  const { data } = await client.put<Contractor>(`/admin/contractors/${id}`, payload);
  return data;
}

export async function deleteContractor(id: number): Promise<void> {
  await client.delete(`/admin/contractors/${id}`);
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

export async function listTemplates(projectId: number): Promise<ScheduledTemplate[]> {
  const { data } = await client.get<ScheduledTemplate[]>('/schedule/templates', {
    params: { projectId },
  });
  return data;
}

export async function createTemplate(payload: {
  projectId: number;
  groupId?: number;
  name: string;
  cycle: string;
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

export async function confirmTask(id: number): Promise<Task> {
  const { data } = await client.post<Task>(`/schedule/tasks/${id}/confirm`);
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

// 复用导出类型（避免页面重复 import）。
export type {
  AdminUser,
  Attachment,
  ApprovalStep,
  ChatMessage,
  ConfigItem,
  Contract,
  Contractor,
  ContractorSide,
  ContractType,
  GroupMember,
  TaskSegment,
  Project,
  ProjectStatus,
  Role,
  ScheduledTemplate,
  Signature,
  Task,
  TaskDetail,
};
