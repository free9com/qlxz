import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User, UserStatus } from '../users/user.entity';
import { Role } from '../domain/role.entity';
import { UserRole } from '../domain/user-role.entity';
import { Position } from '../domain/position.entity';
import { Department } from '../domain/department.entity';
import { Project, ProjectStatus } from '../domain/project.entity';
import { Contractor, ContractorSide } from '../domain/contractor.entity';
import { Contract, ContractType } from '../domain/contract.entity';
import { ContractAttachment } from '../domain/contract-attachment.entity';
import { StorageService } from '../chat/storage.service';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Config } from '../domain/config.entity';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { hashPassword } from '../common/password';
import { ContractItem } from './admin.dto';

/** 用户列表项（含角色编码）。passwordHash 绝不返回。 */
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
  createdAt: Date;
  updatedAt: Date;
}

/** 群成员项。 */
export interface GroupMemberItem {
  id: number;
  userId: number;
  name: string;
  phone: string;
  roles: string[];
  joinedAt: Date;
}

/** 合同附件允许的扩展名（禁止可执行脚本等）。 */
const CONTRACT_ATTACHMENT_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'jpg',
  'jpeg',
  'png',
  'bmp',
  'gif',
  'webp',
  'txt',
  'csv',
  'zip',
  'rar',
  '7z',
]);

/** 上传的合同附件（由 controller 从 multipart 解析后传入）。 */
export interface UploadedContractFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** 项目项（含群 id 与经办人/甲乙公司/合同名称，便于前端展示）。 */
export interface ProjectItem extends Project {
  groupId: number | null;
  managerName: string | null;
  contractedCompanyName: string | null;
  clientCompanyName: string | null;
  contractName: string | null;
}

/**
 * PC 后台管理服务（T09）。
 * 用户/角色/外协单位/项目/群成员/配置/跨群台账管理。
 * 所有方法假定调用方已通过 @Roles('PROJECT_ADMIN') 守卫。
 */
