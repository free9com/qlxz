import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { hashPassword } from '../common/password';
import {
  ExcelColumn,
  normalizeKey,
  pickByHeader,
  rowsFromWorkbook,
  workbookFromRows,
} from '../common/excel.util';
import { ChatGroup } from '../domain/chat-group.entity';
import { Config } from '../domain/config.entity';
import { Company, CompanySide } from '../domain/company.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Project, ProjectStatus } from '../domain/project.entity';
import { Role } from '../domain/role.entity';
import {
  DEFAULT_NOTIFY_LEAD_DAYS,
  ScheduledTaskTemplate,
  ScheduleCycle,
} from '../domain/scheduled-task-template.entity';
import {
  Task,
  TaskStatus,
  TaskType,
} from '../domain/task.entity';
import { User, UserStatus } from '../users/user.entity';
import { UserRole } from '../domain/user-role.entity';
import { AdminService, AdminUser, ProjectItem } from './admin.service';

/** 通用导入结果。 */
export interface ImportSummary {
  created: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; message: string }>;
}

/** 用户状态枚举 → 中文标签（与 admin-web/constants.ts USER_STATUS_LABELS 保持一致）。 */
const USER_STATUS_LABELS: Record<UserStatus, string> = {
  PENDING: '待激活',
  ACTIVE: '已激活',
  DISABLED: '已停用',
};

/** 性别枚举 → 中文标签（与 admin-web/pages/Users.tsx SEX_LABELS 保持一致）。 */
const SEX_LABELS: Record<'male' | 'female' | 'other', string> = {
  male: '男',
  female: '女',
  other: '其他',
};

/** 安全地把任意值格式化成 YYYY-MM-DD HH:mm（与 admin-web 页面渲染一致），无效值返回 '-'。 */
function formatDateTime(v: Date | string | null | undefined): string {
  if (!v) return '-';
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return '-';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 把任意单元格原始值解析成 `YYYY-MM-DD` 字符串；无法解析返回 null。
 * 兼容三种来源：
 * - Date 对象（Excel 日期列 raw 时可能给 Date）。
 * - 数字序列号（Excel 1900 日期序列号，raw 时给 number）。
 * - 字符串 YYYY-MM-DD / YYYY/MM/DD。
 */
function parseBirthdayValue(raw: unknown): string | null {
  if (raw == null) return null;

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    const p = (n: number) => String(n).padStart(2, '0');
    return `${raw.getFullYear()}-${p(raw.getMonth() + 1)}-${p(raw.getDate())}`;
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel 日期序列号：1900-01-01 = 1（含闰年 bug，用 Date.UTC 近似）。
    const ms = Math.round((raw - 25569) * 86400 * 1000); // 25569 = 1970-01-01 的序列号
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  }

  const s = String(raw).trim();
  if (!s || s === '-') return null;
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

/** 从行对象中按表头取「原始值」（不做 String 转换，保留 number/Date）。 */
function rawCellOf(row: Record<string, unknown>, header: string): { present: boolean; raw: unknown } {
  const target = normalizeKey(header);
  for (const k of Object.keys(row)) {
    if (normalizeKey(k) === target) {
      return { present: true, raw: row[k] };
    }
  }
  return { present: false, raw: undefined };
}

/** 性别枚举值（支持中英文宽松匹配）。 */
function normalizeSex(raw: unknown): 'male' | 'female' | 'other' | null {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;
  if (['male', '男', 'm'].includes(s)) return 'male';
  if (['female', '女', 'f'].includes(s)) return 'female';
  if (['other', '其他'].includes(s)) return 'other';
  return null;
}

/** 状态枚举值（支持中英文宽松匹配）。 */
function normalizeStatus(raw: unknown): UserStatus {
  if (raw == null) return UserStatus.ACTIVE;
  const s = String(raw).trim();
  if (!s) return UserStatus.ACTIVE;
  if (Object.values(USER_STATUS_LABELS).includes(s)) {
    return (Object.keys(USER_STATUS_LABELS) as UserStatus[]).find((k) => USER_STATUS_LABELS[k] === s)!;
  }
  const upper = s.toUpperCase();
  if ((Object.values(UserStatus) as string[]).includes(upper)) return upper as UserStatus;
  return UserStatus.ACTIVE;
}

/** 项目状态归一化（中文标签 / 英文枚举均可），无法识别返回 undefined。 */
function normalizeProjectStatus(raw: unknown): ProjectStatus | undefined {
  if (raw == null) return undefined;
  const s = String(raw).trim();
  if (!s || s === '-') return undefined;
  const labels = {
    规划: 'planning',
    进行中: 'ongoing',
    已完成: 'completed',
    已暂停: 'suspended',
  } as Record<string, string>;
  if (labels[s]) return labels[s] as ProjectStatus;
  const lower = s.toLowerCase();
  if ((Object.values(ProjectStatus) as string[]).includes(lower)) return lower as ProjectStatus;
  return undefined;
}

/** 解析单元格为 YYYY-MM-DD 日期字符串；空/占位符/- 返回 undefined。兼容 Date / Excel 序列号 / 字符串。 */
function parseDateCell(raw: unknown): string | undefined {
  if (raw == null) return undefined;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return undefined;
    const p = (n: number) => String(n).padStart(2, '0');
    return `${raw.getFullYear()}-${p(raw.getMonth() + 1)}-${p(raw.getDate())}`;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return undefined;
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  }
  const s = String(raw).trim();
  if (!s || s === '-') return undefined;
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (!m) return undefined;
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

/**
 * 解析单元格为 datetime（开始时间 / 完成时间用）；空 / 占位符 '-' 返回 null。
 * 兼容 Date / Excel 序列号 / 'YYYY-MM-DD[ T]HH:mm[:ss]' 字符串。
 */
function parseDateTimeCell(raw: unknown): Date | null {
  if (raw == null) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const d = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const s = String(raw).trim();
  if (!s || s === '-') return null;
  const m = s.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (!m) return null;
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4] ?? 0),
    Number(m[5] ?? 0),
    Number(m[6] ?? 0),
  );
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 解析 ID 单元格为整数；空/非法返回 undefined。 */
function parseIdCell(raw: unknown): number | undefined {
  if (raw == null) return undefined;
  const num = Number(raw);
  if (!Number.isInteger(num)) return undefined;
  return num;
}

