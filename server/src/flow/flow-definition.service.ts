import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { FlowDefinition } from './flow-definition.entity';
import { FlowNode, NODE_TYPE, NODE_TYPE_VALUES } from './flow-node.entity';
import { FlowSkip, SKIP_TYPE, SKIP_TYPE_VALUES, SkipType } from './flow-skip.entity';

/** 列表项：定义 + 节点数量。 */
export interface FlowDefinitionItem extends FlowDefinition {
  nodeCount: number;
}

/** 详情：定义 + 节点 + 跳转。 */
export interface FlowDefinitionDetail extends FlowDefinition {
  nodes: FlowNode[];
  skips: FlowSkip[];
}

/** 保存时传入的节点（不含 id / definitionId，随定义整体替换）。 */
export interface FlowNodeInput {
  nodeCode: string;
  nodeName?: string | null;
  nodeType?: number;
  permissionFlag?: string | null;
  seq?: number;
  ext?: string | null;
}

/** 保存时传入的跳转。 */
export interface FlowSkipInput {
  nowNodeCode: string;
  nextNodeCode: string;
  skipType?: SkipType;
  skipCondition?: string | null;
}

export interface CreateFlowDefinitionInput {
  flowCode: string;
  flowName: string;
  version?: string;
  isPublished?: boolean;
  activityStatus?: boolean;
}

export interface UpdateFlowDefinitionInput {
  flowName?: string;
  version?: string;
  isPublished?: boolean;
  activityStatus?: boolean;
  nodes?: FlowNodeInput[];
  skips?: FlowSkipInput[];
}

/**
 * 流程定义的维护服务（T10-03，定义侧）。
 *
 * 只负责定义数据的增删改查与发布态，不推进任何实例（那是 ticket 04 的引擎门面）。
 * 调用方假定已通过 `@Roles(ROLE_CODE.PROJECT_ADMIN)` 守卫。
 */
@Injectable()
export class FlowDefinitionService {
  constructor(
    @InjectRepository(FlowDefinition)
    private readonly definitions: Repository<FlowDefinition>,
    @InjectRepository(FlowNode)
    private readonly nodes: Repository<FlowNode>,
    @InjectRepository(FlowSkip)
    private readonly skips: Repository<FlowSkip>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /** 定义列表（含节点数量），按 id 倒序。 */
  async list(): Promise<FlowDefinitionItem[]> {
    const defs = await this.definitions.find({ order: { id: 'DESC' } });
    if (defs.length === 0) return [];
    const rows = await this.nodes.find({
      where: { definitionId: In(defs.map((d) => d.id)) },
    });
    const counts = new Map<number, number>();
    for (const row of rows) {
      counts.set(row.definitionId, (counts.get(row.definitionId) ?? 0) + 1);
    }
    return defs.map((def) => ({ ...def, nodeCount: counts.get(def.id) ?? 0 }));
  }

  /** 定义详情（含节点与跳转）。 */
  async findOne(id: number): Promise<FlowDefinitionDetail> {
    const def = await this.mustGet(id);
    const [nodes, skips] = await Promise.all([
      this.nodes.find({ where: { definitionId: id }, order: { seq: 'ASC', id: 'ASC' } }),
      this.skips.find({ where: { definitionId: id }, order: { id: 'ASC' } }),
    ]);
    return { ...def, nodes, skips };
  }

  /** 新建定义（默认未发布 / 激活）。 */
  async create(dto: CreateFlowDefinitionInput): Promise<FlowDefinition> {
    const flowCode = dto.flowCode.trim();
    const version = (dto.version ?? '1').trim() || '1';
    const existing = await this.definitions.findOne({ where: { flowCode, version } });
    if (existing) {
      throw new ConflictException(`流程编码 + 版本已存在：${flowCode} v${version}`);
    }
    return this.definitions.save(
      this.definitions.create({
        flowCode,
        flowName: dto.flowName.trim(),
        version,
        isPublished: dto.isPublished ?? false,
        activityStatus: dto.activityStatus ?? true,
      }),
    );
  }

  /**
   * 更新定义元信息，并在**一个事务里整体替换** nodes 与 skips。
   *
   * 语义：传了 `nodes` 就视为整份子节点一起保存——`skips` 未传时按空数组处理，
   * 否则会留下指向已删节点的悬空边。仅传 `skips` 时只替换跳转，节点不动。
   */
  async update(id: number, dto: UpdateFlowDefinitionInput): Promise<FlowDefinitionDetail> {
    const def = await this.mustGet(id);
    if (dto.flowName != null) def.flowName = dto.flowName.trim();
    if (dto.version != null) def.version = dto.version.trim();
    if (dto.isPublished != null) def.isPublished = dto.isPublished;
    if (dto.activityStatus != null) def.activityStatus = dto.activityStatus;

    const nodesInput = dto.nodes != null ? this.assertNodes(dto.nodes) : null;
    const skipsInput = dto.skips != null ? dto.skips : nodesInput ? [] : null;
    if (skipsInput) {
      const codes = new Set(
        nodesInput
          ? nodesInput.map((n) => n.nodeCode.trim())
          : (await this.nodes.find({ where: { definitionId: id } })).map((n) => n.nodeCode),
      );
      this.assertSkips(skipsInput, codes);
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(FlowDefinition).save(def);

      if (nodesInput) {
        const repo = manager.getRepository(FlowNode);
        await repo.delete({ definitionId: id });
        const rows = nodesInput.map((node, index) =>
          repo.create({
            definitionId: id,
            nodeCode: node.nodeCode.trim(),
            nodeName: node.nodeName?.trim() || null,
            nodeType: node.nodeType ?? NODE_TYPE.MIDDLE,
            permissionFlag: node.permissionFlag?.trim() || null,
            seq: node.seq ?? index,
            ext: node.ext ?? null,
          }),
        );
        if (rows.length > 0) await repo.save(rows);
      }

      if (skipsInput) {
        const repo = manager.getRepository(FlowSkip);
        await repo.delete({ definitionId: id });
        const rows = skipsInput.map((skip) =>
          repo.create({
            definitionId: id,
            nowNodeCode: skip.nowNodeCode.trim(),
            nextNodeCode: skip.nextNodeCode.trim(),
            skipType: skip.skipType ?? SKIP_TYPE.PASS,
            skipCondition: skip.skipCondition?.trim() || null,
          }),
        );
        if (rows.length > 0) await repo.save(rows);
      }
    });

    return this.findOne(id);
  }

