import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ScheduleCycle } from '../domain/scheduled-task-template.entity';

/** 创建定时工单模板（项目管理员）。 */
export class CreateTemplateDto {
  @IsInt()
  @Min(1)
  projectId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  groupId?: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  name!: string;

  @IsEnum(ScheduleCycle)
  cycle!: ScheduleCycle;

  /** 开始时间（ISO 8601）；留空表示未开始，下次定时扫描即生成。周期计时起点。 */
  @IsOptional()
  @IsDateString()
  startAt?: string;

  /** 完成时间（ISO 8601）；本轮定时工单的完成时间，未完成留空。 */
  @IsOptional()
  @IsDateString()
  completedAt?: string;

  /** 开工前提醒的提前天数（默认 7 天）；0 表示开工当天才提醒。 */
  @IsOptional()
  @IsInt()
  @Min(0)
  notifyLeadDays?: number;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

/** 项目管理员手动生成免费工单。 */
export class GenerateManualDto {
  /**
   * 所属项目 ID。与 groupId 二选一（都传时以 groupId 为准推导项目）。
   * 小程序群内发起只有 groupId，故此处允许留空。
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  projectId?: number;

  /** 发起时所在群 ID（工单归属群，权限按群隔离）；留空回落到项目主群。 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  groupId?: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  taskName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  taskCategory?: string;

  @IsOptional()
  @IsString()
  taskContent?: string;
}

/** 列出定时模板（不传 projectId 时列出全部项目的模板）。 */
export class ListTemplatesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  projectId?: number;
}

/** 更新定时模板（项目管理员，字段均可选）。 */
export class UpdateTemplateDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  name?: string;

  @IsOptional()
  @IsEnum(ScheduleCycle)
  cycle?: ScheduleCycle;

  /** 开始时间（ISO 8601）；传 null 表示清空（回到"未开始"）。 */
  @IsOptional()
  @IsDateString()
  startAt?: string;

  /** 完成时间（ISO 8601）；传 null 表示清空（回到"未完成"）。 */
  @IsOptional()
  @IsDateString()
  completedAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  groupId?: number;

  /** 开工前提醒的提前天数（默认 7 天）；传 null 回落到默认 7 天。 */
  @IsOptional()
  @IsInt()
  @Min(0)
  notifyLeadDays?: number | null;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

/** 列出定时工单（不传 projectId 时列出全部项目的定时工单）。 */
export class ListScheduledTasksQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  projectId?: number;
}

/** 从指定模板生成定时工单（需指定生成时间）。 */
export class GenerateTemplateDto {
  /** 生成时间（ISO 8601，如 2026-09-05T09:00:00）；不传则取当前时刻。 */
  @IsOptional()
  @IsDateString()
  at?: string;
}

/**
 * 按模板批量生成定时工单：生成「开始时间 → 结束时间」区间内按周期推出的每一期。
 * 每期工单的计划开工时间即该期时间点，并写入开工前提醒。
 */
export class GenerateTemplateRangeDto {
  /** 区间起点（ISO 8601）；缺省取模板开始时间，再没有取当前时刻。 */
  @IsOptional()
  @IsDateString()
  from?: string;

  /** 区间终点（ISO 8601）；缺省取模板完成时间。二者皆无则报错（避免无界生成）。 */
  @IsOptional()
  @IsDateString()
  until?: string;

  /** 开工前提醒提前天数；缺省取模板 notifyLeadDays（再缺省 7 天）。 */
  @IsOptional()
  @IsInt()
  @Min(0)
  notifyLeadDays?: number;
}