/**
 * 读取单元格，区分「列不存在」与「单元格为空」：
 * - 列不存在：present=false，调用方应保持「不修改该字段」。
 * - 列存在但单元格为空 / 为导出占位符 '-'：present=true 且 raw=''，调用方应清空该字段。
 */
function cellOf(
  row: Record<string, unknown>,
  header: string,
): { present: boolean; raw: string } {
  const target = normalizeKey(header);
  for (const k of Object.keys(row)) {
    if (normalizeKey(k) === target) {
      const v = row[k];
      if (v == null) return { present: true, raw: '' };
      if (typeof v === 'string') return { present: true, raw: v.trim() };
      return { present: true, raw: String(v).trim() };
    }
  }
  return { present: false, raw: '' };
}

/**
 * 用户导出列（与 admin-web/src/pages/Users.tsx 表格字段保持一致）：
 * ID / 姓名 / 手机 / 登录账号 / 昵称 / 邮箱 / 性别 / 生日 / 职位 / 部门 / 角色 / 状态 / 创建时间 / 更新时间。
 * 状态 / 性别使用中文标签，空值用 '-' 占位。
 */
const USER_COLUMNS: ExcelColumn<AdminUser>[] = [
  { header: 'ID', key: 'id' },
  { header: '姓名*', key: 'name', width: 16 },
  { header: '手机', key: 'phone', width: 16 },
  { header: '登录账号', key: 'username', width: 16 },
  { header: '昵称', key: 'nickname', width: 16, format: (r) => r.nickname || '-' },
  { header: '邮箱', key: 'email', width: 24, format: (r) => r.email ?? '-' },
  {
    header: '性别',
    key: 'sex',
    width: 10,
    format: (r) => (r.sex ? SEX_LABELS[r.sex] : '-'),
  },
  { header: '生日', key: 'birthday', width: 14, format: (r) => r.birthday ?? '-' },
  { header: '职位', key: 'positionName', width: 16, format: (r) => r.positionName ?? '-' },
  { header: '部门', key: 'departmentName', width: 18, format: (r) => r.departmentName ?? '-' },
  {
    header: '角色',
    key: 'roles',
    width: 28,
    format: (r) => r.roles.join(';') || '-',
  },
  {
    header: '状态',
    key: 'status',
    width: 12,
    format: (r) => USER_STATUS_LABELS[r.status] ?? r.status,
  },
  {
    header: '创建时间',
    key: 'createdAt',
    width: 22,
    format: (r) => formatDateTime(r.createdAt),
  },
  {
    header: '更新时间',
    key: 'updatedAt',
    width: 22,
    format: (r) => formatDateTime(r.updatedAt),
  },
];

