import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Department } from '../domain/department.entity';
import { Position } from '../domain/position.entity';
import { Company } from '../domain/company.entity';
import { Project } from '../domain/project.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { UserRole } from '../domain/user-role.entity';
import { User } from '../users/user.entity';
import { UsersModule } from '../users/users.module';
import { OrgService } from './org.service';
import { OrgController } from './org.controller';

/** 组织架构模块：部门树 + 成员 + 所属单位推导。 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Department,
      Position,
      Company,
      Project,
      ChatGroup,
      GroupMember,
      UserRole,
      User,
    ]),
    UsersModule,
  ],
  controllers: [OrgController],
  providers: [OrgService],
  exports: [OrgService],
})
export class OrgModule {}
