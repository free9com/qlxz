import { MigrationInterface, QueryRunner } from 'typeorm';
import { FlowDefinition } from '../flow/flow-definition.entity';
import { FlowNode } from '../flow/flow-node.entity';
import { FlowSkip } from '../flow/flow-skip.entity';
import { DEFAULT_FLOW_DEFINITIONS } from '../flow/flow-definitions.seed';

/**
 * T10-06：写入五条默认流程定义（含节点与跳转），并直接发布生效。
 *
 * 语义与 `workflow.definition.ts` 里旧的 `APPROVAL_CHAIN_*` / `SIGN_ROLES_*` 一一对应，
 * 等价关系由 `flow-definitions.seed.spec.ts` 用测试锁住。
 *
 * 幂等：已存在同 flowCode 的定义则跳过；已有子节点的不再重建（避免覆盖人工调整）。
 */
export class SeedFlowDefinitions1723700000023 implements MigrationInterface {
  name = 'SeedFlowDefinitions1723700000023';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const definitions = queryRunner.manager.getRepository(FlowDefinition);
    const nodes = queryRunner.manager.getRepository(FlowNode);
    const skips = queryRunner.manager.getRepository(FlowSkip);

    for (const seed of DEFAULT_FLOW_DEFINITIONS) {
      let def = await definitions.findOne({ where: { flowCode: seed.flowCode } });
      if (!def) {
        def = await definitions.save(
          definitions.create({
            flowCode: seed.flowCode,
            flowName: seed.flowName,
            version: '1',
            isPublished: true,
            activityStatus: true,
          }),
        );
      }

      if ((await nodes.count({ where: { definitionId: def.id } })) > 0) continue;

      await nodes.save(
        seed.nodes.map((node) =>
          nodes.create({
            definitionId: def.id,
            nodeCode: node.nodeCode,
            nodeName: node.nodeName,
            nodeType: node.nodeType,
            permissionFlag: node.permissionFlag,
            seq: node.seq,
            nodeRatio: node.nodeRatio,
          }),
        ),
      );
      await skips.save(
        seed.skips.map((skip) =>
          skips.create({
            definitionId: def.id,
            nowNodeCode: skip.nowNodeCode,
            nextNodeCode: skip.nextNodeCode,
            skipType: skip.skipType,
            skipCondition: skip.skipCondition,
          }),
        ),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const definitions = queryRunner.manager.getRepository(FlowDefinition);
    const nodes = queryRunner.manager.getRepository(FlowNode);
    const skips = queryRunner.manager.getRepository(FlowSkip);

    for (const seed of DEFAULT_FLOW_DEFINITIONS) {
      const def = await definitions.findOne({ where: { flowCode: seed.flowCode } });
      if (!def) continue;
      await skips.delete({ definitionId: def.id });
      await nodes.delete({ definitionId: def.id });
      await definitions.delete(def.id);
    }
  }
}
