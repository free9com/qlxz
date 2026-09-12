import { MigrationInterface, QueryRunner } from 'typeorm';
import { FlowDefinition } from '../flow/flow-definition.entity';
import { FlowNode } from '../flow/flow-node.entity';
import { FlowSkip } from '../flow/flow-skip.entity';
import { DEFAULT_FLOW_DEFINITIONS, FLOW_CODE } from '../flow/flow-definitions.seed';

/**
 * T10-08：②③④ 的签署定义由「单个会签节点」改为「每个签署角色一个节点、按 PDF 顺序串联」。
 *
 * 原因：既有的签署齐备语义是「每个角色都有人签」，而会签是「每个有资格的人都得签」——
 * 若某角色有两个人持有，会签会要求两人都签，与旧行为不符。按角色拆节点则完全等价。
 *
 * 只重建这三条定义的节点与跳转；目前尚无流程实例引用它们，故可安全替换。
 */
export class ReseedSignatureDefinitions1723700000024 implements MigrationInterface {
  name = 'ReseedSignatureDefinitions1723700000024';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const codes = [FLOW_CODE.TASK_SIGN, FLOW_CODE.QUANTITY_SIGN, FLOW_CODE.ACCEPTANCE_SIGN];
    const definitions = queryRunner.manager.getRepository(FlowDefinition);
    const nodes = queryRunner.manager.getRepository(FlowNode);
    const skips = queryRunner.manager.getRepository(FlowSkip);

    for (const code of codes) {
      const seed = DEFAULT_FLOW_DEFINITIONS.find((d) => d.flowCode === code);
      if (!seed) continue;
      const def = await definitions.findOne({ where: { flowCode: code } });
      if (!def) continue;

      await skips.delete({ definitionId: def.id });
      await nodes.delete({ definitionId: def.id });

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
    // 无法可靠还原为旧的「单会签节点」结构（信息已丢失），保留当前结构即可；
    // 如需回滚到 ticket 06 的形态，重跑 0023 前先 drop 这三条定义。
    void queryRunner;
  }
}
