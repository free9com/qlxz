import { MigrationInterface, QueryRunner } from 'typeorm';
import { FlowDefinition } from '../flow/flow-definition.entity';
import { FlowNode } from '../flow/flow-node.entity';
import { DEFAULT_FLOW_DEFINITIONS, FLOW_CODE } from '../flow/flow-definitions.seed';

/**
 * T10-09：把节点的 PDF 落位元数据（`ext` 里的 `{ pdfSlot, pdfRow }`）写入 `flow_nodes`。
 *
 * 用于复刻 Q17 版式：低于阈值时主管部门副总与合同管理部门副总两位签在
 * 同一栏「分管领导审批」（行号不同），「总经理审批」栏留空。
 * 幂等：只更新 ext 为空的节点，已有值的不覆盖（允许人工调整）。
 */
export class SeedFlowPdfSlotMeta1723700000025 implements MigrationInterface {
  name = 'SeedFlowPdfSlotMeta1723700000025';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const definitions = queryRunner.manager.getRepository(FlowDefinition);
    const nodes = queryRunner.manager.getRepository(FlowNode);

    for (const seed of DEFAULT_FLOW_DEFINITIONS) {
      if (seed.flowCode !== FLOW_CODE.APPROVAL_BELOW && seed.flowCode !== FLOW_CODE.APPROVAL_ABOVE) {
        continue;
      }
      const def = await definitions.findOne({ where: { flowCode: seed.flowCode } });
      if (!def) continue;

      for (const seedNode of seed.nodes) {
        if (!seedNode.ext) continue;
        const row = await nodes.findOne({
          where: { definitionId: def.id, nodeCode: seedNode.nodeCode },
        });
        if (!row) continue;
        if (row.ext) continue; // 已有值，不覆盖
        row.ext = seedNode.ext;
        await nodes.save(row);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const definitions = queryRunner.manager.getRepository(FlowDefinition);
    const nodes = queryRunner.manager.getRepository(FlowNode);

    for (const code of [FLOW_CODE.APPROVAL_BELOW, FLOW_CODE.APPROVAL_ABOVE]) {
      const def = await definitions.findOne({ where: { flowCode: code } });
      if (!def) continue;
      const rows = await nodes.find({ where: { definitionId: def.id } });
      for (const row of rows) {
        row.ext = null;
        await nodes.save(row);
      }
    }
  }
}
