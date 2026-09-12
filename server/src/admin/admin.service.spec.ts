import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { AdminService } from './admin.service';
import { User, UserStatus } from '../users/user.entity';
import { Role } from '../domain/role.entity';
import { UserRole } from '../domain/user-role.entity';
import { Project } from '../domain/project.entity';
import { Company } from '../domain/company.entity';
import { Contract } from '../domain/contract.entity';
import { ContractAttachment } from '../domain/contract-attachment.entity';
import { StorageService } from '../chat/storage.service';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Config } from '../domain/config.entity';
import { MachineryRequest } from '../domain/machinery-request.entity';
import { Task } from '../domain/task.entity';
import { Position } from '../domain/position.entity';
import { Department } from '../domain/department.entity';

describe('AdminService', () => {
  let service: AdminService;

  const usersRepo = { findOne: jest.fn(), find: jest.fn(), create: jest.fn(), save: jest.fn() };
  const rolesRepo = { find: jest.fn() };
  const userRolesRepo = {
    createQueryBuilder: jest.fn(),
    delete: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const projectsRepo = { find: jest.fn(), create: jest.fn(), save: jest.fn(), findOne: jest.fn(), remove: jest.fn() };
  const companiesRepo = { find: jest.fn(), create: jest.fn(), save: jest.fn(), findOne: jest.fn(), remove: jest.fn() };
  const groupsRepo = { findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
  const membersRepo = { find: jest.fn(), findOne: jest.fn(), create: jest.fn(), save: jest.fn(), remove: jest.fn() };
  const configsRepo = { find: jest.fn(), findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
  const machineryRequestsRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };
  const tasksRepo = { createQueryBuilder: jest.fn() };
  const positionsRepo = { findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
  const departmentsRepo = { findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
  const contractsRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const contractAttachmentsRepo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };
  const storageService = {
    put: jest.fn(async () => ({ key: 'file/uuid.pdf', size: 10 })),
    get: jest.fn(async () => Buffer.from('pdf')),
    delete: jest.fn(async () => undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: getRepositoryToken(User), useValue: usersRepo },
        { provide: getRepositoryToken(Role), useValue: rolesRepo },
        { provide: getRepositoryToken(UserRole), useValue: userRolesRepo },
        { provide: getRepositoryToken(Project), useValue: projectsRepo },
        { provide: getRepositoryToken(Company), useValue: companiesRepo },
        { provide: getRepositoryToken(Contract), useValue: contractsRepo },
        { provide: getRepositoryToken(ContractAttachment), useValue: contractAttachmentsRepo },
        { provide: StorageService, useValue: storageService },
        { provide: getRepositoryToken(ChatGroup), useValue: groupsRepo },
        { provide: getRepositoryToken(GroupMember), useValue: membersRepo },
        { provide: getRepositoryToken(Config), useValue: configsRepo },
        { provide: getRepositoryToken(MachineryRequest), useValue: machineryRequestsRepo },
        { provide: getRepositoryToken(Task), useValue: tasksRepo },
        { provide: getRepositoryToken(Position), useValue: positionsRepo },
        { provide: getRepositoryToken(Department), useValue: departmentsRepo },
      ],
    }).compile();

    service = moduleRef.get(AdminService);
  });

  function mockRoleQuery(codes: string[]) {
    userRolesRepo.createQueryBuilder.mockReturnValue({
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue(codes.map((code) => ({ code }))),
    });
  }

  describe('createUser', () => {
    it('创建新用户并绑定角色', async () => {
      const savedUser = {
        id: 9,
        openid: '',
        name: '张三',
        phone: '138',
        username: 'zhangsan',
        passwordHash: 'hash',
        status: UserStatus.ACTIVE,
      };
      // findOne 调用顺序：username 查(null) → username 再查(null) → getUser 的 id 查(返回用户)
      usersRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(savedUser);
      usersRepo.create.mockReturnValue({ id: 9, openid: '', name: '张三', phone: '', username: null, passwordHash: null, status: UserStatus.ACTIVE });
      usersRepo.save.mockResolvedValue(savedUser);
      rolesRepo.find.mockResolvedValue([{ id: 1, code: 'REPAIR_LEADER', name: '维修班长' }]);
      userRolesRepo.create.mockImplementation((v) => v);
      userRolesRepo.save.mockResolvedValue([]);
      mockRoleQuery(['REPAIR_LEADER']);

      const result = await service.createUser({
        name: '张三',
        phone: '138',
        username: 'zhangsan',
        password: 'secret',
        roles: ['REPAIR_LEADER'],
      });

      expect(result.name).toBe('张三');
      expect(result.roles).toEqual(['REPAIR_LEADER']);
      expect(usersRepo.save).toHaveBeenCalled();
    });

    it('账号已存在时抛冲突', async () => {
      usersRepo.findOne.mockResolvedValue({ id: 1, username: 'zhangsan' });

      await expect(
        service.createUser({ name: '张三', username: 'zhangsan', password: 'x', roles: [] }),
      ).rejects.toThrow(ConflictException);
    });

    it('未知角色抛错', async () => {
      usersRepo.findOne.mockResolvedValue(null);
      usersRepo.create.mockReturnValue({ id: 9, openid: '', name: '张三', phone: '', username: 'zhangsan', passwordHash: null, status: UserStatus.ACTIVE });
      usersRepo.save.mockResolvedValue({ id: 9, openid: '', name: '张三', username: 'zhangsan', passwordHash: 'hash', status: UserStatus.ACTIVE });
      rolesRepo.find.mockResolvedValue([]);

      await expect(
        service.createUser({ name: '张三', username: 'zhangsan', password: 'x', roles: ['BAD_ROLE'] }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateUser', () => {
    /** 按 where 条件路由 findOne（id 查用户 / username 查重），避免依赖调用顺序。 */
    function routeUser(user: Record<string, unknown>, byUsername: Record<string, unknown> = {}) {
      usersRepo.findOne.mockImplementation(async ({ where }: any) => {
        if (where.id != null) return user;
        if (where.username != null) return byUsername[where.username] ?? null;
        return null;
      });
    }

    it('同时填写登录账号与密码：账号生效且密码写入（回归：此前账号被忽略导致必报错）', async () => {
      const user: any = {
        id: 7,
        openid: 'wx-7',
        name: '杜新良',
        phone: '',
        username: null,
        passwordHash: null,
        status: UserStatus.ACTIVE,
      };
      routeUser(user);
      usersRepo.save.mockImplementation(async (v) => v);
      mockRoleQuery([]);

      const result = await service.updateUser(7, { username: 'duxinlang', password: 'admin123' });

      expect(user.username).toBe('duxinlang');
      expect(user.passwordHash).toContain(':'); // scrypt 哈希格式 salt:hash
      expect(result.username).toBe('duxinlang');
    });

    it('登录账号已被他人占用时抛冲突', async () => {
      const user: any = { id: 7, username: null, passwordHash: null, status: UserStatus.ACTIVE };
      routeUser(user, { duxinlang: { id: 8, username: 'duxinlang' } });

      await expect(
        service.updateUser(7, { username: 'duxinlang', password: 'admin123' }),
      ).rejects.toThrow(ConflictException);
    });

    it('未填账号仍设置密码时报错（原有防护保持）', async () => {
      const user: any = { id: 7, username: null, passwordHash: null, status: UserStatus.ACTIVE };
      routeUser(user);

      await expect(service.updateUser(7, { password: 'admin123' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('清空账号但仍有密码时报错，避免留下无法登录的孤儿密码', async () => {
      const user: any = { id: 7, username: 'duxinlang', passwordHash: 'salt:hash' };
      routeUser(user);

      await expect(service.updateUser(7, { username: '' })).rejects.toThrow(BadRequestException);
    });

    it('无密码时清空账号：账号置空且不改动其他字段', async () => {
      const user: any = { id: 7, username: 'duxinlang', passwordHash: null, status: UserStatus.ACTIVE };
      routeUser(user);
      usersRepo.save.mockImplementation(async (v) => v);
      mockRoleQuery([]);

      const result = await service.updateUser(7, { username: '' });

      expect(user.username).toBeNull();
      expect(result.username).toBeNull();
    });

    it('未传 username 时不改动已有账号', async () => {
      const user: any = { id: 7, username: 'duxinlang', passwordHash: 'salt:hash', status: UserStatus.ACTIVE };
      routeUser(user);
      usersRepo.save.mockImplementation(async (v) => v);
      mockRoleQuery([]);

      await service.updateUser(7, { name: '杜新良' });

      expect(user.username).toBe('duxinlang');
    });
  });

  describe('createProject', () => {
    it('创建项目并自动建群', async () => {
      projectsRepo.save.mockResolvedValue({ id: 1, name: '项目A', description: '' });
      projectsRepo.create.mockReturnValue({ name: '项目A', description: '' });
      groupsRepo.save.mockResolvedValue({ id: 11, projectId: 1, name: '项目A' });
      groupsRepo.create.mockReturnValue({ projectId: 1, name: '项目A' });

      const result = await service.createProject({ name: '项目A' });

      expect(result.groupId).toBe(11);
      expect(groupsRepo.save).toHaveBeenCalled();
    });
  });

  describe('合同附件', () => {
    it('上传附件：写存储后落库', async () => {
      contractsRepo.findOne.mockResolvedValue({ id: 3, name: '合同A' });
      contractAttachmentsRepo.create.mockImplementation((v) => v);
      contractAttachmentsRepo.save.mockImplementation(async (v) => ({ id: 7, ...v }));

      const result = await service.uploadContractAttachment(3, 1, {
        originalname: '合同扫描件.pdf',
        mimetype: 'application/pdf',
        size: 2048,
        buffer: Buffer.from('pdf'),
      });

      expect(storageService.put).toHaveBeenCalledWith('FILE', expect.any(Buffer), 'pdf');
      expect(result.fileName).toBe('合同扫描件.pdf');
      expect(result.contractId).toBe(3);
    });

    it('上传附件：合同不存在抛 404', async () => {
      contractsRepo.findOne.mockResolvedValue(null);

      await expect(
        service.uploadContractAttachment(99, 1, {
          originalname: 'a.pdf',
          mimetype: 'application/pdf',
          size: 1,
          buffer: Buffer.from('x'),
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('上传附件：扩展名不在白名单抛 400', async () => {
      contractsRepo.findOne.mockResolvedValue({ id: 3 });

      await expect(
        service.uploadContractAttachment(3, 1, {
          originalname: 'malware.exe',
          mimetype: 'application/octet-stream',
          size: 1,
          buffer: Buffer.from('x'),
        }),
      ).rejects.toThrow(BadRequestException);
      expect(storageService.put).not.toHaveBeenCalled();
    });

    it('上传附件：去掉客户端路径并截断超长文件名', async () => {
      contractsRepo.findOne.mockResolvedValue({ id: 3 });
      contractAttachmentsRepo.create.mockImplementation((v) => v);
      contractAttachmentsRepo.save.mockImplementation(async (v) => ({ id: 8, ...v }));

      const result = await service.uploadContractAttachment(3, 1, {
        originalname: 'C:\\fake\\合同.pdf',
        mimetype: 'application/pdf',
        size: 1,
        buffer: Buffer.from('x'),
      });

      expect(result.fileName).toBe('合同.pdf');
    });

    it('删除附件：先删记录再删存储对象', async () => {
      const attachment = { id: 7, contractId: 3, fileName: 'a.pdf', key: 'file/uuid.pdf' };
      contractAttachmentsRepo.findOne.mockResolvedValue(attachment);

      await service.deleteContractAttachment(7);

      expect(contractAttachmentsRepo.remove).toHaveBeenCalledWith(attachment);
      expect(storageService.delete).toHaveBeenCalledWith('file/uuid.pdf');
    });

    it('删除附件：附件不存在抛 404', async () => {
      contractAttachmentsRepo.findOne.mockResolvedValue(null);

      await expect(service.deleteContractAttachment(99)).rejects.toThrow(NotFoundException);
    });

    it('删除附件：存储对象删除失败不影响记录删除', async () => {
      contractAttachmentsRepo.findOne.mockResolvedValue({ id: 7, key: 'file/missing.pdf' });
      storageService.delete.mockRejectedValueOnce(new Error('ENOENT'));

      await service.deleteContractAttachment(7);

      expect(contractAttachmentsRepo.remove).toHaveBeenCalled();
    });

    it('下载附件：返回文件名与内容', async () => {
      contractAttachmentsRepo.findOne.mockResolvedValue({
        id: 7,
        fileName: '合同.pdf',
        mimeType: 'application/pdf',
        key: 'file/uuid.pdf',
      });

      const result = await service.getContractAttachment(7);

      expect(result.fileName).toBe('合同.pdf');
      expect(result.buffer.toString()).toBe('pdf');
    });
  });

  describe('upsertConfig', () => {
    it('更新已有配置', async () => {
      configsRepo.findOne.mockResolvedValue({ id: 1, key: 'fee_threshold', value: '50000' });
      configsRepo.save.mockResolvedValue({ id: 1, key: 'fee_threshold', value: '100000' });

      const result = await service.upsertConfig({ key: 'fee_threshold', value: '100000' });

      expect(result.value).toBe('100000');
    });

    it('新增配置', async () => {
      configsRepo.findOne.mockResolvedValue(null);
      configsRepo.create.mockReturnValue({ key: 'fee_threshold', value: '50000' });
      configsRepo.save.mockResolvedValue({ id: 2, key: 'fee_threshold', value: '50000' });

      const result = await service.upsertConfig({ key: 'fee_threshold', value: '50000' });

      expect(result.value).toBe('50000');
    });
  });
});
