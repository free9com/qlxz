import { Repository } from 'typeorm';
import { ExcelColumn, workbookFromRows } from '../common/excel.util';
import { ChatGroup } from '../domain/chat-group.entity';
import { Config } from '../domain/config.entity';
import { Contractor } from '../domain/contractor.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Project } from '../domain/project.entity';
import { Role } from '../domain/role.entity';
import { ScheduledTaskTemplate } from '../domain/scheduled-task-template.entity';
import { Task } from '../domain/task.entity';
import { User } from '../users/user.entity';
import { UserRole } from '../domain/user-role.entity';
import { AdminExcelService } from './admin.excel.service';
import { AdminService } from './admin.service';

/** 与 USER_COLUMNS 一致的导出表头（避免改动被测源码只为测试）。 */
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

function buildXlsx(
  rows: Array<Record<string, unknown>>,
  headers: string[] = USER_HEADERS,
): Buffer {
  const columns: ExcelColumn<Record<string, unknown>>[] = headers.map((h) => ({
    header: h,
    key: h,
  }));
  return workbookFromRows(rows, columns);
}

describe('AdminExcelService.importUsers', () => {
  let service: AdminExcelService;
  let adminService: {
    updateUser: jest.Mock;
    createUser: jest.Mock;
  };

  const repo = <T extends object>() => ({}) as unknown as Repository<T>;

  beforeEach(() => {
    adminService = {
      updateUser: jest.fn().mockResolvedValue({}),
      createUser: jest.fn().mockResolvedValue({}),
    };
    service = new AdminExcelService(
      repo<User>(),
      repo<Role>(),
      repo<UserRole>(),
      repo<Contractor>(),
      repo<Project>(),
      repo<ChatGroup>(),
      repo<GroupMember>(),
      repo<Config>(),
      repo<ScheduledTaskTemplate>(),
      repo<Task>(),
      adminService as unknown as AdminService,
    );
  });

  it('原样导出的文件（空字段为 - 占位符）应正常更新且不触发「未知角色」', async () => {
    const buf = buildXlsx([
      {
        ID: '2',
        '姓名*': '系统管理员',
        手机: '',
        登录账号: 'admin',
        昵称: '-',
        邮箱: '-',
        性别: '-',
        生日: '-',
        职位: '-',
        部门: '-',
        角色: '-',
        状态: '已激活',
        创建时间: '2026-08-22 23:20',
        更新时间: '2026-08-22 23:20',
      },
    ]);

    const result = await service.importUsers(buf);

    expect(result.updated).toBe(1);
    expect(result.skipped).toBe(0);
    expect(result.errors).toEqual([]);
    expect(adminService.updateUser).toHaveBeenCalledTimes(1);
    const updates = adminService.updateUser.mock.calls[0][1];
    // '-' 占位符不应被当作角色编码回写。
    expect(updates.roles).toBeUndefined();
    // 空字段统一清空。
    expect(updates.nickname).toBe('');
    expect(updates.email).toBeNull();
    expect(updates.birthday).toBeNull();
    expect(updates.sex).toBeNull();
    expect(updates.positionName).toBe('');
    expect(updates.departmentName).toBe('');
  });

  it('把已有数据的单元格清空后导入，应清空对应字段', async () => {
    const buf = buildXlsx([
      {
        ID: '2',
        '姓名*': '系统管理员',
        手机: '',
        登录账号: 'admin',
        昵称: '-',
        邮箱: '-',
        性别: '-',
        生日: '-',
        职位: '-',
        部门: '-',
        角色: '-',
        状态: '已激活',
        创建时间: '2026-08-22 23:20',
        更新时间: '2026-08-22 23:20',
      },
    ]);
    await service.importUsers(buf);
    expect(adminService.updateUser.mock.calls[0][1].email).toBeNull();

    // 模拟用户先把邮箱填上、再清空，导入后应为 null。
    const withEmail = buildXlsx([
      {
        ID: '2',
        '姓名*': '系统管理员',
        手机: '',
        登录账号: 'admin',
        昵称: '-',
        邮箱: 'a@b.com',
        性别: '-',
        生日: '-',
        职位: '-',
        部门: '-',
        角色: '-',
        状态: '已激活',
        创建时间: '2026-08-22 23:20',
        更新时间: '2026-08-22 23:20',
      },
    ]);
    adminService.updateUser.mockClear();
    await service.importUsers(withEmail);
    expect(adminService.updateUser.mock.calls[0][1].email).toBe('a@b.com');

    const cleared = buildXlsx([
      {
        ID: '2',
        '姓名*': '系统管理员',
        手机: '',
        登录账号: 'admin',
        昵称: '-',
        邮箱: '',
        性别: '-',
        生日: '-',
        职位: '-',
        部门: '-',
        角色: '-',
        状态: '已激活',
        创建时间: '2026-08-22 23:20',
        更新时间: '2026-08-22 23:20',
      },
    ]);
    adminService.updateUser.mockClear();
    await service.importUsers(cleared);
    expect(adminService.updateUser.mock.calls[0][1].email).toBeNull();
  });

  it('列缺失时保持该字段不动（不出现在 updates 中）', async () => {
    const headers = USER_HEADERS.filter((h) => h !== '昵称');
    const buf = buildXlsx(
      [
        {
          ID: '2',
          '姓名*': '系统管理员',
          手机: '',
          登录账号: 'admin',
          邮箱: '-',
          性别: '-',
          生日: '-',
          职位: '-',
          部门: '-',
          角色: '-',
          状态: '已激活',
          创建时间: '2026-08-22 23:20',
          更新时间: '2026-08-22 23:20',
        },
      ],
      headers,
    );

    await service.importUsers(buf);

    expect(adminService.updateUser).toHaveBeenCalledTimes(1);
    const updates = adminService.updateUser.mock.calls[0][1];
    expect(updates.nickname).toBeUndefined();
  });

  it('角色列填写真实编码时更新角色；分号分隔多角色', async () => {
    const buf = buildXlsx([
      {
        ID: '2',
        '姓名*': '系统管理员',
        手机: '',
        登录账号: 'admin',
        昵称: '-',
        邮箱: '-',
        性别: '-',
        生日: '-',
        职位: '-',
        部门: '-',
        角色: 'PROJECT_ADMIN;DEPT_MANAGER',
        状态: '已激活',
        创建时间: '2026-08-22 23:20',
        更新时间: '2026-08-22 23:20',
      },
    ]);

    const result = await service.importUsers(buf);

    expect(result.errors).toEqual([]);
    expect(adminService.updateUser).toHaveBeenCalledTimes(1);
    expect(adminService.updateUser.mock.calls[0][1].roles).toEqual([
      'PROJECT_ADMIN',
      'DEPT_MANAGER',
    ]);
  });
});
