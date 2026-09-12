import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { TaskType } from '../domain/task.entity';

/** 单据字段合集：四类单据统一实体，type 区分；字段可空，按类型校验在 service 层。 */
export class CreateTaskDto {
  @IsEnum(TaskType)
  type!: TaskType;

  @IsInt()
  @Min(1)
  groupId!: number;

  /** 上游单据（②的 parent 为①；③的 parent 为②；④的 parent 为③） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parentId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  companyId?: number;

  @IsOptional()
  @IsNumber()
  amountEstimate?: number;

  // ---- 附表2（任务审批单）/ 附表3（任务单）共用 ----
  @IsOptional()
  @IsString()
  @MaxLength(128)
  handlingDept?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  handlerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  taskName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  taskCategory?: string;

  @IsOptional()
  @Type(() => Date)
  plannedStartAt?: Date;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  siteLocation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contractNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  settlementMethod?: string;

  @IsOptional()
  @IsString()
  taskContent?: string;

  // ---- 附表10（完工验收单） ----
  @IsOptional()
  @Type(() => Date)
  acceptanceAt?: Date;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  constructionDuration?: string;

  @IsOptional()
  @IsString()
  acceptanceContent?: string;

  @IsOptional()
  @IsString()
  defectRecord?: string;

  @IsOptional()
  @IsString()
  acceptanceOpinion?: string;

  @IsOptional()
  @IsString()
  acceptanceConclusion?: string;
}

export class SubmitTaskDto {}

export class ApproveTaskDto {
  @IsString()
  @IsNotEmpty()
  role!: string;

  @IsBoolean()
  approve!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;
}

export class SignTaskDto {
  @IsString()
  @IsNotEmpty()
  role!: string;

  /** 签名图对象存储 key（先经 /tasks/signatures/upload 上传） */
  @IsString()
  @IsNotEmpty()
  imageKey!: string;
}

export class UpsertSegmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  content!: string;
}

export class UpdateSegmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  content!: string;
}

export class ListTasksQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  groupId?: number;

  @IsOptional()
  @IsEnum(TaskType)
  type?: TaskType;

  @IsOptional()
  @IsString()
  status?: string;
}

/** 「我的」页工单范围：ACTIVE 进行中 / HISTORY 已完成。 */
export enum MyTaskScope {
  ACTIVE = 'ACTIVE',
  HISTORY = 'HISTORY',
}

export class ListMyTasksQueryDto {
  @IsOptional()
  @IsEnum(MyTaskScope)
  scope?: MyTaskScope;
}

export class UploadAttachmentBodyDto {
  @IsEnum(['IMAGE', 'VIDEO', 'SEAL'])
  kind!: 'IMAGE' | 'VIDEO' | 'SEAL';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  segmentId?: number;
}