/**
 * 通用表导出/导入辅助。
 * - 导出：列表查询 → 转 .xlsx Buffer。
 * - 导入：上传 .xlsx 解析 → upsert 到 DB。
 *
 * 所有方法假定调用方已通过 @Roles('PROJECT_ADMIN') 守卫。
 */
@Injectable()
export class AdminExcelService {
  private readonly logger = new Logger(AdminExcelService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
    @InjectRepository(UserRole)
    private readonly userRolesRepository: Repository<UserRole>,
    @InjectRepository(Company)
    private readonly companiesRepository: Repository<Company>,
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    @InjectRepository(ChatGroup)
    private readonly groupsRepository: Repository<ChatGroup>,
    @InjectRepository(GroupMember)
    private readonly membersRepository: Repository<GroupMember>,
    @InjectRepository(Config)
    private readonly configsRepository: Repository<Config>,
    @InjectRepository(ScheduledTaskTemplate)
    private readonly templatesRepository: Repository<ScheduledTaskTemplate>,
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly adminService: AdminService,
  ) {}

  // ------------------------------------------------------------------ 用户

  async exportUsers(): Promise<Buffer> {
    const rows = await this.adminService.listUsers();
    return workbookFromRows(rows, USER_COLUMNS, '用户');
  }

  async importUsers(buf: Buffer): Promise<ImportSummary> {
    const rows = rowsFromWorkbook(buf);
    const summary: ImportSummary = { created: 0, updated: 0, skipped: 0, errors: [] };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rownum = i + 2; // 表头占一行
      const name = pickByHeader(row, '姓名*') ?? pickByHeader(row, '姓名');
      if (!name || typeof name !== 'string') {
        summary.errors.push({ row: rownum, message: '姓名为必填' });
        summary.skipped += 1;
        continue;
      }
      // 手机号：兼容 Excel 把 11 位号码存成数字（number/科学计数法）的情况。
      // number → 转整数文本；字符串直接使用；空/占位符 → ''。
      const phoneRaw = pickByHeader(row, '手机');
      const phone =
        typeof phoneRaw === 'number' && Number.isFinite(phoneRaw)
          ? String(Math.trunc(phoneRaw))
          : typeof phoneRaw === 'string'
            ? phoneRaw.trim()
            : '';
      const usernameRaw = pickByHeader(row, '登录账号');
      const username = typeof usernameRaw === 'string' ? usernameRaw : null;

      // 状态宽松匹配（中文标签 / 英文枚举均可），缺省视为 ACTIVE。
      const statusRaw = pickByHeader(row, '状态');
      const status = normalizeStatus(statusRaw);

      // 角色：空 / 导出占位符 '-' 视为「不改动角色」。
      const rolesRaw = pickByHeader(row, '角色编码（;分隔）') ?? pickByHeader(row, '角色编码') ?? pickByHeader(row, '角色');
      const roles =
        typeof rolesRaw === 'string' && rolesRaw.trim() && rolesRaw.trim() !== '-'
          ? rolesRaw.split(/[;,]/).map((s) => s.trim()).filter(Boolean)
          : [];

      // 可选扩展字段（与导出列对齐）。
      // 约定：导出模板用 '-' 占位空值；列缺失=不改动该字段，单元格为 '-'/空=清空该字段。
      const nicknameCell = cellOf(row, '昵称');
      const nickname = nicknameCell.present
        ? nicknameCell.raw && nicknameCell.raw !== '-' ? nicknameCell.raw : ''
        : undefined;

      const emailCell = cellOf(row, '邮箱');
      const email = emailCell.present
        ? emailCell.raw && emailCell.raw !== '-' ? emailCell.raw : null
        : undefined;

      const birthdayCell = rawCellOf(row, '生日');
      const birthday =
        birthdayCell.present ? parseBirthdayValue(birthdayCell.raw) : undefined;

      const sexCell = cellOf(row, '性别');
      const sex = sexCell.present ? normalizeSex(sexCell.raw) : undefined;

      const positionCell = cellOf(row, '职位');
      const positionName = positionCell.present
        ? positionCell.raw && positionCell.raw !== '-' ? positionCell.raw : ''
        : undefined;

      const departmentCell = cellOf(row, '部门');
      const departmentName = departmentCell.present
        ? departmentCell.raw && departmentCell.raw !== '-' ? departmentCell.raw : ''
        : undefined;

      try {
        const idRaw = pickByHeader(row, 'ID');
        const id = idRaw && !Number.isNaN(Number(idRaw)) ? Number(idRaw) : null;
        if (id) {
          // 更新：列缺失（undefined）才不改动该字段；'-'/空 单元格会清空对应字段。
          const updates: Parameters<typeof this.adminService.updateUser>[1] = {
            name,
            phone,
            status,
            ...(roles.length ? { roles } : {}),
            ...(nickname !== undefined ? { nickname } : {}),
            ...(email !== undefined ? { email } : {}),
            ...(birthday !== undefined ? { birthday } : {}),
            ...(sex !== undefined ? { sex } : {}),
            ...(positionName !== undefined ? { positionName } : {}),
            ...(departmentName !== undefined ? { departmentName } : {}),
          };
          await this.adminService.updateUser(id, updates);
          summary.updated += 1;
        } else {
          await this.adminService.createUser({
            name,
            phone,
            username: username ?? undefined,
            roles,
            ...(nickname !== undefined ? { nickname } : {}),
            ...(email !== undefined ? { email } : {}),
            ...(birthday !== undefined ? { birthday } : {}),
            ...(sex !== undefined ? { sex } : {}),
            ...(positionName ? { positionName } : {}),
            ...(departmentName ? { departmentName } : {}),
          });
          summary.created += 1;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        summary.errors.push({ row: rownum, message });
        summary.skipped += 1;
        this.logger.warn(`导入用户第 ${rownum} 行失败: ${message}`);
      }
    }
    return summary;
  }