@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
    @InjectRepository(UserRole)
    private readonly userRolesRepository: Repository<UserRole>,
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    @InjectRepository(Contractor)
    private readonly contractorsRepository: Repository<Contractor>,
    @InjectRepository(Contract)
    private readonly contractsRepository: Repository<Contract>,
    @InjectRepository(ChatGroup)
    private readonly groupsRepository: Repository<ChatGroup>,
    @InjectRepository(GroupMember)
    private readonly membersRepository: Repository<GroupMember>,
    @InjectRepository(Config)
    private readonly configsRepository: Repository<Config>,
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    @InjectRepository(Position)
    private readonly positionsRepository: Repository<Position>,
    @InjectRepository(Department)
    private readonly departmentsRepository: Repository<Department>,
    @InjectRepository(ContractAttachment)
    private readonly contractAttachmentsRepository: Repository<ContractAttachment>,
    private readonly storageService: StorageService,
  ) {}

  private readonly logger = new Logger(AdminService.name);

  // ---------------------------------------------------------------- 用户

  /** 用户列表（可按状态过滤）。 */
  async listUsers(status?: UserStatus): Promise<AdminUser[]> {
    const where = status ? { status } : {};
    const users = await this.usersRepository.find({ where, order: { id: 'DESC' } });
    return this.decorateUsers(users);
  }

  /** 待激活用户（首次微信登录后待管理员关联）。 */
  async listPendingUsers(): Promise<AdminUser[]> {
    const users = await this.usersRepository.find({
      where: { status: UserStatus.PENDING },
      order: { id: 'DESC' },
    });
    return this.decorateUsers(users);
  }

  /** 创建/激活用户：设定姓名电话、PC 账号密码、绑定角色。 */
  async createUser(dto: {
    openid?: string;
    name: string;
    phone?: string;
    nickname?: string;
    email?: string | null;
    sex?: 'male' | 'female' | 'other' | null;
    birthday?: string | null;
    positionName?: string;
    departmentName?: string;
    username?: string;
    password?: string;
    roles: string[];
  }): Promise<AdminUser> {
    let user: User | null = null;

    // 若提供 openid，优先复用已存在的微信用户（激活绑定）。
    if (dto.openid) {
      user = await this.usersRepository.findOne({ where: { openid: dto.openid } });
    }

    if (!user) {
      if (dto.username) {
        const existing = await this.usersRepository.findOne({ where: { username: dto.username } });
        if (existing) {
          throw new ConflictException('登录账号已存在');
        }
      }
      user = this.usersRepository.create({
        openid: dto.openid ?? '',
        name: dto.name,
        phone: dto.phone ?? '',
        username: dto.username ?? null,
        passwordHash: null,
        status: UserStatus.ACTIVE,
        nickname: dto.nickname ?? '',
        email: dto.email ?? null,
        sex: dto.sex ?? null,
        birthday: dto.birthday ?? null,
      });
    } else {
      // 激活已存在的微信用户。
      user.name = dto.name || user.name;
      if (dto.phone != null) user.phone = dto.phone;
      if (dto.nickname != null) user.nickname = dto.nickname;
      if (dto.email !== undefined) user.email = dto.email;
      if (dto.sex !== undefined) user.sex = dto.sex;
      if (dto.birthday !== undefined) user.birthday = dto.birthday;
      user.status = UserStatus.ACTIVE;
    }

    if (dto.username) {
      const existing = await this.usersRepository.findOne({ where: { username: dto.username } });
      if (existing && existing.id !== user.id) {
        throw new ConflictException('登录账号已存在');
      }
      user.username = dto.username;
    }

    if (dto.password) {
      if (!user.username) {
        throw new BadRequestException('设置密码前需先设置登录账号');
      }
      user.passwordHash = hashPassword(dto.password);
    }

    const saved = await this.usersRepository.save(user);
    if (dto.positionName) saved.positionId = await this.resolvePositionId(dto.positionName);
    if (dto.departmentName) saved.departmentId = await this.resolveDepartmentId(dto.departmentName);
    await this.usersRepository.save(saved);
    await this.replaceRoles(saved.id, dto.roles);
    return this.getUser(saved.id);
  }

  /** 更新用户（姓名/电话/状态/角色/密码/扩展资料）。 */
  async updateUser(
    id: number,
    dto: {
      name?: string;
      phone?: string;
      nickname?: string;
      email?: string | null;
      sex?: 'male' | 'female' | 'other' | null;
      birthday?: string | null;
      positionName?: string | null;
      departmentName?: string | null;
      status?: UserStatus;
      roles?: string[];
      password?: string;
    },
  ): Promise<AdminUser> {
    const user = await this.mustGetUser(id);

    if (dto.name != null) user.name = dto.name;
    if (dto.phone != null) user.phone = dto.phone;
    if (dto.nickname != null) user.nickname = dto.nickname;
    if (dto.email !== undefined) user.email = dto.email;
    if (dto.sex !== undefined) user.sex = dto.sex;
    if (dto.birthday !== undefined) user.birthday = dto.birthday;
    if (dto.status != null) user.status = dto.status;
    if (dto.password) {
      if (!user.username) {
        throw new BadRequestException('设置密码前需先设置登录账号');
      }
      user.passwordHash = hashPassword(dto.password);
    }

    if (dto.positionName !== undefined) {
      user.positionId = dto.positionName ? await this.resolvePositionId(dto.positionName) : null;
    }
    if (dto.departmentName !== undefined) {
      user.departmentId = dto.departmentName
        ? await this.resolveDepartmentId(dto.departmentName)
        : null;
    }

    await this.usersRepository.save(user);
    if (dto.roles) {
      await this.replaceRoles(id, dto.roles);
    }
    return this.getUser(id);
  }

  /** 按职位名称查找/新建职位，返回 id（找不到同名的才新建）。 */
  private async resolvePositionId(name: string): Promise<number> {
    const trimmed = name.trim();
    if (!trimmed) throw new BadRequestException('职位名称不能为空');
    const existing = await this.positionsRepository.findOne({ where: { name: trimmed } });
    if (existing) return existing.id;
    const created = this.positionsRepository.create({ name: trimmed });
    const saved = await this.positionsRepository.save(created);
    return saved.id;
  }

  /** 按部门名称查找/新建部门，返回 id。 */
  private async resolveDepartmentId(name: string): Promise<number> {
    const trimmed = name.trim();
    if (!trimmed) throw new BadRequestException('部门名称不能为空');
    const existing = await this.departmentsRepository.findOne({ where: { name: trimmed } });
    if (existing) return existing.id;
    const created = this.departmentsRepository.create({ name: trimmed });
    const saved = await this.departmentsRepository.save(created);
    return saved.id;
  }

  // ---------------------------------------------------------------- 角色

  /** 角色列表（只读，系统预置）。 */
  listRoles(): Promise<Role[]> {
    return this.rolesRepository.find({ order: { id: 'ASC' } });
  }

  // ---------------------------------------------------------------- 外协单位

  listContractors(): Promise<Contractor[]> {
    return this.contractorsRepository.find({ order: { id: 'DESC' } });
  }

  async createContractor(dto: {
    name: string;
    contractNo?: string;
    contact?: string;
    side?: ContractorSide;
  }): Promise<Contractor> {
    const contractor = this.contractorsRepository.create({
      name: dto.name,
      contractNo: dto.contractNo ?? '',
      contact: dto.contact ?? '',
      side: dto.side ?? ContractorSide.PARTY_B,
    });
    return this.contractorsRepository.save(contractor);
  }

  async updateContractor(
    id: number,
    dto: { name?: string; contractNo?: string; contact?: string; side?: ContractorSide },
  ): Promise<Contractor> {
    const contractor = await this.mustGetContractor(id);
    if (dto.name != null) contractor.name = dto.name;
    if (dto.contractNo != null) contractor.contractNo = dto.contractNo;
    if (dto.contact != null) contractor.contact = dto.contact;
    if (dto.side != null) contractor.side = dto.side;
    return this.contractorsRepository.save(contractor);
  }

  async deleteContractor(id: number): Promise<void> {
    const contractor = await this.mustGetContractor(id);
    await this.contractorsRepository.remove(contractor);
  }

  // ---------------------------------------------------------------- 合同

  /** 合同列表（含附件数量）。 */
  listContracts(): Promise<ContractItem[]> {
    return this.contractsRepository
      .createQueryBuilder('contract')
      .loadRelationCountAndMap('contract.attachmentCount', 'contract.attachments')
      .orderBy('contract.id', 'DESC')
      .getMany() as Promise<ContractItem[]>;
  }

  async createContract(dto: {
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
    const existing = await this.contractsRepository.findOne({
      where: { contractNo: dto.contractNo },
    });
    if (existing) {
      throw new ConflictException(`合同编号已存在：${dto.contractNo}`);
    }
    const contract = this.contractsRepository.create({
      contractNo: dto.contractNo,
      name: dto.name,
      type: dto.type ?? ContractType.CONTRACT,
      partyA: dto.partyA ?? '',
      partyB: dto.partyB ?? '',
      amount: dto.amount ?? null,
      signDate: dto.signDate ?? null,
      startDate: dto.startDate ?? null,
      endDate: dto.endDate ?? null,
      description: dto.description ?? '',
    });
    return this.contractsRepository.save(contract);
  }

  async updateContract(
    id: number,
    dto: {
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
    const contract = await this.mustGetContract(id);
    if (dto.contractNo != null) contract.contractNo = dto.contractNo;
    if (dto.name != null) contract.name = dto.name;
    if (dto.type != null) contract.type = dto.type;
    if (dto.partyA != null) contract.partyA = dto.partyA;
    if (dto.partyB != null) contract.partyB = dto.partyB;
    if (dto.amount !== undefined) contract.amount = dto.amount ?? null;
    if (dto.signDate !== undefined) contract.signDate = dto.signDate ?? null;
    if (dto.startDate !== undefined) contract.startDate = dto.startDate ?? null;
    if (dto.endDate !== undefined) contract.endDate = dto.endDate ?? null;
    if (dto.description != null) contract.description = dto.description;
    return this.contractsRepository.save(contract);
  }

  async deleteContract(id: number): Promise<void> {
    const contract = await this.mustGetContract(id);
    // 附件由外键 ON DELETE CASCADE 级联删除。
    const attachments = await this.contractAttachmentsRepository.find({
      where: { contractId: id },
      select: { id: true, key: true },
    });
    await this.contractsRepository.remove(contract);
    await this.removeStoredObjects(attachments);
  }

  // ---------------------------------------------------------------- 合同附件

  /** 合同附件列表。 */
  listContractAttachments(contractId: number): Promise<ContractAttachment[]> {
    return this.contractAttachmentsRepository.find({
      where: { contractId },
      order: { id: 'ASC' },
    });
  }

  /** 上传合同附件（校验扩展名，大小限制由 StorageService 统一执行）。 */
  async uploadContractAttachment(
    contractId: number,
    uploaderId: number,
    file: UploadedContractFile,
  ): Promise<ContractAttachment> {
    await this.mustGetContract(contractId);

    const fileName = this.sanitizeFileName(file.originalname);
    const ext = this.extractExt(fileName);
    if (!CONTRACT_ATTACHMENT_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        `不支持的文件类型：${ext || '未知'}，仅支持 ${[...CONTRACT_ATTACHMENT_EXTENSIONS].join('/')}`,
      );
    }

    const stored = await this.storageService.put('FILE', file.buffer, ext);
    const attachment = this.contractAttachmentsRepository.create({
      contractId,
      fileName,
      fileSize: file.size,
      mimeType: file.mimetype ?? '',
      key: stored.key,
      uploaderId,
    });
    return this.contractAttachmentsRepository.save(attachment);
  }

  /** 删除合同附件（先删记录，再删存储对象；存储删除失败不影响记录）。 */
  async deleteContractAttachment(attachmentId: number): Promise<void> {
    const attachment = await this.mustGetContractAttachment(attachmentId);
    await this.contractAttachmentsRepository.remove(attachment);
    await this.removeStoredObjects([attachment]);
  }

  /** 读取附件内容与文件名（供下载）。 */
  async getContractAttachment(
    attachmentId: number,
  ): Promise<{ fileName: string; mimeType: string; buffer: Buffer }> {
    const attachment = await this.mustGetContractAttachment(attachmentId);
    return {
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      buffer: await this.storageService.get(attachment.key),
    };
  }

  // ---------------------------------------------------------------- 项目

  /** 项目列表（含群 id 与经办人/甲乙公司名称）。 */
  async listProjects(): Promise<ProjectItem[]> {
    const projects = await this.projectsRepository.find({ order: { id: 'DESC' } });
    const result: ProjectItem[] = [];
    for (const p of projects) {
      result.push(await this.decorateProject(p));
    }
    return result;
  }

  /** 创建项目并自动建群（每项目一群）。 */
  async createProject(dto: {
    name: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    status?: ProjectStatus;
    managerId?: number;
    contractedCompanyId?: number;
    clientCompanyId?: number;
    contractId?: number;
    contractAmount?: string;
  }): Promise<ProjectItem> {
    await this.assertProjectRefs(dto);
    const project = await this.projectsRepository.save(
      this.projectsRepository.create({
        name: dto.name,
        description: dto.description ?? '',
        startDate: dto.startDate ?? null,
        endDate: dto.endDate ?? null,
        status: dto.status ?? ProjectStatus.PLANNING,
        managerId: dto.managerId ?? null,
        contractedCompanyId: dto.contractedCompanyId ?? null,
        clientCompanyId: dto.clientCompanyId ?? null,
        contractId: dto.contractId ?? null,
        contractAmount: dto.contractAmount ?? null,
      }),
    );
    const group = await this.groupsRepository.save(
      this.groupsRepository.create({
        projectId: project.id,
        name: dto.name,
      }),
    );
    return { ...(await this.decorateProject(project)), groupId: group.id };
  }

  async updateProject(
    id: number,
    dto: {
      name?: string;
      description?: string;
      startDate?: string | null;
      endDate?: string | null;
      status?: ProjectStatus;
      managerId?: number | null;
      contractedCompanyId?: number | null;
      clientCompanyId?: number | null;
      contractId?: number | null;
      contractAmount?: string | null;
      },
      ): Promise<ProjectItem> {
    const project = await this.mustGetProject(id);
    if (dto.name != null) {
      project.name = dto.name;
      // 同步群名。
      const group = await this.groupsRepository.findOne({ where: { projectId: id } });
      if (group) {
        group.name = dto.name;
        await this.groupsRepository.save(group);
      }
    }
    if (dto.description != null) project.description = dto.description;
    if (dto.startDate !== undefined) project.startDate = dto.startDate ?? null;
    if (dto.endDate !== undefined) project.endDate = dto.endDate ?? null;
    if (dto.status != null) project.status = dto.status;
    if (dto.managerId !== undefined) project.managerId = dto.managerId ?? null;
    if (dto.contractedCompanyId !== undefined)
      project.contractedCompanyId = dto.contractedCompanyId ?? null;
    if (dto.clientCompanyId !== undefined) project.clientCompanyId = dto.clientCompanyId ?? null;
    if (dto.contractId !== undefined) project.contractId = dto.contractId ?? null;
    if (dto.contractAmount !== undefined) project.contractAmount = dto.contractAmount ?? null;

    // 校验外键引用存在。
    await this.assertProjectRefs({
      managerId: project.managerId ?? undefined,
      contractedCompanyId: project.contractedCompanyId ?? undefined,
      clientCompanyId: project.clientCompanyId ?? undefined,
      contractId: project.contractId ?? undefined,
    });
    const saved = await this.projectsRepository.save(project);
    return this.decorateProject(saved);
  }

  /** 补充群 id 与经办人/甲乙公司/合同名称，供列表与前端展示。 */
  private async decorateProject(p: Project): Promise<ProjectItem> {
    const group = await this.groupsRepository.findOne({ where: { projectId: p.id } });
    let managerName: string | null = null;
    let contractedCompanyName: string | null = null;
    let clientCompanyName: string | null = null;
    let contractName: string | null = null;
    if (p.managerId != null) {
      const u = await this.usersRepository.findOne({ where: { id: p.managerId } });
      managerName = u?.name ?? null;
    }
    if (p.contractedCompanyId != null) {
      const c = await this.contractorsRepository.findOne({
        where: { id: p.contractedCompanyId },
      });
      contractedCompanyName = c?.name ?? null;
    }
    if (p.clientCompanyId != null) {
      const c = await this.contractorsRepository.findOne({ where: { id: p.clientCompanyId } });
      clientCompanyName = c?.name ?? null;
    }
    if (p.contractId != null) {
      const contract = await this.contractsRepository.findOne({
        where: { id: p.contractId },
      });
      contractName = contract?.name ?? null;
    }
    return {
      ...p,
      groupId: group?.id ?? null,
      managerName,
      contractedCompanyName,
      clientCompanyName,
      contractName,
    };
  }

  /** 校验项目经理/甲乙公司/合同外键引用存在，不存在则抛错。 */
  private async assertProjectRefs(dto: {
    managerId?: number;
    contractedCompanyId?: number;
    clientCompanyId?: number;
    contractId?: number;
  }): Promise<void> {
    if (dto.managerId != null) {
      const u = await this.usersRepository.findOne({ where: { id: dto.managerId } });
      if (!u) throw new BadRequestException(`经办人不存在：ID ${dto.managerId}`);
    }
    if (dto.contractedCompanyId != null) {
      const c = await this.contractorsRepository.findOne({
        where: { id: dto.contractedCompanyId },
      });
      if (!c) throw new BadRequestException(`乙方公司不存在：ID ${dto.contractedCompanyId}`);
    }
    if (dto.clientCompanyId != null) {
      const c = await this.contractorsRepository.findOne({ where: { id: dto.clientCompanyId } });
      if (!c) throw new BadRequestException(`甲方公司不存在：ID ${dto.clientCompanyId}`);
    }
    if (dto.contractId != null) {
      const contract = await this.contractsRepository.findOne({
        where: { id: dto.contractId },
      });
      if (!contract) throw new BadRequestException(`合同不存在：ID ${dto.contractId}`);
    }
  }

  async deleteProject(id: number): Promise<void> {
    const project = await this.mustGetProject(id);
    await this.projectsRepository.remove(project);
  }

  // ---------------------------------------------------------------- 群成员

  /** 群成员列表。 */
  async listGroupMembers(groupId: number): Promise<GroupMemberItem[]> {
    await this.mustGetGroup(groupId);
    const members = await this.membersRepository.find({ where: { groupId }, order: { id: 'ASC' } });
    const items: GroupMemberItem[] = [];
    for (const m of members) {
      const user = await this.usersRepository.findOne({ where: { id: m.userId } });
      if (!user) continue;
      const roles = await this.getRoleCodes(user.id);
      items.push({
        id: m.id,
        userId: user.id,
        name: user.name,
        phone: user.phone,
        roles,
        joinedAt: m.createdAt,
      });
    }
    return items;
  }

  /** 添加群成员。 */
  async addGroupMember(groupId: number, userId: number): Promise<GroupMember> {
    await this.mustGetGroup(groupId);
    await this.mustGetUser(userId);
    const existing = await this.membersRepository.findOne({ where: { groupId, userId } });
    if (existing) {
      throw new ConflictException('该用户已在群内');
    }
    return this.membersRepository.save(
      this.membersRepository.create({ groupId, userId }),
    );
  }

  /** 移除群成员。 */
  async removeGroupMember(groupId: number, userId: number): Promise<void> {
    await this.mustGetGroup(groupId);
    const member = await this.membersRepository.findOne({ where: { groupId, userId } });
    if (!member) {
      throw new NotFoundException('群成员不存在');
    }
    await this.membersRepository.remove(member);
  }

  // ---------------------------------------------------------------- 配置

  /** 列出全部配置。 */
  listConfigs(): Promise<Config[]> {
    return this.configsRepository.find({ order: { id: 'ASC' } });
  }

  /** 更新/新增配置项。 */
  async upsertConfig(dto: { key: string; value: string }): Promise<Config> {
    let config = await this.configsRepository.findOne({ where: { key: dto.key } });
    if (!config) {
      config = this.configsRepository.create({ key: dto.key, value: dto.value });
    } else {
      config.value = dto.value;
    }
    return this.configsRepository.save(config);
  }

  // ---------------------------------------------------------------- 台账

  /** 跨群台账（项目管理员可见全部工单）。 */
  async listTasks(query: {
    projectId?: number;
    groupId?: number;
    type?: TaskType;
    status?: TaskStatus;
    orderNo?: string;
  }): Promise<Task[]> {
    const qb = this.tasksRepository.createQueryBuilder('o');
    if (query.projectId) qb.andWhere('o.project_id = :projectId', { projectId: query.projectId });
    if (query.groupId) qb.andWhere('o.group_id = :groupId', { groupId: query.groupId });
    if (query.type != null) qb.andWhere('o.type = :type', { type: query.type });
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.orderNo) qb.andWhere('o.order_no LIKE :orderNo', { orderNo: `%${query.orderNo}%` });
    qb.orderBy('o.id', 'DESC');
    return qb.getMany();
  }

  // ---------------------------------------------------------------- 内部工具

  private async decorateUsers(users: User[]): Promise<AdminUser[]> {
    const result: AdminUser[] = [];
    for (const u of users) {
      result.push(await this.toAdminUser(u));
    }
    return result;
  }

  private async getUser(id: number): Promise<AdminUser> {
    const user = await this.mustGetUser(id);
    return this.toAdminUser(user);
  }

  /** 将 User 实体映射为 AdminUser（补职位/部门名称，绝不返回 passwordHash）。 */
  private async toAdminUser(u: User): Promise<AdminUser> {
    const [positionName, departmentName] = await Promise.all([
      u.positionId != null
        ? this.positionsRepository
            .findOne({ where: { id: u.positionId } })
            .then((p) => p?.name ?? null)
        : Promise.resolve(null),
      u.departmentId != null
        ? this.departmentsRepository
            .findOne({ where: { id: u.departmentId } })
            .then((d) => d?.name ?? null)
        : Promise.resolve(null),
    ]);
    return {
      id: u.id,
      openid: u.openid,
      username: u.username,
      name: u.name,
      phone: u.phone,
      nickname: u.nickname,
      avatarUrl: u.avatarUrl,
      sex: u.sex,
      birthday: u.birthday,
      email: u.email,
      positionId: u.positionId,
      positionName,
      departmentId: u.departmentId,
      departmentName,
      roles: await this.getRoleCodes(u.id),
      status: u.status,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    };
  }

  private async getRoleCodes(userId: number): Promise<string[]> {
    const rows = await this.userRolesRepository
      .createQueryBuilder('ur')
      .innerJoin('ur.role', 'role')
      .select('role.code', 'code')
      .where('ur.user_id = :userId', { userId })
      .getRawMany<{ code: string }>();
    return rows.map((r) => r.code);
  }

  /** 全量替换用户角色（先删后插）。 */
  private async replaceRoles(userId: number, roleCodes: string[]): Promise<void> {
    const unique = Array.from(new Set(roleCodes));
    const roles = await this.rolesRepository.find({ where: { code: In(unique) } });
    if (roles.length !== unique.length) {
      const found = new Set(roles.map((r) => r.code));
      const missing = unique.filter((c) => !found.has(c));
      throw new BadRequestException(`未知角色: ${missing.join(', ')}`);
    }

    await this.userRolesRepository.delete({ userId });
    const rows = roles.map((role) =>
      this.userRolesRepository.create({ userId, roleId: role.id, projectId: null }),
    );
    await this.userRolesRepository.save(rows);
  }

  private async mustGetUser(id: number): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }

  private async mustGetContractor(id: number): Promise<Contractor> {
    const contractor = await this.contractorsRepository.findOne({ where: { id } });
    if (!contractor) throw new NotFoundException('外协单位不存在');
    return contractor;
  }

  private async mustGetContract(id: number): Promise<Contract> {
    const contract = await this.contractsRepository.findOne({ where: { id } });
    if (!contract) throw new NotFoundException('合同不存在');
    return contract;
  }

  private async mustGetContractAttachment(id: number): Promise<ContractAttachment> {
    const attachment = await this.contractAttachmentsRepository.findOne({ where: { id } });
    if (!attachment) throw new NotFoundException('附件不存在');
    return attachment;
  }

  /** 去掉客户端可能带上的路径，并截断到列长 255。 */
  private sanitizeFileName(originalName: string): string {
    const base = (originalName ?? '').replace(/\\/g, '/').split('/').pop() ?? '';
    const trimmed = base.trim();
    return (trimmed || 'attachment').slice(0, 255);
  }

  /** 取小写扩展名（无扩展名返回空串）。 */
  private extractExt(fileName: string): string {
    const parts = fileName.split('.');
    return parts.length > 1 ? (parts.pop() as string).toLowerCase() : '';
  }

  /** 删除存储对象；单个失败仅记日志，不阻塞主流程（存储与库可能已不一致）。 */
  private async removeStoredObjects(items: { key: string }[]): Promise<void> {
    for (const item of items) {
      try {
        await this.storageService.delete(item.key);
      } catch {
        this.logger.warn(`删除合同附件存储对象失败：${item.key}`);
      }
    }
  }

  private async mustGetProject(id: number): Promise<Project> {
    const project = await this.projectsRepository.findOne({ where: { id } });
    if (!project) throw new NotFoundException('项目不存在');
    return project;
  }

  private async mustGetGroup(id: number): Promise<ChatGroup> {
    const group = await this.groupsRepository.findOne({ where: { id } });
    if (!group) throw new NotFoundException('群不存在');
    return group;
  }
}
