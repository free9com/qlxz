import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserStatus } from './user.entity';
import { UserRole } from '../domain/user-role.entity';

/** 调试用「可模拟登录用户」列表项（不含密码等敏感字段）。 */
export interface DevUserItem {
  id: number;
  name: string;
  phone: string;
  openid: string;
  status: UserStatus;
  roles: string[];
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRolesRepository: Repository<UserRole>,
  ) {}

  findByOpenid(openid: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { openid } });
  }

  findByUsername(username: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { username } });
  }

  findByPhone(phone: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { phone } });
  }

  findById(id: number): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  create(data: Partial<User>): Promise<User> {
    const user = this.usersRepository.create({
      status: UserStatus.PENDING,
      name: '',
      phone: '',
      ...data,
    });
    return this.usersRepository.save(user);
  }

  /**
   * 返回用户的角色编码列表（一人可多角色）。
   * 经 user_roles 关联 roles 表查询 role.code。
   */
  async getRoles(userId: number): Promise<string[]> {
    const rows = await this.userRolesRepository
      .createQueryBuilder('ur')
      .innerJoin('ur.role', 'role')
      .select('role.code', 'code')
      .where('ur.user_id = :userId', { userId })
      .getRawMany<{ code: string }>();

    return rows.map((r) => r.code);
  }

  /**
   * 调试用：搜索可模拟登录的用户。
   * keyword 为空返回前 limit 个；非空时匹配 姓名 / 手机号 / openid / 用户ID。
   * 只返回必要的展示字段，且角色用一条 IN 查询批量取回（避免 N+1）。
   */
  async searchForDev(keyword: string, limit = 50): Promise<DevUserItem[]> {
    const qb = this.usersRepository
      .createQueryBuilder('u')
      .select(['u.id', 'u.name', 'u.phone', 'u.openid', 'u.status'])
      // 已激活的排前面：待激活/停用账号拿不到 token，铺满列表会挡住真能用的身份。
      .addSelect("CASE WHEN u.status = 'ACTIVE' THEN 0 ELSE 1 END", 'status_rank')
      .orderBy('status_rank', 'ASC')
      .addOrderBy('u.id', 'ASC')
      .take(limit);

    const kw = keyword.trim();
    if (kw) {
      qb.where('u.name LIKE :kw OR u.phone LIKE :kw OR u.openid LIKE :kw', {
        kw: `%${kw}%`,
      });
      if (/^\d+$/.test(kw)) {
        qb.orWhere('u.id = :id', { id: Number(kw) });
      }
    }

    const users = await qb.getMany();
    const ids = users.map((u) => u.id);
    const roleRows = ids.length
      ? await this.userRolesRepository
          .createQueryBuilder('ur')
          .innerJoin('ur.role', 'role')
          .select('ur.user_id', 'userId')
          .addSelect('role.code', 'code')
          .where('ur.user_id IN (:...ids)', { ids })
          .getRawMany<{ userId: number; code: string }>()
      : [];
    const rolesByUser = new Map<number, string[]>();
    for (const row of roleRows) {
      const list = rolesByUser.get(Number(row.userId)) ?? [];
      list.push(row.code);
      rolesByUser.set(Number(row.userId), list);
    }

    return users.map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      openid: u.openid,
      status: u.status,
      roles: rolesByUser.get(u.id) ?? [],
    }));
  }

  /** 判断用户是否具备某角色。 */
  async hasRole(userId: number, roleCode: string): Promise<boolean> {
    const count = await this.userRolesRepository
      .createQueryBuilder('ur')
      .innerJoin('ur.role', 'role')
      .where('ur.user_id = :userId', { userId })
      .andWhere('role.code = :roleCode', { roleCode })
      .getCount();
    return count > 0;
  }
}
