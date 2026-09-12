import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ConditionValue, evaluateCondition } from './condition-expression';
import { FlowDefinitionService } from './flow-definition.service';
import { FlowInstance, FlowStatus } from './flow-instance.entity';
import { FlowTask } from './flow-task.entity';
import { FlowHisTask } from './flow-his-task.entity';
import { NODE_TYPE } from './flow-node.entity';
import { SKIP_TYPE } from './flow-skip.entity';

/** 定义快照（启动时写入实例，推进流程只读它）。 */
export interface FlowSnapshot {
  nodes: Array<{
    nodeCode: string;
    nodeName: string | null;
    nodeType: number;
    permissionFlag: string | null;
    nodeRatio: string | null;
    seq: number;
  }>;
  skips: Array<{
    nowNodeCode: string;
    nextNodeCode: string;
    skipType: string;
    skipCondition: string | null;
  }>;
}

/** 流程变量，供跳转条件求值。 */
export type FlowVariables = Record<string, ConditionValue | undefined>;

/** 参与者：一个用户及其持有的角色（可多角色）。 */
export interface FlowParticipant {
  userId: number;
  roles: string[];
}

export interface StartFlowInput {
  /** 流程编码（取已发布且激活的定义）。 */
  flowCode: string;
  /** 业务单据标识，如 `task:123`。 */
  businessId: string;
  variable?: FlowVariables;
  /** 参与者名单；提供时按 userId 去重生成会签待办，不提供则退化为按角色的单条待办。 */
  participants?: FlowParticipant[];
}

export interface CompleteTaskInput {
  taskId: number;
  operatorId: number;
  approve: boolean;
  message?: string | null;
  /**
   * 操作者角色编码。提供时校验其是否在待办的办理角色内；
   * 不提供则不校验（供引擎自身测试或后续无角色场景使用）。
   */
  role?: string | null;
}

/**
 * 流程引擎门面（T10-04 运行侧 + T10-05 网关与会签）。
 *
 * 对外只有四个能力：启动实例 / 办理待办 / 查待办 / 查历史。
 * 引擎不认识「工单」：与业务的唯一联系是 `businessId` 这个不透明字符串，
 * 办理人由调用方以参与者名单给出，引擎只做角色匹配与按 userId 去重。
 *
 * 推进一律读实例的 `def_json` 快照，因此改定义不会影响已启动的实例。
 */
