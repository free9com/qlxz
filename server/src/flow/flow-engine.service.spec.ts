import { Test } from '@nestjs/testing';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { FlowDefinition } from './flow-definition.entity';
import { FlowDefinitionService } from './flow-definition.service';
import { FlowEngineService } from './flow-engine.service';
import { FlowHisTask } from './flow-his-task.entity';
import { FlowInstance, FlowStatus } from './flow-instance.entity';
import { FlowTask } from './flow-task.entity';
import { NODE_TYPE } from './flow-node.entity';
import { SKIP_TYPE } from './flow-skip.entity';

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

  async find(opts: { where?: Partial<T> } = {}): Promise<T[]> {
    return this.rows.filter((row) =>
      Object.entries(opts.where ?? {}).every(
        ([k, v]) => (row as Record<string, unknown>)[k] === v,
      ),
    );
  }

  async findOne(opts: { where?: Partial<T> } = {}): Promise<T | null> {
    return (await this.find(opts))[0] ?? null;
  }

  async remove(input: T | T[]): Promise<T | T[]> {
    for (const row of Array.isArray(input) ? input : [input]) {
      this.rows = this.rows.filter((r) => r !== row);
    }
    return input;
  }
}

interface Fixture {
  definition: FlowDefinition;
  nodes: Array<{
    id: number;
    nodeCode: string;
    nodeName: string | null;
    nodeType: number;
    permissionFlag: string | null;
    nodeRatio: string | null;
    seq: number;
  }>;
  skips: Array<{
    id: number;
    nowNodeCode: string;
    nextNodeCode: string;
    skipType: string;
    skipCondition: string | null;
  }>;
}

/** 一条串行审批链：start → manager → vp → end，manager 可驳回回 start。 */
function makeFixture(): Fixture {
  return {
    definition: { id: 1, flowCode: 'CHAIN', flowName: '串行链' } as FlowDefinition,
    nodes: [
      { id: 1, nodeCode: 'start', nodeName: '发起', nodeType: NODE_TYPE.START, permissionFlag: null, nodeRatio: null, seq: 0 },
      { id: 2, nodeCode: 'manager', nodeName: '经理审批', nodeType: NODE_TYPE.MIDDLE, permissionFlag: 'DEPT_MANAGER', nodeRatio: null, seq: 1 },
      { id: 3, nodeCode: 'vp', nodeName: '副总审批', nodeType: NODE_TYPE.MIDDLE, permissionFlag: 'VP_SUPERVISING', nodeRatio: null, seq: 2 },
      { id: 4, nodeCode: 'end', nodeName: '结束', nodeType: NODE_TYPE.END, permissionFlag: null, nodeRatio: null, seq: 3 },
    ],
    skips: [
      { id: 1, nowNodeCode: 'start', nextNodeCode: 'manager', skipType: SKIP_TYPE.PASS, skipCondition: null },
      { id: 2, nowNodeCode: 'manager', nextNodeCode: 'vp', skipType: SKIP_TYPE.PASS, skipCondition: null },
      { id: 3, nowNodeCode: 'manager', nextNodeCode: 'start', skipType: SKIP_TYPE.REJECT, skipCondition: null },
      { id: 4, nowNodeCode: 'vp', nextNodeCode: 'end', skipType: SKIP_TYPE.PASS, skipCondition: null },
    ],
  };
}

