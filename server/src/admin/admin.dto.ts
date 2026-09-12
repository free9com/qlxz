import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { UserStatus } from '../users/user.entity';
import { ProjectStatus } from '../domain/project.entity';
import { TaskStatus, TaskType } from '../domain/task.entity';
import { CompanySide } from '../domain/company.entity';
import { Contract, ContractType } from '../domain/contract.entity';

/** 创建/激活用户（项目管理员手工录入，含 PC 登录账号）。 */
export class CreateUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  openid?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  nickname?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  sex?: 'male' | 'female' | 'other';

  @IsOptional()
  @IsString()
  @MaxLength(10)
  birthday?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  positionName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  departmentName?: string;

  /** PC 登录账号（可选，空则不可登录 PC）。 */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  username?: string;

  /** PC 登录密码（有 username 时必填）。 */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  password?: string;

  /** 角色编码列表（一人可多角色）。 */
  @IsArray()
  @IsString({ each: true })
  roles!: string[];
}

/** 更新用户（姓名/电话/状态/角色）。 */
export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  nickname?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsIn(['male', 'female', 'other'])
  sex?: 'male' | 'female' | 'other';

  @IsOptional()
  @IsString()
  @MaxLength(10)
  birthday?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  positionName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  departmentName?: string;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  roles?: string[];

  /**
   * PC 登录账号。传非空字符串表示设置/修改账号；传空字符串表示清空账号；
   * 不传（undefined/null）表示不改动。
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  username?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  password?: string;
}

/** 新增角色。 */
export class CreateRoleDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_]+$/, { message: '角色编码只能包含字母、数字和下划线' })
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  name!: string;
}

/** 修改角色（编码/名称均可改）。 */
export class UpdateRoleDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_]+$/, { message: '角色编码只能包含字母、数字和下划线' })
  code?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  name?: string;
}

/** 单位（甲方业主 / 乙方外协）。 */
export class UpsertCompanyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contractNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  contactPerson?: string;

  @IsOptional()
  @IsEnum(CompanySide)
  side?: CompanySide;
}

/** 合同（项目可多对一关联）。 */
export class UpsertContractDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  contractNo!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  name!: string;

  @IsOptional()
  @IsEnum(ContractType, { message: '合同类型只能是 CONTRACT（合同）或 PURCHASE（采购）' })
  type?: ContractType;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  partyA?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  partyB?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: '合同金额格式应为数字（最多两位小数）' })
  amount?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '签订日期格式应为 YYYY-MM-DD' })
  signDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '开始日期格式应为 YYYY-MM-DD' })
  startDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '结束日期格式应为 YYYY-MM-DD' })
  endDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}

/** 合同列表项（含附件数量，供列表角标展示）。 */
export type ContractItem = Contract & { attachmentCount: number };

/** 项目状态：规划 / 进行中 / 已完成 / 已暂停。 */
export const PROJECT_STATUSES: ProjectStatus[] = [
  ProjectStatus.PLANNING,
  ProjectStatus.ONGOING,
  ProjectStatus.COMPLETED,
  ProjectStatus.SUSPENDED,
];

/** 项目。 */
export class UpsertProjectDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '开始日期格式应为 YYYY-MM-DD' })
  startDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '结束日期格式应为 YYYY-MM-DD' })
  endDate?: string;

  @IsOptional()
  @IsIn(PROJECT_STATUSES)
  status?: ProjectStatus;

  @IsOptional()
  @IsInt()
  @Min(1)
  managerId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  contractedCompanyId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  clientCompanyId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  contractId?: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: '项目金额格式应为数字（最多两位小数）' })
  contractAmount?: string;
}

/** 群成员添加。 */
export class AddGroupMemberDto {
  @IsInt()
  @Min(1)
  userId!: number;
}

/** 配置项更新。 */
export class UpdateConfigDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  key!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  value!: string;
}

/** 机械使用申请（施工车辆/机械租赁台账）。 */
export class UpsertMachineryRequestDto {
  @IsInt()
  @Min(1)
  projectId!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  itemName!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '计划使用时间格式应为 YYYY-MM-DD' })
  plannedDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  plannedDuration?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  vehicleModel!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  vehicleType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  purpose?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  hours!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: string;
}

/** 台账查询（跨群）。 */
export class ListAdminTasksQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  projectId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  groupId?: number;

  @IsOptional()
  @IsEnum(TaskType)
  type?: TaskType;

  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  /** 是否免费工单（B 线免单据①审批）。查询串是字符串，需先转成布尔。 */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  isFree?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  orderNo?: string;
}

/** 待激活用户查询。 */
export class ListPendingQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  openid?: string;
}
