import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserStatus } from './user.entity';
import { UserRole } from '../domain/user-role.entity';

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
