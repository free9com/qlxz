import { Type } from 'class-transformer';
import {
  IsBoolean,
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

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

/** 项目管理员手动生成免费工单。 */
export class GenerateManualDto {
  @IsInt()
  @Min(1)
  projectId!: number;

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

/** 列出定时模板（按项目）。 */
export class ListTemplatesQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  projectId!: number;
}