@Injectable()
export class FlowEngineService {
  constructor(
    @InjectRepository(FlowInstance)
    private readonly instances: Repository<FlowInstance>,
    @InjectRepository(FlowTask)
    private readonly tasks: Repository<FlowTask>,
    @InjectRepository(FlowHisTask)
    private readonly history: Repository<FlowHisTask>,
    private readonly definitions: FlowDefinitionService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /** 启动流程：按编码取已发布定义，落快照，推进到第一个办理节点并生成待办。 */
  async start(input: StartFlowInput): Promise<FlowInstance> {
    const def = await this.definitions.findPublishedByCode(input.flowCode);
    if (!def) {
      throw new NotFoundException(`未找到已发布且激活的流程定义：${input.flowCode}`);
    }
    const detail = await this.definitions.findOne(def.id);
    const snapshot: FlowSnapshot = {
      nodes: detail.nodes.map((n) => ({
        nodeCode: n.nodeCode,
        nodeName: n.nodeName,
        nodeType: n.nodeType,
        permissionFlag: n.permissionFlag,
        nodeRatio: n.nodeRatio,
        seq: n.seq,
      })),
      skips: detail.skips.map((s) => ({
        nowNodeCode: s.nowNodeCode,
        nextNodeCode: s.nextNodeCode,
        skipType: s.skipType,
        skipCondition: s.skipCondition,
      })),
    };

    const startNode = snapshot.nodes.find((n) => n.nodeType === NODE_TYPE.START);
    if (!startNode) {
      throw new BadRequestException(`流程定义缺少开始节点：${input.flowCode}`);
    }

    const instance = await this.instances.save(
      this.instances.create({
        definitionId: def.id,
        businessId: input.businessId,
        nodeCode: startNode.nodeCode,
        nodeName: startNode.nodeName,
        nodeType: startNode.nodeType,
        flowStatus: FlowStatus.RUNNING,
        variable: JSON.stringify(input.variable ?? {}),
        participants: JSON.stringify(input.participants ?? []),
        defJson: JSON.stringify(snapshot),
      }),
    );

    const first = this.pickNext(snapshot, startNode.nodeCode, SKIP_TYPE.PASS, input.variable ?? {});
    const nextCode = first
      ? this.resolveThroughGateways(snapshot, first, input.variable ?? {})
      : null;
    if (!nextCode) {
      instance.flowStatus = FlowStatus.COMPLETED;
      return this.instances.save(instance);
    }
    return this.moveTo(instance, snapshot, nextCode);
  }

  /** 办理待办：校验办理人 → 归档历史 → 删除待办 → 达到会签比例才推进。 */
  async complete(input: CompleteTaskInput): Promise<FlowInstance> {
    const task = await this.tasks.findOne({ where: { id: input.taskId } });
    if (!task) throw new NotFoundException(`待办任务不存在：ID ${input.taskId}`);
    const instance = await this.instances.findOne({ where: { id: task.instanceId } });
    if (!instance) throw new NotFoundException(`流程实例不存在：ID ${task.instanceId}`);
    if (instance.flowStatus !== FlowStatus.RUNNING) {
      throw new BadRequestException('流程不在进行中，无法办理');
    }
    this.assertAssignee(task, input);

    const snapshot = this.parseSnapshot(instance);
    const variable = this.parseVariable(instance);
    const skipType = input.approve ? SKIP_TYPE.PASS : SKIP_TYPE.REJECT;
    // 互斥网关不产生待办：穿过它一直走到真正的办理节点（或结束节点）。
    const nextCode = this.resolveThroughGateways(
      snapshot,
      this.pickNext(snapshot, task.nodeCode, skipType, variable),
      variable,
    );

    // 会签进度：驳回不看比例（一人驳回即退回）；通过时按 node_ratio 判定。
    const node = snapshot.nodes.find((n) => n.nodeCode === task.nodeCode);
    const siblings = await this.tasks.find({
      where: { instanceId: instance.id, nodeCode: task.nodeCode },
    });
    // 驳回不看会签比例：一人驳回即整单退回，故 total 取 1。
    const total = input.approve ? this.countersignTotal(instance, node, siblings.length) : 1;
    const ratio = input.approve ? this.ratioOf(node) : 1;

    await this.dataSource.transaction(async (manager) => {
      const hisRepo = manager.getRepository(FlowHisTask);
      const taskRepo = manager.getRepository(FlowTask);

      let done = total - (siblings.length - 1);
      if (!input.approve) done = 1; // 驳回：一人即生效
      const reached = total > 0 && done / total >= ratio - 1e-9;
      const willAdvance = reached;

      await hisRepo.save(
        hisRepo.create({
          instanceId: instance.id,
          taskId: task.id,
          definitionId: task.definitionId,
          nodeCode: task.nodeCode,
          nodeName: task.nodeName,
          nodeType: task.nodeType,
          targetNodeCode: willAdvance ? nextCode : null,
          targetNodeName:
            willAdvance && nextCode
              ? snapshot.nodes.find((n) => n.nodeCode === nextCode)?.nodeName ?? null
              : null,
          approverId: input.operatorId,
          skipType,
          message: input.message ?? null,
          flowStatus: instance.flowStatus,
        }),
      );
      await taskRepo.remove(task);

      if (!willAdvance) {
        // 会签尚未达到比例：留在当前节点，其余待办继续等。
        await manager.getRepository(FlowInstance).save(instance);
        return;
      }

      // 达到比例：剩余未签待办归档为「无需签署」并删除。
      for (const rest of siblings.filter((t) => t.id !== task.id)) {
        await hisRepo.save(
          hisRepo.create({
            instanceId: instance.id,
            taskId: rest.id,
            definitionId: rest.definitionId,
            nodeCode: rest.nodeCode,
            nodeName: rest.nodeName,
            nodeType: rest.nodeType,
            targetNodeCode: nextCode,
            targetNodeName:
              nextCode
                ? snapshot.nodes.find((n) => n.nodeCode === nextCode)?.nodeName ?? null
                : null,
            approverId: null,
            skipType: input.approve ? 'NONE' : SKIP_TYPE.REJECT,
            message: input.approve ? '会签已达比例，无需签署' : '已被驳回，无需再签',
            flowStatus: instance.flowStatus,
          }),
        );
        await taskRepo.remove(rest);
      }

      if (!nextCode) {
        instance.flowStatus = input.approve ? FlowStatus.COMPLETED : FlowStatus.REJECTED;
      } else if (!input.approve) {
        const target = snapshot.nodes.find((n) => n.nodeCode === nextCode);
        instance.nodeCode = nextCode;
        instance.nodeName = target?.nodeName ?? null;
        instance.nodeType = target?.nodeType ?? NODE_TYPE.MIDDLE;
        instance.flowStatus = FlowStatus.REJECTED;
      } else {
        const target = snapshot.nodes.find((n) => n.nodeCode === nextCode);
        instance.nodeCode = nextCode;
        instance.nodeName = target?.nodeName ?? null;
        instance.nodeType = target?.nodeType ?? NODE_TYPE.MIDDLE;
        if (target?.nodeType === NODE_TYPE.END) {
          instance.flowStatus = FlowStatus.COMPLETED;
        } else {
          instance.flowStatus = FlowStatus.RUNNING;
        }
      }
      await manager.getRepository(FlowInstance).save(instance);

      // 推进后在新节点生成待办（会签时一人一条）。
      if (instance.flowStatus === FlowStatus.RUNNING && nextCode) {
        const nextNode = snapshot.nodes.find((n) => n.nodeCode === nextCode);
        if (nextNode) await this.createTasksFor(instance, nextNode, taskRepo);
      }
    });

    return instance;
  }

  /** 按业务标识查实例（同一业务重提后只认最新一条）。 */
  findByBusinessId(businessId: string): Promise<FlowInstance | null> {
    return this.instances.findOne({ where: { businessId }, order: { id: 'DESC' } });
  }

  /**
   * 作废实例的流程（含待办与历史）。用于撤回、以及重提前清掉上一轮实例，
   * 保证「重提从头生成审批链」。
   */
  async cancelByBusinessId(businessId: string): Promise<void> {
    const instance = await this.findByBusinessId(businessId);
    if (!instance) return;
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(FlowTask).delete({ instanceId: instance.id });
      await manager.getRepository(FlowHisTask).delete({ instanceId: instance.id });
      await manager.getRepository(FlowInstance).delete(instance.id);
    });
  }

  /**
   * 实例的完整视图：实例 + 快照 + 待办 + 历史。供调用方做投影/展示，
   * 引擎本身不解释这些数据的业务含义。
   */
  async describe(
    businessId: string,
  ): Promise<{
    instance: FlowInstance;
    snapshot: FlowSnapshot;
    tasks: FlowTask[];
    history: FlowHisTask[];
  } | null> {
    const instance = await this.findByBusinessId(businessId);
    if (!instance) return null;
    const [tasks, history] = await Promise.all([
      this.listTasks(instance.id),
      this.listHistory(instance.id),
    ]);
    return { instance, snapshot: this.parseSnapshot(instance), tasks, history };
  }

  /** 实例的当前待办。 */
  listTasks(instanceId: number): Promise<FlowTask[]> {
    return this.tasks.find({ where: { instanceId }, order: { id: 'ASC' } });
  }

  /** 实例的办理历史（按办理顺序）。 */
  listHistory(instanceId: number): Promise<FlowHisTask[]> {
    return this.history.find({ where: { instanceId }, order: { id: 'ASC' } });
  }

  // ---------------------------------------------------------------- 内部

  /** 把实例推进到指定节点（start 与 complete 共用）。 */
  private async moveTo(
    instance: FlowInstance,
    snapshot: FlowSnapshot,
    nodeCode: string,
  ): Promise<FlowInstance> {
    const target = snapshot.nodes.find((n) => n.nodeCode === nodeCode);
    instance.nodeCode = nodeCode;
    instance.nodeName = target?.nodeName ?? null;
    instance.nodeType = target?.nodeType ?? NODE_TYPE.MIDDLE;
    if (target?.nodeType === NODE_TYPE.END) {
      instance.flowStatus = FlowStatus.COMPLETED;
      return this.instances.save(instance);
    }
    instance.flowStatus = FlowStatus.RUNNING;
    await this.instances.save(instance);
    if (target) await this.createTasksFor(instance, target, this.tasks);
    return instance;
  }

  /**
   * 为节点生成待办。
   *
   * 有参与者名单且节点配了角色时，按「角色命中」展开为**一人一条**，
   * 同一用户兼任多个命中角色只生成一条（Q10 的引擎侧实现）。
   * 无名单时退化为按角色的一条待办（assigneeId 为空，靠 role 校验）。
   */
  private async createTasksFor(
    instance: FlowInstance,
    node: FlowSnapshot['nodes'][number],
    repo: Pick<Repository<FlowTask>, 'create' | 'save'>,
  ): Promise<void> {
    const participants = this.parseParticipants(instance);
    const roles = parseRoles(node.permissionFlag);
    const base = {
      instanceId: instance.id,
      definitionId: instance.definitionId,
      nodeCode: node.nodeCode,
      nodeName: node.nodeName,
      nodeType: node.nodeType,
      flowStatus: 'RUNNING',
    };

    if (participants.length === 0 || roles.length === 0) {
      await repo.save(repo.create({ ...base, permissionFlag: node.permissionFlag }));
      return;
    }

    const matched = dedupeByUser(matchAssignees(participants, roles));
    if (matched.length === 0) {
      // 无人命中：仍生成一条角色待办，避免流程卡死无人可办。
      await repo.save(repo.create({ ...base, permissionFlag: node.permissionFlag }));
      return;
    }
    for (const p of matched) {
      const ownRoles = p.roles.filter((r) => roles.includes(r));
      await repo.save(
        repo.create({
          ...base,
          assigneeId: p.userId,
          permissionFlag: ownRoles.join(','),
        }),
      );
    }
  }

  /** 会签总数：有名单时按命中人数，否则按当前实际待办数。 */
  private countersignTotal(
    instance: FlowInstance,
    node: FlowSnapshot['nodes'][number] | undefined,
    fallback: number,
  ): number {
    const participants = this.parseParticipants(instance);
    const roles = parseRoles(node?.permissionFlag);
    if (participants.length === 0 || roles.length === 0) return fallback;
    return dedupeByUser(matchAssignees(participants, roles)).length || fallback;
  }

  /** 节点的通过比例：空或 >=1 视为需全部通过。 */
  private ratioOf(node: FlowSnapshot['nodes'][number] | undefined): number {
    if (!node?.nodeRatio) return 1;
    const n = Number(node.nodeRatio);
    if (!Number.isFinite(n) || n <= 0) return 1;
    return n >= 1 ? 1 : n;
  }

  /**
   * 穿过互斥网关，直到落在真正的办理节点（非网关）或结束节点；null 表示无后继。
   * 网关自身不产生待办。
   */
  private resolveThroughGateways(
    snapshot: FlowSnapshot,
    nodeCode: string | null,
    variable: FlowVariables,
  ): string | null {
    let current = nodeCode;
    const visited = new Set<string>();
    while (current) {
      const node = snapshot.nodes.find((n) => n.nodeCode === current);
      if (!node) return current;
      if (node.nodeType !== NODE_TYPE.EXCLUSIVE_GATEWAY) return current;
      if (visited.has(current)) {
        throw new BadRequestException(`互斥网关成环：${current}`);
      }
      visited.add(current);
      current = this.pickNext(snapshot, current, SKIP_TYPE.PASS, variable);
    }
    return current;
  }

  /**
   * 选下一节点。
   *
   * 互斥网关（node_type = 3）必须**恰好一条**分支的条件成立：
   * 0 条 → 报错（不静默走默认分支）；多条 → 报错（无法唯一定位）。
   * 普通节点 0 条 → 返回 null（视为流程结束）。
   */
  private pickNext(
    snapshot: FlowSnapshot,
    nodeCode: string,
    skipType: string,
    variable: FlowVariables,
  ): string | null {
    const edges = snapshot.skips.filter(
      (s) => s.nowNodeCode === nodeCode && s.skipType === skipType,
    );
    const matched = edges.filter(
      (e) => !e.skipCondition || evaluateCondition(e.skipCondition, variable),
    );
    if (matched.length === 1) return matched[0].nextNodeCode;

    const node = snapshot.nodes.find((n) => n.nodeCode === nodeCode);
    const isGateway = node?.nodeType === NODE_TYPE.EXCLUSIVE_GATEWAY;
    if (matched.length === 0) {
      if (isGateway) {
        throw new BadRequestException(
          `互斥网关 ${nodeCode} 没有任何分支的条件成立，无法继续`,
        );
      }
      return null;
    }
    throw new BadRequestException(
      `节点 ${nodeCode} 有 ${matched.length} 条可走的 ${skipType} 分支，无法唯一定位（需要互斥网关的条件互斥）`,
    );
  }

  /** 办理人校验：待办指定了人则必须是本人；否则校验角色。 */
  private assertAssignee(task: FlowTask, input: CompleteTaskInput): void {
    if (task.assigneeId != null && task.assigneeId !== input.operatorId) {
      throw new ForbiddenException(
        `该待办指定由用户 ${task.assigneeId} 办理，而非 ${input.operatorId}`,
      );
    }
    const role = input.role;
    if (!role || !task.permissionFlag) return;
    const allowed = parseRoles(task.permissionFlag);
    if (allowed.length === 0) return;
    if (!allowed.includes(role)) {
      throw new ForbiddenException(`当前待办需角色 ${task.permissionFlag}，而非 ${role}`);
    }
  }

  private parseSnapshot(instance: FlowInstance): FlowSnapshot {
    try {
      return JSON.parse(instance.defJson) as FlowSnapshot;
    } catch {
      throw new BadRequestException(`流程实例定义快照损坏：ID ${instance.id}`);
    }
  }

  private parseVariable(instance: FlowInstance): FlowVariables {
    if (!instance.variable) return {};
    try {
      return JSON.parse(instance.variable) as FlowVariables;
    } catch {
      return {};
    }
  }

  private parseParticipants(instance: FlowInstance): FlowParticipant[] {
    if (!instance.participants) return [];
    try {
      const parsed = JSON.parse(instance.participants) as FlowParticipant[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}

/** 把 permission_flag 解析为角色列表（逗号分隔，允许空）。 */
function parseRoles(permissionFlag: string | null | undefined): string[] {
  return (permissionFlag ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);
}

/** 命中任一角色的参与者。 */
function matchAssignees(participants: FlowParticipant[], roles: string[]): FlowParticipant[] {
  return participants.filter((p) => (p.roles ?? []).some((r) => roles.includes(r)));
}

/** 按 userId 去重：兼任多角色的用户只保留一条（保留合并后的角色）。 */
function dedupeByUser(list: FlowParticipant[]): FlowParticipant[] {
  const map = new Map<number, Set<string>>();
  for (const p of list) {
    const set = map.get(p.userId) ?? new Set<string>();
    for (const r of p.roles ?? []) set.add(r);
    map.set(p.userId, set);
  }
  return [...map.entries()].map(([userId, roles]) => ({ userId, roles: [...roles] }));
}
