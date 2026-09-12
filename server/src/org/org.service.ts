import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Department } from '../domain/department.entity';
import { Position } from '../domain/position.entity';
import { Company, CompanySide } from '../domain/company.entity';
import { Project } from '../domain/project.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { UserRole } from '../domain/user-role.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { User, UserStatus } from '../users/user.entity';
import { UsersService } from '../users/users.service';

/** 组织成员（部门下的一个人）。 */
export interface OrgMember {
  id: number;
  name: string;
  phone: string;
  positionName: string;
  /** 角色编码列表。 */
  roles: string[];
  /** 是否为当前登录者（前端用于高亮）。 */
  isMe: boolean;
}

/** 部门节点（children 为子部门，members 为直属成员）。 */
export interface OrgNode {
  id: number;
  name: string;
  members: OrgMember[];
  children: OrgNode[];
}

/** 当前登录者所属单位（由我加入的群 → 项目 → 甲/乙方单位推导）。 */
export interface OrgCompany {
  id: number;
  name: string;
  side: CompanySide;
}

/** 组织架构树：单位 + 部门树 + 未分配部门人员。 */
export interface OrgTree {
  company: OrgCompany | null;
  departments: OrgNode[];
  unassigned: OrgMember[];
  memberCount: number;
}

/** 外协侧角色：命中则优先把「乙方（外协）单位」视为我的所属单位。 */
const CONTRACTOR_ROLES: readonly string[] = [
  ROLE_CODE.CONTRACTOR_LEADER,
  ROLE_CODE.CONTRACTOR_WORKER,
];

@Injectable()
export class OrgService {
  constructor(
    @InjectRepository(Department)
    private readonly departmentsRepository: Repository<Department>,
    @InjectRepository(Position)
    private readonly positionsRepository: Repository<Position>,
    @InjectRepository(Company)
    private readonly companiesRepository: Repository<Company>,
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    @InjectRepository(ChatGroup)
    private readonly groupsRepository: Repository<ChatGroup>,
    @InjectRepository(GroupMember)
    private readonly membersRepository: Repository<GroupMember>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRolesRepository: Repository<UserRole>,
    private readonly usersService: UsersService,
  ) {}

  /** 返回所属单位的组织架构（部门树 + 成员）。 */
  async getTree(userId: number): Promise<OrgTree> {
    const [departments, users, positions, roles] = await Promise.all([
      this.departmentsRepository.find({ order: { id: 'ASC' } }),
      // 已停用账号不进组织架构；待激活（已建档未开通）仍展示，方便找人。
      this.usersRepository.find({
        where: { status: In([UserStatus.ACTIVE, UserStatus.PENDING]) },
        order: { id: 'ASC' },
      }),
      this.positionsRepository.find(),
      this.usersService.getRoles(userId),
    ]);

    const positionMap = new Map(positions.map((p) => [p.id, p.name ?? '']));
    const rolesByUser = await this.rolesByUsers(users.map((u) => u.id));

    const toMember = (u: User): OrgMember => ({
      id: u.id,
      name: u.name || u.nickname || `用户${u.id}`,
      phone: u.phone || '',
      positionName: u.positionId ? positionMap.get(u.positionId) ?? '' : '',
      roles: rolesByUser.get(u.id) ?? [],
      isMe: u.id === userId,
    });

    const nodes = new Map<number, OrgNode>();
    for (const d of departments) {
      nodes.set(d.id, { id: d.id, name: d.name ?? `部门${d.id}`, members: [], children: [] });
    }

    const roots: OrgNode[] = [];
    for (const d of departments) {
      const node = nodes.get(d.id)!;
      // 上级不存在或成环时按顶级部门处理，避免树序列化无限展开。
      const parent = d.superdepId != null && !this.isAncestor(departments, d.id, d.superdepId)
        ? nodes.get(d.superdepId)
        : undefined;
      if (parent) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
    }

    const unassigned: OrgMember[] = [];
    for (const u of users) {
      const member = toMember(u);
      const node = u.departmentId != null ? nodes.get(u.departmentId) : undefined;
      if (node) {
        node.members.push(member);
      } else {
        unassigned.push(member);
      }
    }

    return {
      company: await this.resolveCompany(userId, roles),
      departments: roots,
      unassigned,
      memberCount: users.length,
    };
  }

  /**
   * 判断 targetId 是否在 startId 的上级链上（用于打破 departments.superdep_id 成环）。
   */
  private isAncestor(departments: Department[], startId: number, targetId: number): boolean {
    const byId = new Map(departments.map((d) => [d.id, d]));
    let current = byId.get(startId);
    const seen = new Set<number>([startId]);
    while (current && current.superdepId != null) {
      const parentId = current.superdepId;
      if (parentId === targetId || seen.has(parentId)) {
        return true;
      }
      seen.add(parentId);
      current = byId.get(parentId);
    }
    return false;
  }

  /**
   * 推导「我所属的单位」：用户表没有单位外键，
   * 事实链路是 我加入的群 → 项目 → 乙方（外协）/甲方（业主）单位。
   * 外协角色优先取乙方，其余取甲方；都没有则返回 null（前端只展示部门树）。
   */
  private async resolveCompany(userId: number, roles: string[]): Promise<OrgCompany | null> {
    const memberships = await this.membersRepository.find({ where: { userId } });
    const groupIds = [...new Set(memberships.map((m) => m.groupId))];
    if (groupIds.length === 0) {
      return null;
    }
    const groups = await this.groupsRepository.find({ where: { id: In(groupIds) } });
    const projectIds = [...new Set(groups.map((g) => g.projectId))];
    if (projectIds.length === 0) {
      return null;
    }
    const projects = await this.projectsRepository.find({ where: { id: In(projectIds) } });

    const isContractor = roles.some((r) => CONTRACTOR_ROLES.includes(r));
    const pickFrom = (p: Project): number | null =>
      isContractor
        ? p.contractedCompanyId ?? p.clientCompanyId
        : p.clientCompanyId ?? p.contractedCompanyId;

    const companyId = projects.map(pickFrom).find((id) => id != null) ?? null;
    if (companyId == null) {
      return null;
    }
    const company = await this.companiesRepository.findOne({ where: { id: companyId } });
    return company ? { id: company.id, name: company.name, side: company.side } : null;
  }

  /** 批量取用户的角色编码（一次 IN 查询，避免逐人 N+1）。 */
  private async rolesByUsers(ids: number[]): Promise<Map<number, string[]>> {
    const map = new Map<number, string[]>();
    if (ids.length === 0) {
      return map;
    }
    const rows = await this.userRolesRepository
      .createQueryBuilder('ur')
      .innerJoin('ur.role', 'role')
      .select('ur.user_id', 'userId')
      .addSelect('role.code', 'code')
      .where('ur.user_id IN (:...ids)', { ids })
      .getRawMany<{ userId: number; code: string }>();
    for (const row of rows) {
      const list = map.get(Number(row.userId)) ?? [];
      list.push(row.code);
      map.set(Number(row.userId), list);
    }
    return map;
  }
}