  // ------------------------------------------------------------------ 角色（仅导出）

  async exportRoles(): Promise<Buffer> {
    const rows = await this.adminService.listRoles();
    const cols: ExcelColumn<Role>[] = [
      { header: 'ID', key: 'id' },
      { header: '编码', key: 'code', width: 28 },
      { header: '名称', key: 'name', width: 24 },
    ];
    return workbookFromRows(rows, cols, '角色');
  }

  // ------------------------------------------------------------------ 外协单位

  private static readonly COMPANY_COLUMNS: ExcelColumn<Company>[] = [
    { header: 'ID', key: 'id' },
    { header: '单位名称*', key: 'name', width: 32 },
    {
      header: '公司性质',
      key: 'side',
      width: 12,
      format: (row) => (row.side === CompanySide.PARTY_A ? '甲方' : '乙方'),
    },
    { header: '合同编号', key: 'contractNo', width: 20 },
    { header: '联系人及联系方式', key: 'contactPerson', width: 32 },
  ];

  async exportCompanies(): Promise<Buffer> {
    const rows = await this.adminService.listCompanies();
    return workbookFromRows(rows, AdminExcelService.COMPANY_COLUMNS, '外协单位');
  }

  async importCompanies(buf: Buffer): Promise<ImportSummary> {
    const rows = rowsFromWorkbook(buf);
    const summary: ImportSummary = { created: 0, updated: 0, skipped: 0, errors: [] };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rownum = i + 2;
      const name = pickByHeader(row, '单位名称*') ?? pickByHeader(row, '单位名称');
      if (!name || typeof name !== 'string') {
        summary.errors.push({ row: rownum, message: '单位名称为必填' });
        summary.skipped += 1;
        continue;
      }
      const contractNoRaw = pickByHeader(row, '合同编号');
      const contractNo = typeof contractNoRaw === 'string' ? contractNoRaw : '';
      const contactRaw = pickByHeader(row, '联系人及联系方式');
      const contactPerson = typeof contactRaw === 'string' ? contactRaw : '';
      const sideRaw = pickByHeader(row, '公司性质');
      const side =
        sideRaw === '甲方' || sideRaw === 'PARTY_A'
          ? CompanySide.PARTY_A
          : sideRaw === '乙方' || sideRaw === 'PARTY_B'
            ? CompanySide.PARTY_B
            : undefined;

      const idRaw = pickByHeader(row, 'ID');
      const id = idRaw && !Number.isNaN(Number(idRaw)) ? Number(idRaw) : null;
      try {
        if (id) {
          await this.adminService.updateCompany(id, { name, contractNo, contactPerson, side });
          summary.updated += 1;
        } else {
          await this.adminService.createCompany({ name, contractNo, contactPerson, side });
          summary.created += 1;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        summary.errors.push({ row: rownum, message });
        summary.skipped += 1;
        this.logger.warn(`导入外协单位第 ${rownum} 行失败: ${message}`);
      }
    }
    return summary;
  }