describe('FlowEngineService', () => {
  let service: FlowEngineService;
  let fixture: ReturnType<typeof makeFixture>;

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
    transaction: jest.fn(async (run: (m: typeof manager) => Promise<void>) => run(manager)),
  };

  beforeEach(async () => {
    instances.reset();
    tasks.reset();
    history.reset();
    fixture = makeFixture();

    const definitions = {
      findPublishedByCode: jest.fn(async (code: string) =>
        code === 'CHAIN' ? (fixture.definition as never) : null,
      ),
      findOne: jest.fn(async () => ({
        ...(fixture.definition as object),
        nodes: fixture.nodes,
        skips: fixture.skips,
      })),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FlowEngineService,
        { provide: getRepositoryToken(FlowInstance), useValue: instances },
        { provide: getRepositoryToken(FlowTask), useValue: tasks },
        { provide: getRepositoryToken(FlowHisTask), useValue: history },
        { provide: FlowDefinitionService, useValue: definitions },
        { provide: DataSource, useValue: dataSource },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();
    service = moduleRef.get(FlowEngineService);
  });

  it('启动实例后在当前节点生成待办', async () => {
    const instance = await service.start({ flowCode: 'CHAIN', businessId: 'task:123' });
    expect(instance.nodeCode).toBe('manager');
    expect(instance.flowStatus).toBe(FlowStatus.RUNNING);

    const pending = await service.listTasks(instance.id);
    expect(pending).toHaveLength(1);
    expect(pending[0].nodeCode).toBe('manager');
    expect(pending[0].permissionFlag).toBe('DEPT_MANAGER');
  });

  it('未发布或不存在的定义无法启动', async () => {
    await expect(service.start({ flowCode: 'NOPE', businessId: 'task:1' })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('依次办理后实例结束，历史完整', async () => {
    const instance = await service.start({ flowCode: 'CHAIN', businessId: 'task:123' });
    const first = (await service.listTasks(instance.id))[0];
    await service.complete({ taskId: first.id, operatorId: 10, approve: true, role: 'DEPT_MANAGER' });

    const second = (await service.listTasks(instance.id))[0];
    expect(second.nodeCode).toBe('vp');
    await service.complete({
      taskId: second.id,
      operatorId: 20,
      approve: true,
      role: 'VP_SUPERVISING',
      message: '同意',
    });

    const done = await service.listTasks(instance.id);
    expect(done).toHaveLength(0);
    expect((await instances.findOne({ where: { id: instance.id } }))!.flowStatus).toBe(
      FlowStatus.COMPLETED,
    );

    const his = await service.listHistory(instance.id);
    expect(his.map((h) => [h.nodeCode, h.targetNodeCode, h.skipType])).toEqual([
      ['manager', 'vp', 'PASS'],
      ['vp', 'end', 'PASS'],
    ]);
    expect(his[1].approverId).toBe(20);
    expect(his[1].message).toBe('同意');
  });

  it('办理后待办归档为历史，待办表不再保留该条', async () => {
    const instance = await service.start({ flowCode: 'CHAIN', businessId: 'task:123' });
    const task = (await service.listTasks(instance.id))[0];
    const taskId = task.id;

    await service.complete({ taskId, operatorId: 10, approve: true, role: 'DEPT_MANAGER' });

    expect(tasks.rows.find((t) => t.id === taskId)).toBeUndefined();
    expect(history.rows).toHaveLength(1);
    expect(history.rows[0].taskId).toBe(taskId);
  });

  it('非办理角色被拒绝，且不产生历史', async () => {
    const instance = await service.start({ flowCode: 'CHAIN', businessId: 'task:123' });
    const task = (await service.listTasks(instance.id))[0];

    await expect(
      service.complete({ taskId: task.id, operatorId: 99, approve: true, role: 'GENERAL_MANAGER' }),
    ).rejects.toThrow(ForbiddenException);
    expect(history.rows).toHaveLength(0);
    expect(tasks.rows).toHaveLength(1);
  });

  it('驳回后实例退回起点并标记已退回，不生成新待办', async () => {
    const instance = await service.start({ flowCode: 'CHAIN', businessId: 'task:123' });
    const task = (await service.listTasks(instance.id))[0];

    await service.complete({
      taskId: task.id,
      operatorId: 10,
      approve: false,
      role: 'DEPT_MANAGER',
      message: '材料不全',
    });

    expect((await service.listTasks(instance.id))).toHaveLength(0);
    const after = (await instances.findOne({ where: { id: instance.id } }))!;
    expect(after.nodeCode).toBe('start');
    expect(after.flowStatus).toBe(FlowStatus.REJECTED);
    expect(history.rows[0].skipType).toBe('REJECT');
    expect(history.rows[0].message).toBe('材料不全');
  });

  it('已结束的实例不能再办理', async () => {
    const instance = await service.start({ flowCode: 'CHAIN', businessId: 'task:123' });
    await service.complete({
      taskId: (await service.listTasks(instance.id))[0].id,
      operatorId: 10,
      approve: true,
      role: 'DEPT_MANAGER',
    });
    await service.complete({
      taskId: (await service.listTasks(instance.id))[0].id,
      operatorId: 20,
      approve: true,
      role: 'VP_SUPERVISING',
    });
    await instances.findOne({ where: { id: instance.id } });

    // 再造一个待办模拟异常状态：直接对已结束实例操作应被拒。
    const stale = (await tasks.save(
      tasks.create({ instanceId: instance.id, nodeCode: 'vp', flowStatus: 'RUNNING' } as FlowTask),
    )) as FlowTask;
    await expect(
      service.complete({ taskId: stale.id, operatorId: 30, approve: true }),
    ).rejects.toThrow(BadRequestException);
  });

  it('定义变更后已启动的实例仍按启动时的快照推进', async () => {
    const instance = await service.start({ flowCode: 'CHAIN', businessId: 'task:123' });

    // 启动后把「实时定义」改掉：manager 不再通向 vp，改为直接结束。
    fixture.skips = fixture.skips.map((s) =>
      s.nowNodeCode === 'manager' && s.skipType === SKIP_TYPE.PASS
        ? { ...s, nextNodeCode: 'end' }
        : s,
    );

    const task = (await service.listTasks(instance.id))[0];
    await service.complete({ taskId: task.id, operatorId: 10, approve: true, role: 'DEPT_MANAGER' });

    // 仍按快照走到 vp，而不是被改成 end。
    const next = await service.listTasks(instance.id);
    expect(next).toHaveLength(1);
    expect(next[0].nodeCode).toBe('vp');
  });

  it('跳转条件不成立时走不通该分支', async () => {
    fixture.skips = fixture.skips.map((s) =>
      s.nowNodeCode === 'manager' && s.skipType === SKIP_TYPE.PASS
        ? { ...s, skipCondition: 'amount >= 100000' }
        : s,
    );
    const instance = await service.start({
      flowCode: 'CHAIN',
      businessId: 'task:123',
      variable: { amount: 1000 },
    });
    const task = (await service.listTasks(instance.id))[0];

    await service.complete({ taskId: task.id, operatorId: 10, approve: true, role: 'DEPT_MANAGER' });
    // manager 的 PASS 边条件不成立 → 无后继 → 流程结束。
    expect((await instances.findOne({ where: { id: instance.id } }))!.flowStatus).toBe(
      FlowStatus.COMPLETED,
    );
  });
});

describe('FlowEngineService · 互斥网关', () => {
  let service: FlowEngineService;
  let fixture: ReturnType<typeof makeFixture>;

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
    transaction: jest.fn(async (run: (m: typeof manager) => Promise<void>) => run(manager)),
  };

  /** start → 网关 gw →（条件二选一）below / above */
  function useGatewayFixture() {
    fixture.nodes = [
      { id: 1, nodeCode: 'start', nodeName: '发起', nodeType: NODE_TYPE.START, permissionFlag: null, nodeRatio: null, seq: 0 },
      { id: 2, nodeCode: 'gw', nodeName: '金额分支', nodeType: NODE_TYPE.EXCLUSIVE_GATEWAY, permissionFlag: null, nodeRatio: null, seq: 1 },
      { id: 3, nodeCode: 'below', nodeName: '低额审批', nodeType: NODE_TYPE.MIDDLE, permissionFlag: 'DEPT_MANAGER', nodeRatio: null, seq: 2 },
      { id: 4, nodeCode: 'above', nodeName: '高额审批', nodeType: NODE_TYPE.MIDDLE, permissionFlag: 'VP_SUPERVISING', nodeRatio: null, seq: 3 },
    ];
    fixture.skips = [
      { id: 1, nowNodeCode: 'start', nextNodeCode: 'gw', skipType: SKIP_TYPE.PASS, skipCondition: null },
      { id: 2, nowNodeCode: 'gw', nextNodeCode: 'above', skipType: SKIP_TYPE.PASS, skipCondition: 'amount >= feeThreshold' },
      { id: 3, nowNodeCode: 'gw', nextNodeCode: 'below', skipType: SKIP_TYPE.PASS, skipCondition: 'amount < feeThreshold' },
    ];
  }

  beforeEach(async () => {
    instances.reset();
    tasks.reset();
    history.reset();
    fixture = makeFixture();

    const definitions = {
      findPublishedByCode: jest.fn(async () => fixture.definition),
      findOne: jest.fn(async () => ({
        ...(fixture.definition as object),
        nodes: fixture.nodes,
        skips: fixture.skips,
      })),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FlowEngineService,
        { provide: getRepositoryToken(FlowInstance), useValue: instances },
        { provide: getRepositoryToken(FlowTask), useValue: tasks },
        { provide: getRepositoryToken(FlowHisTask), useValue: history },
        { provide: FlowDefinitionService, useValue: definitions },
        { provide: DataSource, useValue: dataSource },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();
    service = moduleRef.get(FlowEngineService);
  });

  it('按条件选中唯一分支（高额走 above，低额走 below）', async () => {
    useGatewayFixture();
    const hi = await service.start({
      flowCode: 'CHAIN',
      businessId: 't1',
      variable: { amount: 80000, feeThreshold: 50000 },
    });
    expect(hi.nodeCode).toBe('above');

    const lo = await service.start({
      flowCode: 'CHAIN',
      businessId: 't2',
      variable: { amount: 1000, feeThreshold: 50000 },
    });
    expect(lo.nodeCode).toBe('below');
  });

  it('网关自身不产生待办，待办落在选中的办理节点上', async () => {
    useGatewayFixture();
    const instance = await service.start({
      flowCode: 'CHAIN',
      businessId: 't1',
      variable: { amount: 80000, feeThreshold: 50000 },
    });
    const pending = await service.listTasks(instance.id);
    expect(pending).toHaveLength(1);
    expect(pending[0].nodeCode).toBe('above');
    expect(pending[0].permissionFlag).toBe('VP_SUPERVISING');
  });

  it('没有任何分支成立时报错，且不推进', async () => {
    useGatewayFixture();
    // 只留一条恒不成立的边
    fixture.skips = [
      { id: 1, nowNodeCode: 'start', nextNodeCode: 'gw', skipType: SKIP_TYPE.PASS, skipCondition: null },
      { id: 2, nowNodeCode: 'gw', nextNodeCode: 'above', skipType: SKIP_TYPE.PASS, skipCondition: 'amount >= feeThreshold' },
    ];
    await expect(
      service.start({
        flowCode: 'CHAIN',
        businessId: 't1',
        variable: { amount: 1, feeThreshold: 50000 },
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('FlowEngineService · 会签', () => {
  let service: FlowEngineService;
  let fixture: ReturnType<typeof makeFixture>;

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
    transaction: jest.fn(async (run: (m: typeof manager) => Promise<void>) => run(manager)),
  };

  /** 三方会签节点 sign：角色 A / B / C，默认需全部签（nodeRatio 空）。 */
  function useCountersignFixture(ratio: string | null = null) {
    fixture.nodes = [
      { id: 1, nodeCode: 'start', nodeName: '发起', nodeType: NODE_TYPE.START, permissionFlag: null, nodeRatio: null, seq: 0 },
      { id: 2, nodeCode: 'sign', nodeName: '三方会签', nodeType: NODE_TYPE.MIDDLE, permissionFlag: 'A,B,C', nodeRatio: ratio, seq: 1 },
      { id: 3, nodeCode: 'end', nodeName: '结束', nodeType: NODE_TYPE.END, permissionFlag: null, nodeRatio: null, seq: 2 },
    ];
    fixture.skips = [
      { id: 1, nowNodeCode: 'start', nextNodeCode: 'sign', skipType: SKIP_TYPE.PASS, skipCondition: null },
      { id: 2, nowNodeCode: 'sign', nextNodeCode: 'end', skipType: SKIP_TYPE.PASS, skipCondition: null },
    ];
  }

  beforeEach(async () => {
    instances.reset();
    tasks.reset();
    history.reset();
    fixture = makeFixture();

    const definitions = {
      findPublishedByCode: jest.fn(async () => fixture.definition),
      findOne: jest.fn(async () => ({
        ...(fixture.definition as object),
        nodes: fixture.nodes,
        skips: fixture.skips,
      })),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FlowEngineService,
        { provide: getRepositoryToken(FlowInstance), useValue: instances },
        { provide: getRepositoryToken(FlowTask), useValue: tasks },
        { provide: getRepositoryToken(FlowHisTask), useValue: history },
        { provide: FlowDefinitionService, useValue: definitions },
        { provide: DataSource, useValue: dataSource },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();
    service = moduleRef.get(FlowEngineService);
  });

  it('一人一条待办；兼任多角色的用户只生成一条', async () => {
    useCountersignFixture();
    const instance = await service.start({
      flowCode: 'CHAIN',
      businessId: 't1',
      participants: [
        { userId: 1, roles: ['A'] },
        { userId: 2, roles: ['B'] },
        // 3 号同时持有 B 和 C 两个会签角色 → 只能有一条待办
        { userId: 3, roles: ['B', 'C'] },
      ],
    });

    const pending = await service.listTasks(instance.id);
    expect(pending.map((t) => t.assigneeId).sort()).toEqual([1, 2, 3]);
    expect(pending.find((t) => t.assigneeId === 3)?.permissionFlag).toBe('B,C');
  });

  it('未达比例（默认需全部）时留在原节点，不推进', async () => {
    useCountersignFixture();
    const instance = await service.start({
      flowCode: 'CHAIN',
      businessId: 't1',
      participants: [
        { userId: 1, roles: ['A'] },
        { userId: 2, roles: ['B'] },
        { userId: 3, roles: ['C'] },
      ],
    });
    const first = (await service.listTasks(instance.id))[0];
    await service.complete({ taskId: first.id, operatorId: 1, approve: true });

    expect((await service.listTasks(instance.id))).toHaveLength(2);
    expect((await instances.findOne({ where: { id: instance.id } }))!.nodeCode).toBe('sign');
  });

  it('全部签完才推进到结束节点', async () => {
    useCountersignFixture();
    const instance = await service.start({
      flowCode: 'CHAIN',
      businessId: 't1',
      participants: [
        { userId: 1, roles: ['A'] },
        { userId: 2, roles: ['B'] },
      ],
    });
    for (const t of await service.listTasks(instance.id)) {
      await service.complete({ taskId: t.id, operatorId: t.assigneeId!, approve: true });
    }
    expect((await instances.findOne({ where: { id: instance.id } }))!.flowStatus).toBe(
      FlowStatus.COMPLETED,
    );
    expect(await service.listTasks(instance.id)).toHaveLength(0);
  });

  it('达到 nodeRatio 即推进，剩余待办归档为「无需签署」并删除', async () => {
    useCountersignFixture('0.5');
    const instance = await service.start({
      flowCode: 'CHAIN',
      businessId: 't1',
      participants: [
        { userId: 1, roles: ['A'] },
        { userId: 2, roles: ['B'] },
        { userId: 3, roles: ['C'] },
        { userId: 4, roles: ['A'] },
      ],
    });
    const pending = await service.listTasks(instance.id);
    expect(pending).toHaveLength(4);

    // 签到第 2 个时 2/4 = 0.5 已达比例
    await service.complete({ taskId: pending[0].id, operatorId: pending[0].assigneeId!, approve: true });
    await service.complete({ taskId: pending[1].id, operatorId: pending[1].assigneeId!, approve: true });

    expect((await instances.findOne({ where: { id: instance.id } }))!.flowStatus).toBe(
      FlowStatus.COMPLETED,
    );
    expect(await service.listTasks(instance.id)).toHaveLength(0);
    const his = await service.listHistory(instance.id);
    expect(his.filter((h) => h.skipType === 'NONE')).toHaveLength(2);
    expect(his.filter((h) => h.skipType === 'NONE')[0].message).toBe('会签已达比例，无需签署');
  });

  it('待办指定了办理人时，非本人办理被拒', async () => {
    useCountersignFixture();
    const instance = await service.start({
      flowCode: 'CHAIN',
      businessId: 't1',
      participants: [{ userId: 1, roles: ['A'] }],
    });
    const task = (await service.listTasks(instance.id))[0];
    await expect(
      service.complete({ taskId: task.id, operatorId: 999, approve: true }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('会签节点上一人驳回即整单退回', async () => {
    useCountersignFixture();
    fixture.skips = [
      ...fixture.skips,
      { id: 3, nowNodeCode: 'sign', nextNodeCode: 'start', skipType: SKIP_TYPE.REJECT, skipCondition: null },
    ];
    const instance = await service.start({
      flowCode: 'CHAIN',
      businessId: 't1',
      participants: [
        { userId: 1, roles: ['A'] },
        { userId: 2, roles: ['B'] },
      ],
    });
    const first = (await service.listTasks(instance.id))[0];
    await service.complete({
      taskId: first.id,
      operatorId: 1,
      approve: false,
      message: '不同意',
    });

    expect((await instances.findOne({ where: { id: instance.id } }))!.flowStatus).toBe(
      FlowStatus.REJECTED,
    );
    expect((await service.listTasks(instance.id))).toHaveLength(0);
  });
});
