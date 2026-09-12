import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, FindOperator } from 'typeorm';
import { FlowDefinition } from './flow-definition.entity';
import { FlowDefinitionService } from './flow-definition.service';
import { FlowNode, NODE_TYPE } from './flow-node.entity';
import { FlowSkip, SKIP_TYPE } from './flow-skip.entity';

type Order<T> = Partial<Record<keyof T, 'ASC' | 'DESC'>>;
type Where<T> = Partial<Record<keyof T, unknown>>;

/** 极简内存仓库：只实现本服务用到的 create / save / find / findOne / delete。 */
class MemoryRepo<T extends { id: number }> {
  private rows: T[] = [];
  private seq = 0;

  all(): T[] {
    return this.rows;
  }

  reset(): void {
    this.rows = [];
    this.seq = 0;
  }

  create(data: Partial<T>): T {
    return { ...(data as object) } as T;
  }

  async save(input: T | T[]): Promise<T | T[]> {
    const list = Array.isArray(input) ? input : [input];
    for (const row of list) {
      if (!row.id) {
        this.seq += 1;
        row.id = this.seq;
      }
      const existing = this.rows.find((r) => r.id === row.id);
      if (existing) Object.assign(existing, row);
      else this.rows.push(row);
    }
    return input;
  }

  async find(opts: { where?: Where<T>; order?: Order<T> } = {}): Promise<T[]> {
    const rows = this.rows.filter((row) => matches(row, opts.where));
    return sort(rows, opts.order).map((row) => ({ ...row }));
  }

  async findOne(opts: { where?: Where<T>; order?: Order<T> } = {}): Promise<T | null> {
    const [first] = await this.find(opts);
    return first ?? null;
  }

  async delete(target: number | Where<T>): Promise<{ affected: number }> {
    const before = this.rows.length;
    this.rows = this.rows.filter((row) =>
      typeof target === 'number' ? row.id !== target : !matches(row, target),
    );
    return { affected: before - this.rows.length };
  }
}

function sort<T>(rows: T[], order?: Order<T>): T[] {
  if (!order) return rows;
  const entries = Object.entries(order) as Array<[keyof T, 'ASC' | 'DESC']>;
  return [...rows].sort((a, b) => {
    for (const [key, dir] of entries) {
      const av = a[key] as unknown as number | string;
      const bv = b[key] as unknown as number | string;
      if (av === bv) continue;
      const cmp = (av ?? 0) > (bv ?? 0) ? 1 : -1;
      return dir === 'DESC' ? -cmp : cmp;
    }
    return 0;
  });
}

function matches<T>(row: T, where?: Where<T>): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    const actual = (row as Record<string, unknown>)[key];
    if (expected instanceof FindOperator) {
      if (expected.type !== 'in') throw new Error(`内存仓库暂不支持操作符：${expected.type}`);
      return (expected.value as unknown[]).includes(actual);
    }
    return actual === expected;
  });
}