  // ------------------------------------------------------------------ 项目

  /** 项目状态 → 中文标签。 */
  private static readonly PROJECT_STATUS_LABELS: Record<string, string> = {
    planning: '规划',
    ongoing: '进行中',
    completed: '已完成',
    suspended: '已暂停',
  };

  private static readonly PROJECT_COLUMNS: ExcelColumn<ProjectItem>[] = [
    { header: 'ID', key: 'id' },
    { header: '项目名称*', key: 'name', width: 28 },
    { header: '描述', key: 'description', width: 36 },
    { header: '开始日期', key: 'startDate', width: 14, format: (r) => r.startDate ?? '-' },
    { header: '结束日期', key: 'endDate', width: 14, format: (r) => r.endDate ?? '-' },
    {
      header: '状态',
      key: 'status',
      width: 12,
      format: (r) => AdminExcelService.PROJECT_STATUS_LABELS[r.status] ?? r.status,
    },
    { header: '经办人ID', key: 'managerId', width: 12, format: (r) => r.managerId ?? '-' },
    { header: '经办人', key: 'managerName', width: 16, format: (r) => r.managerName ?? '-' },
    {
      header: '乙方公司ID',
      key: 'contractedCompanyId',
      width: 14,
      format: (r) => r.contractedCompanyId ?? '-',
    },
    { header: '乙方公司', key: 'contractedCompanyName', width: 20, format: (r) => r.contractedCompanyName ?? '-' },
    {
      header: '甲方公司ID',
      key: 'clientCompanyId',
      width: 14,
      format: (r) => r.clientCompanyId ?? '-',
    },
    { header: '甲方公司', key: 'clientCompanyName', width: 20, format: (r) => r.clientCompanyName ?? '-' },
    {
      header: '合同ID',
      key: 'contractId',
      width: 12,
      format: (r) => r.contractId ?? '-',
    },
    { header: '合同', key: 'contractName', width: 20, format: (r) => r.contractName ?? '-' },
    {
      header: '项目金额',
      key: 'contractAmount',
      width: 16,
      format: (r) => (r.contractAmount != null ? String(r.contractAmount) : '-'),
    },
    { header: '群ID', key: 'groupId', width: 12, format: (r) => r.groupId ?? '-' },
  ];

  async exportProjects(): Promise<Buffer> {
    const rows = await this.adminService.listProjects();
    return workbookFromRows(rows, AdminExcelService.PROJECT_COLUMNS, '项目');
  }

  async importProjects(buf: Buffer): Promise<ImportSummary> {
    const rows = rowsFromWorkbook(buf);
    const summary: ImportSummary = { created: 0, updated: 0, skipped: 0, errors: [] };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rownum = i + 2;
      const name = pickByHeader(row, '项目名称*') ?? pickByHeader(row, '项目名称');
      if (!name || typeof name !== 'string') {
        summary.errors.push({ row: rownum, message: '项目名称为必填' });
        summary.skipped += 1;
        continue;
      }
      const descRaw = pickByHeader(row, '描述');
      const description = typeof descRaw === 'string' ? descRaw : '';

      const startDate = parseDateCell(pickByHeader(row, '开始日期'));
      const endDate = parseDateCell(pickByHeader(row, '结束日期'));
      const status = normalizeProjectStatus(pickByHeader(row, '状态'));
      const managerId = parseIdCell(pickByHeader(row, '经办人ID'));
      const contractedCompanyId = parseIdCell(pickByHeader(row, '乙方公司ID'));
      const clientCompanyId = parseIdCell(pickByHeader(row, '甲方公司ID'));
      const contractId = parseIdCell(pickByHeader(row, '合同ID'));
      const amountRaw = pickByHeader(row, '项目金额');
      const contractAmount =
        typeof amountRaw === 'number' && Number.isFinite(amountRaw)
          ? String(amountRaw)
          : typeof amountRaw === 'string' && amountRaw.trim() && amountRaw.trim() !== '-'
            ? amountRaw.trim()
            : null;

      const idRaw = pickByHeader(row, 'ID');
      const id = idRaw && !Number.isNaN(Number(idRaw)) ? Number(idRaw) : null;
      try {
        if (id) {
          await this.adminService.updateProject(id, {
            name,
            description,
            startDate,
            endDate,
            status,
            managerId,
            contractedCompanyId,
            clientCompanyId,
            contractId,
            contractAmount,
          });
          summary.updated += 1;
        } else {
          await this.adminService.createProject({
            name,
            description,
            startDate: startDate ?? undefined,
            endDate: endDate ?? undefined,
            status,
            managerId: managerId ?? undefined,
            contractedCompanyId: contractedCompanyId ?? undefined,
            clientCompanyId: clientCompanyId ?? undefined,
            contractId: contractId ?? undefined,
            contractAmount: contractAmount ?? undefined,
          });
          summary.created += 1;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        summary.errors.push({ row: rownum, message });
        summary.skipped += 1;
        this.logger.warn(`导入项目第 ${rownum} 行失败: ${message}`);
      }
    }
    return summary;
  }