  /** 发布定义（只置 `is_published`，激活状态另由 activityStatus 控制）。 */
  async publish(id: number): Promise<FlowDefinition> {
    const def = await this.mustGet(id);
    def.isPublished = true;
    return this.definitions.save(def);
  }

  /**
   * 删除定义：节点与跳转一并清理。
   * 外键 `ON DELETE CASCADE` 已能兜底，这里显式删是为了「不留孤儿」不依赖数据库行为。
   */
  async remove(id: number): Promise<void> {
    await this.mustGet(id);
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(FlowSkip).delete({ definitionId: id });
      await manager.getRepository(FlowNode).delete({ definitionId: id });
      await manager.getRepository(FlowDefinition).delete(id);
    });
  }

  /**
   * 按编码取**当前生效**的定义：必须已发布且激活。
   * 同编码多版本时取 id 最大的一条（后建的版本生效）。ticket 04 启动实例时用它。
   */
  async findPublishedByCode(flowCode: string): Promise<FlowDefinition | null> {
    return this.definitions.findOne({
      where: { flowCode, isPublished: true, activityStatus: true },
      order: { id: 'DESC' },
    });
  }

  private async mustGet(id: number): Promise<FlowDefinition> {
    const def = await this.definitions.findOne({ where: { id } });
    if (!def) throw new NotFoundException(`流程定义不存在：ID ${id}`);
    return def;
  }

  /** 节点编码非空、定义内唯一、类型在 0~4。 */
  private assertNodes(nodes: FlowNodeInput[]): FlowNodeInput[] {
    const seen = new Set<string>();
    for (const node of nodes) {
      const nodeCode = (node.nodeCode ?? '').trim();
      if (!nodeCode) throw new BadRequestException('节点编码不能为空');
      if (seen.has(nodeCode)) throw new ConflictException(`节点编码重复：${nodeCode}`);
      if (node.nodeType != null && !NODE_TYPE_VALUES.includes(node.nodeType)) {
        throw new BadRequestException(`节点类型只能是 0~4：${node.nodeType}`);
      }
      seen.add(nodeCode);
    }
    return nodes;
  }

  /** 跳转的两端节点必须存在（否则运行时必然走不通，直接配置期报错）。 */
  private assertSkips(skips: FlowSkipInput[], nodeCodes: Set<string>): void {
    for (const skip of skips) {
      const now = (skip.nowNodeCode ?? '').trim();
      const next = (skip.nextNodeCode ?? '').trim();
      if (!now || !next) throw new BadRequestException('跳转的起点节点与终点节点不能为空');
      if (!nodeCodes.has(now)) throw new BadRequestException(`跳转起点节点不存在：${now}`);
      if (!nodeCodes.has(next)) throw new BadRequestException(`跳转终点节点不存在：${next}`);
      if (skip.skipType && !SKIP_TYPE_VALUES.includes(skip.skipType)) {
        throw new BadRequestException(`流转类型只能是 PASS 或 REJECT：${skip.skipType}`);
      }
    }
  }
}
