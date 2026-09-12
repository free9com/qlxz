import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FlowDefinition } from './flow-definition.entity';
import { FlowNode } from './flow-node.entity';
import { FlowSkip } from './flow-skip.entity';
import { FlowInstance } from './flow-instance.entity';
import { FlowTask } from './flow-task.entity';
import { FlowHisTask } from './flow-his-task.entity';
import { FlowDefinitionService } from './flow-definition.service';
import { FlowEngineService } from './flow-engine.service';

/**
 * 流程引擎内核模块（T10）。
 *
 * 当前只暴露定义侧的维护能力（ticket 03）；ticket 04 的引擎门面
 * `FlowEngineService` 加入后也在这里 provide，供 AdminModule / 后续工单模块注入。
 * 本模块不 import 任何工单相关实体——引擎不认识「工单」。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      FlowDefinition,
      FlowNode,
      FlowSkip,
      FlowInstance,
      FlowTask,
      FlowHisTask,
    ]),
  ],
  providers: [FlowDefinitionService, FlowEngineService],
  exports: [FlowDefinitionService, FlowEngineService],
})
export class FlowModule {}