  // ------------------------------------------------------------------ 群成员

  private static readonly MEMBER_COLUMNS: ExcelColumn<{
    groupId: number;
    userId: number;
    name: string;
    phone: string;
    roles: string[];
  }>[] = [
    { header: '群ID*', key: 'groupId', width: 12 },
    { header: '用户ID*', key: 'userId', width: 12 },
    { header: '姓名', key: 'name', width: 16 },
    { header: '手机', key: 'phone', width: 16 },
    {
      header: '角色',
      key: 'roles',
      width: 24,
      format: (r) => r.roles.join(';'),
    },
  ];

  async exportGroupMembers(groupId?: number): Promise<Buffer> {
    const groupIds = groupId
      ? [groupId]
      : (await this.groupsRepository.find()).map((g) => g.id);
    const flatRows: Array<{
      groupId: number;
      userId: number;
      name: string;
      phone: string;
      roles: string[];
    }> = [];
    for (const gid of groupIds) {
      const members = await this.adminService.listGroupMembers(gid);
      for (const m of members) {
        flatRows.push({
          groupId: gid,
          userId: m.userId,
          name: m.name,
          phone: m.phone,
          roles: m.roles,
        });
      }
    }
    return workbookFromRows(flatRows, AdminExcelService.MEMBER_COLUMNS, '群成员');
  }

  async importGroupMembers(buf: Buffer): Promise<ImportSummary> {
    const rows = rowsFromWorkbook(buf);
    const summary: ImportSummary = { created: 0, updated: 0, skipped: 0, errors: [] };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rownum = i + 2;
      const groupIdRaw = pickByHeader(row, '群ID*') ?? pickByHeader(row, '群ID');
      const userIdRaw = pickByHeader(row, '用户ID*') ?? pickByHeader(row, '用户ID');
      const groupId = Number(groupIdRaw);
      const userId = Number(userIdRaw);
      if (!Number.isInteger(groupId) || !Number.isInteger(userId)) {
        summary.errors.push({ row: rownum, message: '群ID 和 用户ID 为必填整数' });
        summary.skipped += 1;
        continue;
      }
      try {
        const existing = await this.membersRepository.findOne({ where: { groupId, userId } });
        if (existing) {
          summary.skipped += 1; // 已在群内，不重复添加
        } else {
          await this.adminService.addGroupMember(groupId, userId);
          summary.created += 1;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        summary.errors.push({ row: rownum, message });
        summary.skipped += 1;
        this.logger.warn(`导入群成员第 ${rownum} 行失败: ${message}`);
      }
    }
    return summary;
  }

  // ------------------------------------------------------------------ 配置

  private static readonly CONFIG_COLUMNS: ExcelColumn<Config>[] = [
    { header: 'ID', key: 'id' },
    { header: '配置键*', key: 'key', width: 28 },
    { header: '值*', key: 'value', width: 32 },
    { header: '说明', key: 'description', width: 36 },
  ];

  async exportConfigs(): Promise<Buffer> {
    const rows = await this.adminService.listConfigs();
    return workbookFromRows(rows, AdminExcelService.CONFIG_COLUMNS, '系统配置');
  }

