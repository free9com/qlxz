import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SKIP_TYPE_VALUES, SkipType } from './flow-skip.entity';
import { NODE_TYPE_VALUES } from './flow-node.entity';

/** 流程节点（随定义整体保存）。 */
export class FlowNodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  nodeCode!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  nodeName?: string | null;

  /** 0 开始 / 1 中间 / 2 结束 / 3 互斥网关 / 4 并行网关。 */
  @IsOptional()
  @IsInt()
  @IsIn(NODE_TYPE_VALUES)
  nodeType?: number;

  /** 办理角色编码（ROLE_CODE 的值）。 */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  permissionFlag?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  seq?: number;

  /** 节点扩展属性（JSON 字符串，留待存 PDF 样表槽位元数据）。 */
  @IsOptional()
  @IsString()
  ext?: string | null;
}

/** 节点跳转（随定义整体保存）。 */
export class FlowSkipDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  nowNodeCode!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  nextNodeCode!: string;

  @IsOptional()
  @IsIn(SKIP_TYPE_VALUES, { message: '流转类型只能是 PASS（通过）或 REJECT（驳回）' })
  skipType?: SkipType;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  skipCondition?: string | null;
}

/** 新建流程定义。 */
export class CreateFlowDefinitionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_]+$/, { message: '流程编码只能包含字母、数字和下划线' })
  flowCode!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  flowName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  version?: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsBoolean()
  activityStatus?: boolean;
}

/** 修改流程定义：nodes / skips 传了就整体替换。 */
export class UpdateFlowDefinitionDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  flowName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  version?: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsBoolean()
  activityStatus?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FlowNodeDto)
  nodes?: FlowNodeDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FlowSkipDto)
  skips?: FlowSkipDto[];
}
