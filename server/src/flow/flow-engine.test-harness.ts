/**
 * 测试用的内存流程引擎。
 *
 * 供依赖 `FlowEngineService` 的其它模块单测复用（如 `TaskEngineService`）：
 * **用真实引擎 + 内存 Repository + 种子定义打桩**，而不是 no-op mock——否则
 * 「生成 N 个审批节点」「驳回后回草稿」这类断言并没有真正验证到引擎行为。
 */

import { FlowDefinition } from './flow-definition.entity';
import { FlowDefinitionService } from './flow-definition.service';
import { FlowEngineService } from './flow-engine.service';
import { FlowHisTask } from './flow-his-task.entity';
import { FlowInstance } from './flow-instance.entity';
import { FlowTask } from './flow-task.entity';
import { DEFAULT_FLOW_DEFINITIONS } from './flow-definitions.seed';

type Where = Record<string, unknown>;

class MemRepo<T extends { id: number }> {
  rows: T[] = [];
  private seq = 0;

  reset(): void {
    this.rows = [];
    this.seq = 0;
  }

  create(data: Partial<T>): T {
    return { ...(data as object) } as T;
  }

  async save(input: T | T[]): Promise<T | T[]> {
    for (const row of Array.isArray(input) ? input : [input]) {
      if (!row.id) {
        this.seq += 1;
        row.id = this.seq;
      }
      if (!this.rows.includes(row)) this.rows.push(row);
    }
    return input;
  }

  async find(opts: { where?: Where } = {}): Promise<T[]> {
    return this.rows.filter((row) => matches(row, opts.where));
  }

  async findOne(opts: { where?: Where } = {}): Promise<T | null> {
    return (await this.find(opts))[0] ?? null;
  }

  async count(opts: { where?: Where } = {}): Promise<number> {
    return (await this.find(opts)).length;
  }

  async remove(input: T | T[]): Promise<T | T[]> {
    for (const row of Array.isArray(input) ? input : [input]) {
      this.rows = this.rows.filter((r) => r !== row);
    }
    return input;
  }

  async delete(target: number | Where): Promise<{ affected: number }> {
    const before = this.rows.length;
    this.rows = this.rows.filter((row) =>
      typeof target === 'number' ? row.id !== target : !matches(row, target),
    );
    return { affected: before - this.rows.length };
  }
}

function matches(row: unknown, where?: Where): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    const actual = (row as Record<string, unknown>)[key];
    const op = expected as { type?: string; value?: unknown };
    if (expected && typeof expected === 'object' && op.type === 'in') {
      return Array.isArray(op.value) && op.value.includes(actual);
    }
    return actual === expected;
  });
}

export interface FlowEngineHarness {
  engine: FlowEngineService;
  instances: MemRepo<FlowInstance>;
  tasks: MemRepo<FlowTask>;
  history: MemRepo<FlowHisTask>;
  reset(): void;
}

/** 以种子定义（`DEFAULT_FLOW_DEFINITIONS`）打桩定义服务，返回真实引擎。 */
export function createFlowEngineHarness(): FlowEngineHarness {
  const instances = new MemRepo<FlowInstance>();
  const tasks = new MemRepo<FlowTask>();
  const history = new MemRepo<FlowHisTask>();

  const manager = {
    getRepository: (entity: unknown) => {
      if (entity === FlowInstance) return instances;
      if (entity === FlowTask) return tasks;
      if (entity === FlowHisTask) return history;
      throw new Error('未知实体');
    },
  };
  const dataSource = {
    transaction: async (run: (m: typeof manager) => Promise<unknown>) => run(manager),
  };

  const seeds = DEFAULT_FLOW_DEFINITIONS;
  const idOf = (flowCode: string): number => seeds.findIndex((d) => d.flowCode === flowCode) + 1;

  const definitions = {
    findPublishedByCode: async (flowCode: string): Promise<FlowDefinition | null> => {
      const id = idOf(flowCode);
      if (id === 0) return null;
      const seed = seeds[id - 1];
      return {
        id,
        flowCode: seed.flowCode,
        flowName: seed.flowName,
        version: '1',
        isPublished: true,
        activityStatus: true,
      } as FlowDefinition;
    },
    findOne: async (id: number) => {
      const seed = seeds[id - 1];
      if (!seed) throw new Error(`测试桩未找到流程定义 ${id}`);
      return {
        id,
        flowCode: seed.flowCode,
        flowName: seed.flowName,
        version: '1',
        isPublished: true,
        activityStatus: true,
        nodes: seed.nodes.map((n, i) => ({
          id: i + 1,
          definitionId: id,
          nodeCode: n.nodeCode,
          nodeName: n.nodeName,
          nodeType: n.nodeType,
          permissionFlag: n.permissionFlag,
          seq: n.seq,
          nodeRatio: n.nodeRatio,
        })),
        skips: seed.skips.map((s, i) => ({
          id: i + 1,
          definitionId: id,
          nowNodeCode: s.nowNodeCode,
          nextNodeCode: s.nextNodeCode,
          skipType: s.skipType,
          skipCondition: s.skipCondition,
        })),
      };
    },
  };

  const engine = new FlowEngineService(
    instances as never,
    tasks as never,
    history as never,
    definitions as unknown as FlowDefinitionService,
    dataSource as never,
  );

  return {
    engine,
    instances,
    tasks,
    history,
    reset: () => {
      instances.reset();
      tasks.reset();
      history.reset();
    },
  };
}
