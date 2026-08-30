import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Task,
  TaskStatus,
  TaskType,
} from '../domain/task.entity';
import {
  ScheduledTaskTemplate,
  ScheduleCycle,
} from '../domain/scheduled-task-template.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { TaskEngineService } from '../tasks/task-engine.service';
import { UsersService } from '../users/users.service';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** 各周期对应的天数（简化：自然月按 30 天、季度按 90 天）。 */
const CYCLE_DAYS: Record<ScheduleCycle, number> = {
  [ScheduleCycle.WEEKLY]: 7,
  [ScheduleCycle.MONTHLY]: 30,
  [ScheduleCycle.QUARTERLY]: 90,
};

/**
 * 定时工单（B 线）。
 * - 定时器按模板周期生成 ②任务单（待维修班长确认，PENDING_CONFIRM）
 * - 项目管理员手动生成免费工单（同样待确认）
 * - 维修班长确认后转 DRAFT（可正式走提交/派发流程）
 * 时钟通过方法参数 now 注入，便于模拟时钟单测。
 */
@Injectable()
export class ScheduleService {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    @InjectRepository(ScheduledTaskTemplate)
    private readonly templatesRepository: Repository<ScheduledTaskTemplate>,
    @InjectRepository(ChatGroup)
    private readonly groupsRepository: Repository<ChatGroup>,
    private readonly engine: TaskEngineService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * 扫描启用的模板，按周期到期生成 ②任务单。
   * 返回本次新生成的工单（未到周期/禁用则跳过）。
   */
  async generateFromTemplates(now: Date): Promise<Task[]> {
    const templates = await this.templatesRepository.find({
      where: { enabled: true },
    });
    const created: Task[] = [];

    for (const template of templates) {
      if (template.lastGeneratedAt) {
        const days = CYCLE_DAYS[template.cycle] ?? CYCLE_DAYS[ScheduleCycle.WEEKLY];
        const elapsed = now.getTime() - new Date(template.lastGeneratedAt).getTime();
        if (elapsed < days * MS_PER_DAY) {
          continue; // 周期未到
        }
      }

      const payload = template.payload ?? {};
      const groupId = template.groupId ?? (await this.resolveGroupId(template.projectId));

      const task = await this.engine.createTask({
        type: TaskType.TASK,
        projectId: template.projectId,
        groupId,
        creatorId: 0, // 系统生成，无自然人发起
        source: 'SCHEDULED',
      });

      // 回填模板载荷字段（引擎 createTask 只落固定字段）。
      task.taskName =
        typeof payload.taskName === 'string' ? payload.taskName : template.name;
      task.taskCategory =
        typeof payload.taskCategory === 'string' ? payload.taskCategory : '';
      task.taskContent =
        typeof payload.taskContent === 'string' ? payload.taskContent : null;
      task.status = TaskStatus.PENDING_CONFIRM;
      task.confirmedAt = null;
      const saved = await this.tasksRepository.save(task);

      template.lastGeneratedAt = now;
      await this.templatesRepository.save(template);

      created.push(saved);
    }

    return created;
  }

  /**
   * 项目管理员手动生成免费工单（②任务单，待班长确认）。
   */
  async generateManual(
    adminId: number,
    projectId: number,
    payload: Record<string, unknown>,
  ): Promise<Task> {
    if (!(await this.usersService.hasRole(adminId, ROLE_CODE.PROJECT_ADMIN))) {
      throw new ForbiddenException('仅项目管理员可生成免费工单');
    }

    const groupId = await this.resolveGroupId(projectId);
    const task = await this.engine.createTask({
      type: TaskType.TASK,
      projectId,
      groupId,
      creatorId: adminId,
      source: 'MANUAL_ADMIN',
    });

    // 回填载荷字段（引擎 createTask 只落固定字段）。
    task.taskName = typeof payload.taskName === 'string' ? payload.taskName : '';
    task.taskCategory =
      typeof payload.taskCategory === 'string' ? payload.taskCategory : '';
    task.taskContent =
      typeof payload.taskContent === 'string' ? payload.taskContent : null;
    task.status = TaskStatus.PENDING_CONFIRM;
    task.confirmedAt = null;
    return this.tasksRepository.save(task);
  }

  /**
   * 维修班长确认定时/免费工单：待确认 → 签署中（正式派发）。
   * 未确认前工单停留在 PENDING_CONFIRM，无法被引擎任何流转推进（门禁）。
   */
  async confirmTask(taskId: number, leaderId: number): Promise<Task> {
    if (!(await this.usersService.hasRole(leaderId, ROLE_CODE.REPAIR_LEADER))) {
      throw new ForbiddenException('仅维修班长可确认工单');
    }

    const task = await this.tasksRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('工单不存在');
    }
    if (task.status !== TaskStatus.PENDING_CONFIRM) {
      throw new BadRequestException('仅待确认工单可确认');
    }

    task.status = TaskStatus.IN_PROGRESS;
    task.confirmedAt = new Date();
    return this.tasksRepository.save(task);
  }

  /** 项目管理员创建定时工单模板。 */
  async createTemplate(
    adminId: number,
    dto: {
      projectId: number;
      groupId?: number | null;
      name: string;
      cycle: ScheduleCycle;
      payload?: Record<string, unknown>;
      enabled?: boolean;
    },
  ): Promise<ScheduledTaskTemplate> {
    if (!(await this.usersService.hasRole(adminId, ROLE_CODE.PROJECT_ADMIN))) {
      throw new ForbiddenException('仅项目管理员可创建定时模板');
    }

    const template = this.templatesRepository.create({
      projectId: dto.projectId,
      groupId: dto.groupId ?? null,
      name: dto.name,
      cycle: dto.cycle,
      payload: dto.payload ?? null,
      enabled: dto.enabled ?? true,
      lastGeneratedAt: null,
    });
    return this.templatesRepository.save(template);
  }

  /** 列出某项目的定时模板。 */
  listTemplates(adminId: number, projectId: number): Promise<ScheduledTaskTemplate[]> {
    return this.templatesRepository.find({ where: { projectId } });
  }

  private async resolveGroupId(projectId: number): Promise<number> {
    const group = await this.groupsRepository.findOne({ where: { projectId } });
    if (!group) {
      throw new NotFoundException('项目主群不存在');
    }
    return group.id;
  }
}
