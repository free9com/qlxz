import http from 'node:http';
import type { Connect, Plugin } from 'vite';
import * as XLSX from 'xlsx';

/** 真实后端地址（与 vite.config.ts 的 proxy target 保持一致）。 */
const BACKEND_ORIGIN = 'http://127.0.0.1:3000';

/**
 * 探测真实后端是否可用（1 秒内连不上即视为未启动）。
 * 用于决定 Mock 是否接管请求。
 */
function isBackendUp(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`${BACKEND_ORIGIN}/health`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

/**
 * 前端开发专用 Mock 插件（仅本地 dev）。
 *
 * 目的：在「后端/MySQL 未启动」的情况下，仍能在浏览器里完整测试
 * http://localhost:5173/users 页面的表格展示、以及 Excel 导出/导入全流程。
 *
 * 覆盖接口：
 *   POST /auth/password-login         —— 固定账号 admin/admin123 返回假 token
 *   GET  /admin/users                 —— 返回内存中的 mock 用户列表
 *   GET  /admin/users/pending         —— 返回待激活用户
 *   GET  /admin/roles                 —— 返回 mock 角色
 *   GET  /admin/users/export          —— 用 xlsx 库生成真实 .xlsx 文件
 *   POST /admin/users/import          —— 用 xlsx 库解析上传文件并 upsert 内存数据
 *
 * 重要：启动时若探测到真实后端已运行，则完全不安装 Mock 中间件，所有请求透传。
 * 否则 Mock 会静默遮蔽真实接口（例如返回的合同 id 在库里并不存在，导致
 * 上传附件等下游接口 401/404）。后端未启动时才启用 Mock。
 *
 * 生产环境不加载（仅在 vite dev 生效）。
 */

// 角色编码 → 中文名（与前端 constants.ts ROLE_LABELS 对齐）。
const ROLE_LABELS: Record<string, string> = {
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

const USER_STATUS_LABELS: Record<string, string> = {
  PENDING: '待激活',
  ACTIVE: '已激活',
  DISABLED: '已停用',
};

const SEX_LABELS: Record<string, string> = { male: '男', female: '女', other: '其他' };

// 用户导出列（与后端 admin.excel.service USER_COLUMNS / 前端 Users.tsx 字段对齐）。
const USER_HEADERS = [
  'ID',
  '姓名*',
  '手机',
  '登录账号',
  '昵称',
  '邮箱',
  '性别',
  '生日',
  '职位',
  '部门',
  '角色',
  '状态',
  '创建时间',
  '更新时间',
];

interface MockUser {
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
  positionName: string | null;
  departmentName: string | null;
  roles: string[];
  status: 'PENDING' | 'ACTIVE' | 'DISABLED';
  createdAt: string;
  updatedAt: string;
}

let nextId = 100;

function now(): string {
  return new Date().toISOString();
}

function seedUsers(): MockUser[] {
  const mk = (
    id: number,
    name: string,
    phone: string,
    roles: string[],
    status: MockUser['status'],
    extra: Partial<MockUser> = {},
  ): MockUser => ({
    id,
    openid: '',
    username: null,
    name,
    phone,
    nickname: '',
    avatarUrl: null,
    sex: null,
    birthday: null,
    email: null,
    positionName: null,
    departmentName: null,
    roles,
    status,
    createdAt: now(),
    updatedAt: now(),
    ...extra,
  });

  return [
    mk(1, '系统管理员', '13800000001', ['PROJECT_ADMIN'], 'ACTIVE', {
      username: 'admin',
      nickname: '管理员',
      sex: 'male',
      positionName: '系统管理',
      departmentName: '信息技术部',
    }),
    mk(2, '张伟', '13800000002', ['REPAIR_LEADER', 'PROJECT_ADMIN'], 'ACTIVE', {
      username: 'zhangwei',
      nickname: '老张',
      sex: 'male',
      birthday: '1985-03-12',
      email: 'zhangwei@example.com',
      positionName: '维修班长',
      departmentName: '设备维修部',
    }),
    mk(3, '李娜', '13800000003', ['DEPT_MANAGER_SUPERVISING'], 'ACTIVE', {
      username: 'lina',
      nickname: '娜姐',
      sex: 'female',
      birthday: '1990-07-21',
      email: 'lina@example.com',
      positionName: '部门经理',
      departmentName: '主管部门',
    }),
    mk(4, '王强', '13800000004', ['CONTRACTOR_LEADER', 'CONTRACTOR_WORKER'], 'ACTIVE', {
      username: 'wangqiang',
      nickname: '强哥',
      sex: 'male',
      birthday: '1988-11-02',
      positionName: '外协负责人',
      departmentName: '外协单位A',
    }),
    mk(5, '赵敏', '13800000005', ['OWNER_SITE_REP'], 'ACTIVE', {
      username: 'zhaomin',
      nickname: '敏姐',
      sex: 'female',
      birthday: '1992-01-18',
      email: 'zhaomin@example.com',
      positionName: '现场代表',
      departmentName: '业主单位',
    }),
    mk(6, '刘洋', '13800000006', ['GENERAL_MANAGER'], 'ACTIVE', {
      username: 'liuyang',
      nickname: '刘总',
      sex: 'male',
      positionName: '总经理',
      departmentName: '公司高层',
    }),
    mk(7, '陈静', '13800000007', ['DEPT_MANAGER_CONTRACT'], 'DISABLED', {
      username: 'chenjing',
      nickname: '静姐',
      sex: 'female',
      positionName: '部门经理',
      departmentName: '合同管理部',
    }),
    mk(8, '杨帆', '13800000008', ['CONTRACTOR_WORKER'], 'PENDING', {
      username: null,
      nickname: '',
      sex: 'male',
      positionName: '外协员工',
      departmentName: '外协单位B',
    }),
  ];
}

let users: MockUser[] = seedUsers();

let nextRoleId = 100;

let roles = [
  { id: 1, code: 'REPAIR_LEADER', name: '维修班长', createdAt: now(), updatedAt: now() },
  { id: 2, code: 'DEPT_MANAGER_SUPERVISING', name: '主管部门经理', createdAt: now(), updatedAt: now() },
  { id: 3, code: 'DEPT_MANAGER_CONTRACT', name: '合同管理部门经理', createdAt: now(), updatedAt: now() },
  { id: 4, code: 'VP_SUPERVISING', name: '主管部门副总', createdAt: now(), updatedAt: now() },
  { id: 5, code: 'VP_CONTRACT', name: '合同管理部门副总', createdAt: now(), updatedAt: now() },
  { id: 6, code: 'DIVISION_LEADER', name: '分管领导', createdAt: now(), updatedAt: now() },
  { id: 7, code: 'GENERAL_MANAGER', name: '总经理', createdAt: now(), updatedAt: now() },
  { id: 8, code: 'CONTRACTOR_WORKER', name: '外协员工', createdAt: now(), updatedAt: now() },
  { id: 9, code: 'CONTRACTOR_LEADER', name: '外协负责人', createdAt: now(), updatedAt: now() },
  { id: 10, code: 'OWNER_SITE_REP', name: '业主现场代表', createdAt: now(), updatedAt: now() },
  { id: 11, code: 'SITE_LEADER', name: '现场负责人', createdAt: now(), updatedAt: now() },
  { id: 12, code: 'PROJECT_ADMIN', name: '项目管理员', createdAt: now(), updatedAt: now() },
];

interface MockCompany {
  id: number;
  name: string;
  contractNo: string;
  contactPerson: string | null;
  side: 'PARTY_A' | 'PARTY_B';
  createdAt: string;
  updatedAt: string;
}

let companies: MockCompany[] = [
  { id: 1, name: '天工机电安装有限公司', contractNo: 'HT-2026-001', contactPerson: '王强', side: 'PARTY_B', createdAt: now(), updatedAt: now() },
  { id: 2, name: '华东建工集团', contractNo: 'HT-2026-002', contactPerson: '刘洋', side: 'PARTY_B', createdAt: now(), updatedAt: now() },
  { id: 3, name: '晟达装饰工程公司', contractNo: 'HT-2026-003', contactPerson: '赵敏', side: 'PARTY_B', createdAt: now(), updatedAt: now() },
  { id: 4, name: '恒信置业有限公司', contractNo: 'HT-2026-100', contactPerson: '陈静', side: 'PARTY_A', createdAt: now(), updatedAt: now() },
];

interface MockContract {
  id: number;
  contractNo: string;
  name: string;
  type: 'CONTRACT' | 'PURCHASE';
  partyA: string;
  partyB: string;
  amount: string | null;
  signDate: string | null;
  startDate: string | null;
  endDate: string | null;
  description: string;
  createdAt: string;
  updatedAt: string;
}

let nextContractId = 100;

let contracts: MockContract[] = [
  {
    id: 1,
    contractNo: 'HT-2026-001',
    name: '中央空调维修改造合同',
    type: 'CONTRACT',
    partyA: '恒信置业有限公司',
    partyB: '天工机电安装有限公司',
    amount: '2560000.00',
    signDate: '2026-02-20',
    startDate: '2026-03-01',
    endDate: '2026-09-30',
    description: '厂区中央空调维修改造总包合同',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    contractNo: 'HT-2026-002',
    name: '给排水改造合同',
    type: 'CONTRACT',
    partyA: '恒信置业有限公司',
    partyB: '华东建工集团',
    amount: '980000.00',
    signDate: '2026-01-05',
    startDate: '2026-01-10',
    endDate: '2026-06-30',
    description: '办公园区给排水系统升级',
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 3,
    contractNo: 'HT-2026-003',
    name: '研发楼装修合同',
    type: 'CONTRACT',
    partyA: '恒信置业有限公司',
    partyB: '晟达装饰工程公司',
    amount: '1200000.00',
    signDate: '2026-04-01',
    startDate: '2026-04-15',
    endDate: '2026-12-31',
    description: '研发楼三层办公区精装修',
    createdAt: now(),
    updatedAt: now(),
  },
];

let nextProjectId = 100;

interface MockProject {
  id: number;
  name: string;
  description: string;
  startDate: string | null;
  endDate: string | null;
  status: 'planning' | 'ongoing' | 'completed' | 'suspended';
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

let projects: MockProject[] = [
  {
    id: 1,
    name: '厂区中央空调维修改造',
    description: '中央空调机组大修与能效提升',
    startDate: '2026-03-01',
    endDate: '2026-09-30',
    status: 'ongoing',
    managerId: 2,
    managerName: '张伟',
    contractedCompanyId: 1,
    contractedCompanyName: '天工机电安装有限公司',
    clientCompanyId: 4,
    clientCompanyName: '恒信置业有限公司',
    contractId: 1,
    contractName: '中央空调维修改造合同',
    contractAmount: '2560000.00',
    groupId: 11,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 2,
    name: '办公园区给排水改造',
    description: '老旧管道更换与排水系统升级',
    startDate: '2026-01-10',
    endDate: '2026-06-30',
    status: 'completed',
    managerId: 3,
    managerName: '李娜',
    contractedCompanyId: 2,
    contractedCompanyName: '华东建工集团',
    clientCompanyId: 4,
    clientCompanyName: '恒信置业有限公司',
    contractId: 2,
    contractName: '给排水改造合同',
    contractAmount: '980000.00',
    groupId: 12,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 3,
    name: '研发楼内部装修工程',
    description: '三层办公区精装修',
    startDate: null,
    endDate: null,
    status: 'planning',
    managerId: 1,
    managerName: '系统管理员',
    contractedCompanyId: null,
    contractedCompanyName: null,
    clientCompanyId: null,
    clientCompanyName: null,
    contractId: null,
    contractName: null,
    contractAmount: null,
    groupId: 13,
    createdAt: now(),
    updatedAt: now(),
  },
];

function formatDate(v: string | null | undefined): string {
  return v ?? '-';
}

function formatDateTime(v: string | null | undefined): string {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '-';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function buildExportBuffer(): Buffer {
  const aoa: (string | number)[][] = [USER_HEADERS];
  for (const u of users) {
    aoa.push([
      u.id,
      u.name,
      u.phone,
      u.username ?? '-',
      u.nickname || '-',
      u.email ?? '-',
      u.sex ? SEX_LABELS[u.sex] : '-',
      u.birthday ?? '-',
      u.positionName ?? '-',
      u.departmentName ?? '-',
      u.roles.join(';') || '-',
      USER_STATUS_LABELS[u.status],
      formatDateTime(u.createdAt),
      formatDateTime(u.updatedAt),
    ]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '用户');
  return XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
}

/** 性别：支持中文/英文宽松匹配。 */
function normalizeSex(raw: unknown): MockUser['sex'] {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase();
  if (['male', '男', 'm'].includes(s)) return 'male';
  if (['female', '女', 'f'].includes(s)) return 'female';
  if (['other', '其他'].includes(s)) return 'other';
  return null;
}

/** 状态：支持中文标签/英文枚举。 */
function normalizeStatus(raw: unknown): MockUser['status'] {
  if (raw == null) return 'ACTIVE';
  const s = String(raw).trim();
  if (Object.values(USER_STATUS_LABELS).includes(s)) {
    return (Object.keys(USER_STATUS_LABELS) as MockUser['status'][]).find(
      (k) => USER_STATUS_LABELS[k] === s,
    )!;
  }
  const upper = s.toUpperCase();
  if (['PENDING', 'ACTIVE', 'DISABLED'].includes(upper)) return upper as MockUser['status'];
  return 'ACTIVE';
}

function parseBirthday(raw: unknown): string | null {
  if (raw == null) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${raw.getFullYear()}-${p(raw.getMonth() + 1)}-${p(raw.getDate())}`;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = Math.round((raw - 25569) * 86400 * 1000);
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

/** 解析 ID 单元格为整数；空/非法返回 undefined。 */
function parseIdCell(raw: unknown): number | undefined {
  if (raw == null) return undefined;
  const num = Number(raw);
  if (!Number.isInteger(num)) return undefined;
  return num;
}

/** 从首行取单元格（按表头名，忽略大小写）。 */
function pick(row: Record<string, unknown>, header: string): unknown {
  const target = header.trim().toLowerCase();
  for (const k of Object.keys(row)) {
    if (k.trim().toLowerCase() === target) return row[k];
  }
  return undefined;
}

function handleImport(buf: Buffer): {
  created: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; message: string }>;
} {
  const summary = { created: 0, updated: 0, skipped: 0, errors: [] as Array<{ row: number; message: string }> };
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  rows.forEach((row, i) => {
    const rownum = i + 2; // 表头占一行
    try {
      const name = pick(row, '姓名*') ?? pick(row, '姓名');
      if (!name || typeof name !== 'string') {
        summary.errors.push({ row: rownum, message: '姓名为必填' });
        summary.skipped += 1;
        return;
      }

      const phoneRaw = pick(row, '手机');
      const phone =
        typeof phoneRaw === 'number' && Number.isFinite(phoneRaw)
          ? String(Math.trunc(phoneRaw))
          : typeof phoneRaw === 'string'
            ? phoneRaw.trim()
            : '';

      const status = normalizeStatus(pick(row, '状态'));

      // 角色：空 / 占位符 '-' 视为不改动。
      const rolesRaw = pick(row, '角色编码') ?? pick(row, '角色');
      const roles =
        typeof rolesRaw === 'string' && rolesRaw.trim() && rolesRaw.trim() !== '-'
          ? rolesRaw.split(/[;,]/).map((s) => s.trim()).filter(Boolean)
          : [];

      const nicknameRaw = String(pick(row, '昵称') ?? '');
      const nickname = nicknameRaw && nicknameRaw !== '-' ? nicknameRaw : '';
      const emailRaw = String(pick(row, '邮箱') ?? '');
      const email = emailRaw && emailRaw !== '-' ? emailRaw : null;
      const birthday = parseBirthday(pick(row, '生日'));
      const sex = normalizeSex(pick(row, '性别'));
      const positionRaw = String(pick(row, '职位') ?? '');
      const positionName = positionRaw && positionRaw !== '-' ? positionRaw : '';
      const deptRaw = String(pick(row, '部门') ?? '');
      const departmentName = deptRaw && deptRaw !== '-' ? deptRaw : '';

      const idRaw = pick(row, 'ID');
      const id = idRaw && !Number.isNaN(Number(idRaw)) ? Number(idRaw) : null;

      if (id) {
        const target = users.find((u) => u.id === id);
        if (!target) {
          summary.errors.push({ row: rownum, message: `用户 ID ${id} 不存在` });
          summary.skipped += 1;
          return;
        }
        target.name = name;
        target.phone = phone;
        target.status = status;
        if (roles.length) target.roles = roles;
        target.nickname = nickname;
        target.email = email;
        target.birthday = birthday;
        target.sex = sex;
        target.positionName = positionName;
        target.departmentName = departmentName;
        target.updatedAt = now();
        summary.updated += 1;
      } else {
        users.unshift({
          id: nextId++,
          openid: '',
          username: null,
          name,
          phone,
          nickname,
          avatarUrl: null,
          sex,
          birthday,
          email,
          positionName,
          departmentName,
          roles,
          status,
          createdAt: now(),
          updatedAt: now(),
        });
        summary.created += 1;
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      summary.errors.push({ row: rownum, message });
      summary.skipped += 1;
    }
  });

  return summary;
}

function readBody(req: Connect.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export default function devMock(): Plugin {
  return {
    name: 'qlxz-dev-mock',
    apply: 'serve',
    async configureServer(server) {
      if (await isBackendUp()) {
        server.config.logger.info(
          '[dev-mock] 检测到后端已启动，Mock 已关闭，全部请求走真实后端',
        );
        return;
      }
      server.config.logger.warn(
        '[dev-mock] 后端未启动，启用本地 Mock 数据（接口返回的是内存假数据）',
      );

      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        const method = (req.method ?? 'GET').toUpperCase();

        const sendJson = (code: number, data: unknown) => {
          res.statusCode = code;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(data));
        };

        // ---- 登录 ----
        if (method === 'POST' && url === '/auth/password-login') {
          void readBody(req).then((buf) => {
            try {
              const body = JSON.parse(buf.toString('utf-8') || '{}');
              if (body.username === 'admin' && body.password === 'admin123') {
                sendJson(200, {
                  token: 'mock-token-for-dev',
                  status: 'ACTIVE',
                  roles: ['PROJECT_ADMIN'],
                  userId: 1,
                });
              } else {
                sendJson(401, { message: '用户名或密码错误' });
              }
            } catch {
              sendJson(400, { message: '无效请求体' });
            }
          });
          return;
        }

        // ---- 角色 ----
        if (method === 'GET' && url === '/admin/roles') {
          sendJson(200, roles);
          return;
        }
        if (method === 'POST' && url === '/admin/roles') {
          void readBody(req).then((buf) => {
            try {
              const body = JSON.parse(buf.toString('utf-8') || '{}');
              const code = String(body.code ?? '').trim().toUpperCase();
              const name = String(body.name ?? '').trim();
              if (!code || !name) {
                sendJson(400, { message: '角色编码和名称不能为空' });
                return;
              }
              if (roles.some((r) => r.code === code)) {
                sendJson(409, { message: `角色编码 ${code} 已存在` });
                return;
              }
              const role = { id: nextRoleId++, code, name, createdAt: now(), updatedAt: now() };
              roles = [...roles, role];
              sendJson(200, role);
            } catch {
              sendJson(400, { message: '无效请求体' });
            }
          });
          return;
        }
        const roleIdMatch = url.match(/^\/admin\/roles\/(\d+)$/);
        if (roleIdMatch) {
          const id = Number(roleIdMatch[1]);
          const role = roles.find((r) => r.id === id);
          if (!role) {
            sendJson(404, { message: '角色不存在' });
            return;
          }
          if (method === 'PUT') {
            void readBody(req).then((buf) => {
              try {
                const body = JSON.parse(buf.toString('utf-8') || '{}');
                const oldCode = role.code;
                if (body.code !== undefined) {
                  const code = String(body.code).trim().toUpperCase();
                  if (roles.some((r) => r.code === code && r.id !== id)) {
                    sendJson(409, { message: `角色编码 ${code} 已存在` });
                    return;
                  }
                  role.code = code;
                }
                if (body.name !== undefined) role.name = String(body.name).trim();
                role.updatedAt = now();
                if (role.code !== oldCode) {
                  users.forEach((u) => {
                    u.roles = u.roles.map((c) => (c === oldCode ? role.code : c));
                  });
                }
                sendJson(200, role);
              } catch {
                sendJson(400, { message: '无效请求体' });
              }
            });
            return;
          }
          if (method === 'DELETE') {
            roles = roles.filter((r) => r.id !== id);
            users.forEach((u) => {
              u.roles = u.roles.filter((c) => c !== role.code);
            });
            sendJson(200, { success: true });
            return;
          }
        }

        // ---- 用户列表 ----
        if (method === 'GET' && url === '/admin/users') {
          sendJson(200, users);
          return;
        }
        if (method === 'GET' && url === '/admin/users/pending') {
          sendJson(200, users.filter((u) => u.status === 'PENDING'));
          return;
        }

        // ---- 导出 ----
        if (method === 'GET' && url === '/admin/users/export') {
          const buf = buildExportBuffer();
          res.statusCode = 200;
          res.setHeader(
            'Content-Type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          );
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${encodeURIComponent('users.xlsx')}"`,
          );
          res.end(buf);
          return;
        }

        // ---- 导入 ----
        if (method === 'POST' && url === '/admin/users/import') {
          void readBody(req).then((buf) => {
            // 去掉 multipart 边界/文件头（我们只需要文件本体，用 xlsx 也能直接读带 boundary 的数据，
            // 这里做一次剥离，保险起见。
            const boundaryMatch = /^--[^\r\n]+/.exec(buf.toString('binary', 0, 200));
            let fileBuf = buf;
            if (boundaryMatch) {
              fileBuf = stripMultipart(buf);
            }
            try {
              const summary = handleImport(fileBuf);
              sendJson(200, summary);
            } catch {
              sendJson(400, { message: '无法解析 Excel 文件' });
            }
          });
          return;
        }

        // ---- 单位（甲方/乙方） ----
        if (method === 'GET' && url === '/admin/companies') {
          sendJson(200, companies);
          return;
        }

        // ---- 合同 ----
        if (method === 'GET' && url === '/admin/contracts') {
          sendJson(200, contracts);
          return;
        }

        if (method === 'POST' && url === '/admin/contracts') {
          void readBody(req).then((buf) => {
            try {
              const dto = JSON.parse(buf.toString('utf8') || '{}');
              if (!dto.contractNo || !dto.name) {
                sendJson(400, { message: '合同编号与名称为必填' });
                return;
              }
              if (contracts.some((c) => c.contractNo === dto.contractNo)) {
                sendJson(409, { message: `合同编号已存在：${dto.contractNo}` });
                return;
              }
              const created: MockContract = {
                id: nextContractId++,
                contractNo: dto.contractNo,
                name: dto.name,
                type: dto.type === 'PURCHASE' ? 'PURCHASE' : 'CONTRACT',
                partyA: dto.partyA ?? '',
                partyB: dto.partyB ?? '',
                amount: dto.amount ?? null,
                signDate: dto.signDate ?? null,
                startDate: dto.startDate ?? null,
                endDate: dto.endDate ?? null,
                description: dto.description ?? '',
                createdAt: now(),
                updatedAt: now(),
              };
              contracts.unshift(created);
              sendJson(201, created);
            } catch {
              sendJson(400, { message: '请求体解析失败' });
            }
          });
          return;
        }

        if (method === 'PUT' && /^\/admin\/contracts\/\d+$/.test(url)) {
          const id = Number(url.split('/').pop());
          const target = contracts.find((c) => c.id === id);
          if (!target) {
            sendJson(404, { message: '合同不存在' });
            return;
          }
          void readBody(req).then((buf) => {
            try {
              const dto = JSON.parse(buf.toString('utf8') || '{}');
              if (dto.contractNo != null) target.contractNo = dto.contractNo;
              if (dto.name != null) target.name = dto.name;
              if (dto.type != null) target.type = dto.type === 'PURCHASE' ? 'PURCHASE' : 'CONTRACT';
              if (dto.partyA != null) target.partyA = dto.partyA;
              if (dto.partyB != null) target.partyB = dto.partyB;
              if (dto.amount !== undefined) target.amount = dto.amount ?? null;
              if (dto.signDate !== undefined) target.signDate = dto.signDate ?? null;
              if (dto.startDate !== undefined) target.startDate = dto.startDate ?? null;
              if (dto.endDate !== undefined) target.endDate = dto.endDate ?? null;
              if (dto.description != null) target.description = dto.description;
              target.updatedAt = now();
              sendJson(200, target);
            } catch {
              sendJson(400, { message: '请求体解析失败' });
            }
          });
          return;
        }

        if (method === 'DELETE' && /^\/admin\/contracts\/\d+$/.test(url)) {
          const id = Number(url.split('/').pop());
          const idx = contracts.findIndex((c) => c.id === id);
          if (idx < 0) {
            sendJson(404, { message: '合同不存在' });
            return;
          }
          contracts.splice(idx, 1);
          // 解除项目中对该合同的关联。
          for (const p of projects) {
            if (p.contractId === id) {
              p.contractId = null;
              p.contractName = null;
            }
          }
          sendJson(200, { ok: true });
          return;
        }

        // ---- 项目列表 ----
        if (method === 'GET' && url === '/admin/projects') {
          sendJson(200, projects);
          return;
        }

        // ---- 创建项目 ----
        if (method === 'POST' && url === '/admin/projects') {
          void readBody(req).then((buf) => {
            try {
              const dto = JSON.parse(buf.toString('utf8') || '{}');
              if (!dto.name) {
                sendJson(400, { message: '项目名称为必填' });
                return;
              }
              const managerId = dto.managerId != null ? Number(dto.managerId) : null;
              const contractedCompanyId =
                dto.contractedCompanyId != null ? Number(dto.contractedCompanyId) : null;
              const clientCompanyId = dto.clientCompanyId != null ? Number(dto.clientCompanyId) : null;
              const contractId = dto.contractId != null ? Number(dto.contractId) : null;
              const contractAmount =
                dto.contractAmount != null && String(dto.contractAmount).trim() !== ''
                  ? String(dto.contractAmount)
                  : null;

              const managerName = managerId ? users.find((u) => u.id === managerId)?.name ?? null : null;
              const contractedCompanyName = contractedCompanyId
                ? companies.find((c) => c.id === contractedCompanyId)?.name ?? null
                : null;
              const clientCompanyName = clientCompanyId
                ? companies.find((c) => c.id === clientCompanyId)?.name ?? null
                : null;
              const contractName = contractId ? contracts.find((c) => c.id === contractId)?.name ?? null : null;

              const created: MockProject = {
                id: nextProjectId++,
                name: dto.name,
                description: dto.description ?? '',
                startDate: dto.startDate ?? null,
                endDate: dto.endDate ?? null,
                status: dto.status || 'planning',
                managerId,
                managerName,
                contractedCompanyId,
                contractedCompanyName,
                clientCompanyId,
                clientCompanyName,
                contractId,
                contractName,
                contractAmount,
                groupId: null,
                createdAt: now(),
                updatedAt: now(),
              };
              projects.unshift(created);
              sendJson(201, created);
            } catch {
              sendJson(400, { message: '请求体解析失败' });
            }
          });
          return;
        }

        if (method === 'PUT' && /^\/admin\/projects\/\d+$/.test(url)) {
          const id = Number(url.split('/').pop());
          const target = projects.find((p) => p.id === id);
          if (!target) {
            sendJson(404, { message: '项目不存在' });
            return;
          }
          void readBody(req).then((buf) => {
            try {
              const dto = JSON.parse(buf.toString('utf8') || '{}');
              if (dto.name != null) target.name = dto.name;
              if (dto.description !== undefined) target.description = dto.description ?? '';
              if (dto.startDate !== undefined) target.startDate = dto.startDate ?? null;
              if (dto.endDate !== undefined) target.endDate = dto.endDate ?? null;
              if (dto.status != null) target.status = dto.status;
              if (dto.managerId !== undefined) {
                target.managerId = dto.managerId != null ? Number(dto.managerId) : null;
                target.managerName = target.managerId
                  ? users.find((u) => u.id === target.managerId)?.name ?? null
                  : null;
              }
              if (dto.contractedCompanyId !== undefined) {
                target.contractedCompanyId =
                  dto.contractedCompanyId != null ? Number(dto.contractedCompanyId) : null;
                target.contractedCompanyName = target.contractedCompanyId
                  ? companies.find((c) => c.id === target.contractedCompanyId)?.name ?? null
                  : null;
              }
              if (dto.clientCompanyId !== undefined) {
                target.clientCompanyId = dto.clientCompanyId != null ? Number(dto.clientCompanyId) : null;
                target.clientCompanyName = target.clientCompanyId
                  ? companies.find((c) => c.id === target.clientCompanyId)?.name ?? null
                  : null;
              }
              if (dto.contractId !== undefined) {
                target.contractId = dto.contractId != null ? Number(dto.contractId) : null;
                target.contractName = target.contractId
                  ? contracts.find((c) => c.id === target.contractId)?.name ?? null
                  : null;
              }
              if (dto.contractAmount !== undefined) {
                target.contractAmount =
                  dto.contractAmount != null && String(dto.contractAmount).trim() !== ''
                    ? String(dto.contractAmount)
                    : null;
              }
              target.updatedAt = now();
              sendJson(200, target);
            } catch {
              sendJson(400, { message: '请求体解析失败' });
            }
          });
          return;
        }

        if (method === 'DELETE' && /^\/admin\/projects\/\d+$/.test(url)) {
          const id = Number(url.split('/').pop());
          const idx = projects.findIndex((p) => p.id === id);
          if (idx < 0) {
            sendJson(404, { message: '项目不存在' });
            return;
          }
          projects.splice(idx, 1);
          sendJson(200, { ok: true });
          return;
        }

        // ---- 项目导出 ----
        if (method === 'GET' && url === '/admin/projects/export') {
          const buf = buildProjectExportBuffer();
          res.statusCode = 200;
          res.setHeader(
            'Content-Type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          );
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${encodeURIComponent('projects.xlsx')}"`,
          );
          res.end(buf);
          return;
        }

        // ---- 项目导入 ----
        if (method === 'POST' && url === '/admin/projects/import') {
          void readBody(req).then((buf) => {
            const boundaryMatch = /^--[^\r\n]+/.exec(buf.toString('binary', 0, 200));
            let fileBuf = buf;
            if (boundaryMatch) {
              fileBuf = stripMultipart(buf);
            }
            try {
              const summary = handleProjectImport(fileBuf);
              sendJson(200, summary);
            } catch {
              sendJson(400, { message: '无法解析 Excel 文件' });
            }
          });
          return;
        }

        // ---- 其余 /admin 请求透传给真实后端 ----
        next();
      });
    },
  };
}