  async importConfigs(buf: Buffer): Promise<ImportSummary> {
    const rows = rowsFromWorkbook(buf);
    const summary: ImportSummary = { created: 0, updated: 0, skipped: 0, errors: [] };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rownum = i + 2;
      const key = pickByHeader(row, '配置键*') ?? pickByHeader(row, '配置键');
      const value = pickByHeader(row, '值*') ?? pickByHeader(row, '值');
      if (!key || typeof key !== 'string' || typeof value !== 'string') {
        summary.errors.push({ row: rownum, message: '配置键 与 值为必填' });
        summary.skipped += 1;
        continue;
      }
      try {
        await this.adminService.upsertConfig({ key, value });
        const existing = await this.configsRepository.findOne({ where: { key } });
        if (existing && existing.value === value) {
          summary.updated += 1;
        } else {
          summary.created += 1;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        summary.errors.push({ row: rownum, message });
        summary.skipped += 1;
        this.logger.warn(`导入配置第 ${rownum} 行失败: ${message}`);
      }
    }
    return summary;
  }

  // ------------------------------------------------------------------ 定时模板

  private static readonly TEMPLATE_COLUMNS: ExcelColumn<ScheduledTaskTemplate>[] = [
    { header: 'ID', key: 'id' },
    { header: '项目ID*', key: 'projectId', width: 12 },
    { header: '模板名称*', key: 'name', width: 24 },
    { header: '周期*', key: 'cycle', width: 12 },
    { header: '任务名称', key: 'taskName', width: 24 },
    { header: '任务类别', key: 'taskCategory', width: 16 },
    { header: '任务内容', key: 'taskContent', width: 40 },
    {
      header: '开始时间',
      key: 'startAt',
      width: 20,
      format: (r) => formatDateTime(r.startAt),
    },
    {
      header: '完成时间',
      key: 'completedAt',
      width: 20,
      format: (r) => formatDateTime(r.completedAt),
    },
    {
      header: '开工前提醒(天)',
      key: 'notifyLeadDays',
      width: 16,
      format: (r) => (r.notifyLeadDays == null ? '' : String(r.notifyLeadDays)),
    },
    {
      header: '启用',
      key: 'enabled',
      width: 10,
      format: (r) => (r.enabled ? '是' : '否'),
    },
  ];

  async exportTemplates(projectId?: number): Promise<Buffer> {
    const allProjects = await this.projectsRepository.find();
    const templates: ScheduledTaskTemplate[] = [];
    for (const p of projectId ? [{ id: projectId } as Project] : allProjects) {
      const list = await this.templatesRepository.find({ where: { projectId: p.id } });
      templates.push(...list);
    }
    const rows = templates.map((t) => {
      const payload = (t.payload ?? {}) as Record<string, unknown>;
      return {
        ...t,
        taskName: typeof payload.taskName === 'string' ? payload.taskName : '',
        taskCategory: typeof payload.taskCategory === 'string' ? payload.taskCategory : '',
        taskContent: typeof payload.taskContent === 'string' ? payload.taskContent : '',
      } as ScheduledTaskTemplate;
    });
    return workbookFromRows(rows, AdminExcelService.TEMPLATE_COLUMNS, '定时模板');
  }

