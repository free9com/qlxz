import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { User } from './user.entity';
import { UserRole } from '../domain/user-role.entity';

describe('UsersService', () => {
  let service: UsersService;
  let userRolesRepo: {
    createQueryBuilder: jest.Mock;
  };

  beforeEach(async () => {
    userRolesRepo = { createQueryBuilder: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: { findOne: jest.fn(), create: jest.fn(), save: jest.fn() } },
        { provide: getRepositoryToken(UserRole), useValue: userRolesRepo },
      ],
    }).compile();

    service = moduleRef.get(UsersService);
  });

  describe('getRoles', () => {
    it('返回用户所有角色编码', async () => {
      const queryBuilder = {
        innerJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([
          { code: 'REPAIR_LEADER' },
          { code: 'PROJECT_ADMIN' },
        ]),
      };
      userRolesRepo.createQueryBuilder.mockReturnValue(queryBuilder);

      const roles = await service.getRoles(1);

      expect(roles).toEqual(['REPAIR_LEADER', 'PROJECT_ADMIN']);
      expect(queryBuilder.innerJoin).toHaveBeenCalledWith('ur.role', 'role');
      expect(queryBuilder.where).toHaveBeenCalledWith('ur.user_id = :userId', { userId: 1 });
    });

    it('无角色时返回空数组', async () => {
      const queryBuilder = {
        innerJoin: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      };
      userRolesRepo.createQueryBuilder.mockReturnValue(queryBuilder);

      const roles = await service.getRoles(2);

      expect(roles).toEqual([]);
    });
  });
});