// ------------------------------------------------------------------ 项目 mock

const PROJECT_HEADERS = [
  'ID',
  '项目名称*',
  '描述',
  '开始日期',
  '结束日期',
  '状态',
  '经办人ID',
  '经办人',
  '乙方公司ID',
  '乙方公司',
  '甲方公司ID',
  '甲方公司',
  '合同ID',
  '合同',
  '项目金额',
  '群ID',
];

const PROJECT_STATUS_LABELS: Record<string, string> = {
  planning: '规划',
  ongoing: '进行中',
  completed: '已完成',
  suspended: '已暂停',
};

function buildProjectExportBuffer(): Buffer {
  const aoa: (string | number)[][] = [PROJECT_HEADERS];
  for (const p of projects) {
    aoa.push([
      p.id,
      p.name,
      p.description,
      formatDate(p.startDate),
      formatDate(p.endDate),
      PROJECT_STATUS_LABELS[p.status] ?? p.status,
      p.managerId ?? '-',
      p.managerName ?? '-',
      p.contractedCompanyId ?? '-',
      p.contractedCompanyName ?? '-',
      p.clientCompanyId ?? '-',
      p.clientCompanyName ?? '-',
      p.contractId ?? '-',
      p.contractName ?? '-',
      p.contractAmount ?? '-',
      p.groupId ?? '-',
    ]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '项目');
  return XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
}

function normalizeProjectStatus(raw: unknown): MockProject['status'] | undefined {
  if (raw == null) return undefined;
  const s = String(raw).trim();
  if (!s || s === '-') return undefined;
  const labels: Record<string, string> = { 规划: 'planning', 进行中: 'ongoing', 已完成: 'completed', 已暂停: 'suspended' };
  if (labels[s]) return labels[s] as MockProject['status'];
  const lower = s.toLowerCase();
  if (['planning', 'ongoing', 'completed', 'suspended'].includes(lower)) return lower as MockProject['status'];
  return undefined;
}

function handleProjectImport(buf: Buffer): {
  created: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; message: string }>;
} {
  const summary = { created: 0, updated: 0, skipped: 0, errors: [] as Array<{ row: number; message: string }> };
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  rows.forEach((row, i) => {
    const rownum = i + 2;
    try {
      const name = pick(row, '项目名称*') ?? pick(row, '项目名称');
      if (!name || typeof name !== 'string') {
        summary.errors.push({ row: rownum, message: '项目名称为必填' });
        summary.skipped += 1;
        return;
      }
      const description = String(pick(row, '描述') ?? '');
      const startDate = parseDateCell(pick(row, '开始日期')) ?? null;
      const endDate = parseDateCell(pick(row, '结束日期')) ?? null;
      const status = normalizeProjectStatus(pick(row, '状态')) ?? 'planning';
      const managerId = parseIdCell(pick(row, '经办人ID'));
      const contractedCompanyId = parseIdCell(pick(row, '乙方公司ID'));
      const clientCompanyId = parseIdCell(pick(row, '甲方公司ID'));
      const contractId = parseIdCell(pick(row, '合同ID'));
      const amountRaw = pick(row, '项目金额');
      const contractAmount =
        typeof amountRaw === 'number' && Number.isFinite(amountRaw)
          ? String(amountRaw)
          : typeof amountRaw === 'string' && amountRaw.trim() && amountRaw.trim() !== '-'
            ? amountRaw.trim()
            : null;

      const idRaw = pick(row, 'ID');
      const id = idRaw && !Number.isNaN(Number(idRaw)) ? Number(idRaw) : null;

      const managerName = managerId != null ? users.find((u) => u.id === managerId)?.name ?? null : null;
      const contractedCompanyName =
        contractedCompanyId != null ? companies.find((c) => c.id === contractedCompanyId)?.name ?? null : null;
      const clientCompanyName =
        clientCompanyId != null ? companies.find((c) => c.id === clientCompanyId)?.name ?? null : null;
      const contractName = contractId != null ? contracts.find((c) => c.id === contractId)?.name ?? null : null;

      if (id) {
        const target = projects.find((p) => p.id === id);
        if (!target) {
          summary.errors.push({ row: rownum, message: `项目 ID ${id} 不存在` });
          summary.skipped += 1;
          return;
        }
        target.name = name;
        target.description = description;
        target.startDate = startDate;
        target.endDate = endDate;
        target.status = status;
        target.managerId = managerId ?? null;
        target.managerName = managerName;
        target.contractedCompanyId = contractedCompanyId ?? null;
        target.contractedCompanyName = contractedCompanyName;
        target.clientCompanyId = clientCompanyId ?? null;
        target.clientCompanyName = clientCompanyName;
        target.contractId = contractId ?? null;
        target.contractName = contractName;
        target.contractAmount = contractAmount;
        target.updatedAt = now();
        summary.updated += 1;
      } else {
        projects.unshift({
          id: nextProjectId++,
          name,
          description,
          startDate,
          endDate,
          status,
          managerId: managerId ?? null,
          managerName,
          contractedCompanyId: contractedCompanyId ?? null,
          contractedCompanyName,
          clientCompanyId: clientCompanyId ?? null,
          clientCompanyName,
          contractId: contractId ?? null,
          contractName,
          contractAmount,
          groupId: null,
          createdAt: now(),
          updatedAt: now(),
        });
        summary.created += 1;
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      summary.errors.push({ row: rownum, message });
      summary.skipped += 1;
    }
  });

  return summary;
}

/** 剥离 multipart/form-data 包装，返回文件本体 Buffer。 */
function stripMultipart(buf: Buffer): Buffer {
  const s = buf.toString('binary');
  const start = s.indexOf('\r\n\r\n');
  if (start < 0) return buf;
  const bodyStart = start + 4;
  // 结尾 boundary：\r\n--xxxx--\r\n
  const endMarker = '\r\n--';
  const end = s.indexOf(endMarker, bodyStart);
  const bodyEnd = end >= 0 ? end : s.length;
  return Buffer.from(s.slice(bodyStart, bodyEnd), 'binary');
}