describe('FlowDefinitionService', () => {
  let service: FlowDefinitionService;

  const definitions = new MemoryRepo<FlowDefinition>();
  const nodes = new MemoryRepo<FlowNode>();
  const skips = new MemoryRepo<FlowSkip>();

  // 事务：直接用同一批内存仓库，验证「整体替换」确实发生在事务里。
  const manager = {
    getRepository: (entity: unknown) => {
      if (entity === FlowDefinition) return definitions;
      if (entity === FlowNode) return nodes;
      if (entity === FlowSkip) return skips;
      throw new Error('未知实体');
    },
  };
  const dataSource = {
    transaction: jest.fn(async (run: (m: typeof manager) => Promise<void>) => run(manager)),
  };

  beforeEach(async () => {
    definitions.reset();
    nodes.reset();
    skips.reset();
    const moduleRef = await Test.createTestingModule({
      providers: [
        FlowDefinitionService,
        { provide: getRepositoryToken(FlowDefinition), useValue: definitions },
        { provide: getRepositoryToken(FlowNode), useValue: nodes },
        { provide: getRepositoryToken(FlowSkip), useValue: skips },
        { provide: DataSource, useValue: dataSource },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();
    service = moduleRef.get(FlowDefinitionService);
  });

  it('新建定义后能查回', async () => {
    const created = await service.create({ flowCode: 'TASK_BELOW', flowName: '任务单（<5万）' });
    expect(created.id).toBe(1);
    expect(created.version).toBe('1');
    expect(created.isPublished).toBe(false);
    expect(created.activityStatus).toBe(true);

    const list = await service.list();
    expect(list).toHaveLength(1);
    expect(list[0].flowCode).toBe('TASK_BELOW');
    expect(list[0].nodeCount).toBe(0);

    const detail = await service.findOne(created.id);
    expect(detail.flowName).toBe('任务单（<5万）');
    expect(detail.nodes).toEqual([]);
    expect(detail.skips).toEqual([]);
  });

  it('流程编码 + 版本重复时报错，换版本号则允许', async () => {
    await service.create({ flowCode: 'F1', flowName: '流程一' });
    await expect(service.create({ flowCode: 'F1', flowName: '流程一' })).rejects.toThrow(
      ConflictException,
    );
    await expect(
      service.create({ flowCode: 'F1', flowName: '流程一', version: '2' }),
    ).resolves.toBeTruthy();
  });

  it('整体替换 nodes / skips 后能正确查回', async () => {
    const def = await service.create({ flowCode: 'F1', flowName: '流程一' });
    const updated = await service.update(def.id, {
      nodes: [
        {
          nodeCode: 'start',
          nodeName: '发起',
          nodeType: NODE_TYPE.START,
          permissionFlag: 'REPAIR_LEADER',
          seq: 1,
        },
        {
          nodeCode: 'vp',
          nodeName: '副总审批',
          nodeType: NODE_TYPE.MIDDLE,
          permissionFlag: 'VP_SUPERVISING',
          seq: 2,
        },
        { nodeCode: 'end', nodeName: '结束', nodeType: NODE_TYPE.END, seq: 3 },
      ],
      skips: [
        {
          nowNodeCode: 'start',
          nextNodeCode: 'vp',
          skipType: SKIP_TYPE.PASS,
          skipCondition: 'amount >= feeThreshold',
        },
        { nowNodeCode: 'vp', nextNodeCode: 'end' },
        { nowNodeCode: 'vp', nextNodeCode: 'start', skipType: SKIP_TYPE.REJECT },
      ],
    });

    expect(updated.nodes.map((n) => n.nodeCode)).toEqual(['start', 'vp', 'end']);
    expect(updated.nodes[0].permissionFlag).toBe('REPAIR_LEADER');
    expect(updated.skips.map((s) => [s.nowNodeCode, s.nextNodeCode, s.skipType])).toEqual([
      ['start', 'vp', 'PASS'],
      ['vp', 'end', 'PASS'],
      ['vp', 'start', 'REJECT'],
    ]);
    expect(updated.skips[0].skipCondition).toBe('amount >= feeThreshold');

    // 再查一次，确认确实落库（不是只在返回值里）
    const again = await service.findOne(def.id);
    expect(again.nodes).toHaveLength(3);
    expect(again.skips).toHaveLength(3);
    expect((await service.list())[0].nodeCount).toBe(3);
  });

  it('再次替换时旧节点与旧跳转被清掉（整体替换而非追加）', async () => {
    const def = await service.create({ flowCode: 'F1', flowName: '流程一' });
    await service.update(def.id, {
      nodes: [{ nodeCode: 'a' }, { nodeCode: 'b' }],
      skips: [{ nowNodeCode: 'a', nextNodeCode: 'b' }],
    });
    const second = await service.update(def.id, {
      nodes: [{ nodeCode: 'a' }],
      skips: [],
    });
    expect(second.nodes.map((n) => n.nodeCode)).toEqual(['a']);
    expect(second.skips).toEqual([]);
    expect(nodes.all()).toHaveLength(1);
    expect(skips.all()).toHaveLength(0);
  });

  it('仅替换 nodes 时旧的 skips 一并清空，避免留下悬空边', async () => {
    const def = await service.create({ flowCode: 'F1', flowName: '流程一' });
    await service.update(def.id, {
      nodes: [{ nodeCode: 'a' }, { nodeCode: 'b' }],
      skips: [{ nowNodeCode: 'a', nextNodeCode: 'b' }],
    });
    const after = await service.update(def.id, { nodes: [{ nodeCode: 'a' }] });
    expect(after.nodes).toHaveLength(1);
    expect(after.skips).toEqual([]);
  });

  it('节点编码重复时报错，且不破坏已保存的数据', async () => {
    const def = await service.create({ flowCode: 'F1', flowName: '流程一' });
    await service.update(def.id, {
      nodes: [{ nodeCode: 'a' }, { nodeCode: 'b' }],
      skips: [],
    });
    await expect(
      service.update(def.id, { nodes: [{ nodeCode: 'a' }, { nodeCode: 'a' }], skips: [] }),
    ).rejects.toThrow(ConflictException);

    const detail = await service.findOne(def.id);
    expect(detail.nodes.map((n) => n.nodeCode)).toEqual(['a', 'b']);
  });

  it('跳转引用了不存在的节点时报错，且不落库', async () => {
    const def = await service.create({ flowCode: 'F1', flowName: '流程一' });
    await expect(
      service.update(def.id, {
        nodes: [{ nodeCode: 'a' }],
        skips: [{ nowNodeCode: 'a', nextNodeCode: 'ghost' }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(skips.all()).toHaveLength(0);
    expect(nodes.all()).toHaveLength(0);
  });

  it('删除定义时节点与跳转被级联清理，不留孤儿', async () => {
    const def = await service.create({ flowCode: 'F1', flowName: '流程一' });
    await service.update(def.id, {
      nodes: [{ nodeCode: 'a' }, { nodeCode: 'b' }],
      skips: [{ nowNodeCode: 'a', nextNodeCode: 'b' }],
    });
    expect(nodes.all()).toHaveLength(2);
    expect(skips.all()).toHaveLength(1);

    await service.remove(def.id);
    expect(definitions.all()).toHaveLength(0);
    expect(nodes.all()).toHaveLength(0);
    expect(skips.all()).toHaveLength(0);
    await expect(service.findOne(def.id)).rejects.toThrow(NotFoundException);
  });

  it('删除不存在的定义时报错', async () => {
    await expect(service.remove(999)).rejects.toThrow(NotFoundException);
  });

  it('findPublishedByCode 只命中已发布且激活的定义（同编码多版本取最新）', async () => {
    await service.create({ flowCode: 'F1', flowName: 'v1 未发布' });
    const v2 = await service.create({ flowCode: 'F1', flowName: 'v2 已发布', version: '2' });
    await service.publish(v2.id);

    const hit = await service.findPublishedByCode('F1');
    expect(hit?.id).toBe(v2.id);
    expect(hit?.version).toBe('2');
  });

  it('findPublishedByCode 不命中未发布的定义', async () => {
    await service.create({ flowCode: 'F1', flowName: '未发布' });
    expect(await service.findPublishedByCode('F1')).toBeNull();
  });

  it('findPublishedByCode 不命中已挂起的定义', async () => {
    const def = await service.create({ flowCode: 'F1', flowName: '发布后挂起' });
    await service.publish(def.id);
    expect(await service.findPublishedByCode('F1')).not.toBeNull();

    await service.update(def.id, { activityStatus: false });
    expect(await service.findPublishedByCode('F1')).toBeNull();
  });

  it('发布后定义即可被 findPublishedByCode 命中', async () => {
    const def = await service.create({ flowCode: 'SIGN', flowName: '单据②签署' });
    expect(await service.findPublishedByCode('SIGN')).toBeNull();
    await service.publish(def.id);
    expect((await service.findPublishedByCode('SIGN'))?.id).toBe(def.id);
  });
});