  async importTemplates(buf: Buffer): Promise<ImportSummary> {
    const rows = rowsFromWorkbook(buf);
    const summary: ImportSummary = { created: 0, updated: 0, skipped: 0, errors: [] };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rownum = i + 2;
      const projectIdRaw = pickByHeader(row, '项目ID*') ?? pickByHeader(row, '项目ID');
      const nameRaw = pickByHeader(row, '模板名称*') ?? pickByHeader(row, '模板名称');
      const cycleRaw = pickByHeader(row, '周期*') ?? pickByHeader(row, '周期');
      const projectId = Number(projectIdRaw);
      if (!Number.isInteger(projectId) || !nameRaw || !cycleRaw) {
        summary.errors.push({ row: rownum, message: '项目ID、模板名称、周期为必填' });
        summary.skipped += 1;
        continue;
      }
      const cycleUpper = String(cycleRaw).toUpperCase();
      if (!Object.values(ScheduleCycle).includes(cycleUpper as ScheduleCycle)) {
        summary.errors.push({ row: rownum, message: `周期取值非法：${cycleRaw}` });
        summary.skipped += 1;
        continue;
      }
      const taskName = String(pickByHeader(row, '任务名称') ?? '');
      const taskCategory = String(pickByHeader(row, '任务类别') ?? '');
      const taskContent = String(pickByHeader(row, '任务内容') ?? '');
      const enabledRaw = pickByHeader(row, '启用');
      const enabled =
        enabledRaw === undefined ? true : !['否', 'false', '0', 'N'].includes(String(enabledRaw).toLowerCase());
      // 开始/完成时间：空单元格或占位符 '-' 视为清空（null）。
      const startAt = parseDateTimeCell(pickByHeader(row, '开始时间'));
      const completedAt = parseDateTimeCell(pickByHeader(row, '完成时间'));
      // 开工前提醒天数：空 / 非数字回落到默认 7 天。
      const notifyLeadDaysRaw = Number(pickByHeader(row, '开工前提醒(天)'));
      const notifyLeadDays = Number.isFinite(notifyLeadDaysRaw)
        ? Math.max(0, Math.trunc(notifyLeadDaysRaw))
        : DEFAULT_NOTIFY_LEAD_DAYS;

      try {
        const idRaw = pickByHeader(row, 'ID');
        const id = idRaw && !Number.isNaN(Number(idRaw)) ? Number(idRaw) : null;
        if (id) {
          await this.templatesRepository.update(id, {
            projectId,
            name: String(nameRaw),
            cycle: cycleUpper as ScheduleCycle,
            startAt,
            completedAt,
            notifyLeadDays,
            enabled,
            payload: { taskName, taskCategory, taskContent },
          });
          summary.updated += 1;
        } else {
          const saved = this.templatesRepository.create({
            projectId,
            name: String(nameRaw),
            cycle: cycleUpper as ScheduleCycle,
            startAt,
            completedAt,
            notifyLeadDays,
            enabled,
            payload: { taskName, taskCategory, taskContent },
          });
          await this.templatesRepository.save(saved);
          summary.created += 1;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        summary.errors.push({ row: rownum, message });
        summary.skipped += 1;
        this.logger.warn(`导入定时模板第 ${rownum} 行失败: ${message}`);
      }
    }
    return summary;
  }

  // ------------------------------------------------------------------ 工单台账（仅导出：导入会经过复杂业务校验，落 service 风险大）

  private static readonly TASK_COLUMNS: ExcelColumn<Task>[] = [
    { header: 'ID', key: 'id' },
    { header: '单据编号', key: 'orderNo', width: 24 },
    {
      header: '类型',
      key: 'type',
      width: 16,
      format: (r) =>
        ({
          [TaskType.APPROVAL]: '任务审批单',
          [TaskType.TASK]: '任务单',
          [TaskType.QUANTITY]: '工程量确认单',
          [TaskType.ACCEPTANCE]: '完工验收单',
        })[r.type] ?? String(r.type),
    },
    { header: '任务名称', key: 'taskName', width: 28 },
    { header: '任务类别', key: 'taskCategory', width: 14 },
    { header: '项目ID', key: 'projectId', width: 12 },
    { header: '群ID', key: 'groupId', width: 12 },
    {
      header: '状态',
      key: 'status',
      width: 16,
      format: (r) =>
        ({
          [TaskStatus.DRAFT]: '草稿',
          [TaskStatus.PENDING_CONFIRM]: '待确认',
          [TaskStatus.IN_PROGRESS]: '审批中',
          [TaskStatus.COMPLETED]: '已完成',
          [TaskStatus.ARCHIVED]: '已归档',
        })[r.status] ?? r.status,
    },
    { header: '金额估算', key: 'amountEstimate', width: 14 },
    { header: '来源', key: 'source', width: 12 },
    { header: '是否免费工单', key: 'isFree', width: 14, format: (r) => (r.isFree ? '是' : '否') },
    {
      header: '创建时间',
      key: 'createdAt',
      width: 22,
      format: (r) => new Date(r.createdAt).toISOString(),
    },
  ];

  async exportTasks(query: {
    projectId?: number;
    groupId?: number;
    type?: TaskType;
    status?: TaskStatus;
    isFree?: boolean;
    orderNo?: string;
  }): Promise<Buffer> {
    const rows = await this.adminService.listTasks(query);
    return workbookFromRows(rows, AdminExcelService.TASK_COLUMNS, '工单台账');
  }
}
