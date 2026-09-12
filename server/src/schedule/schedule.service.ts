import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  Task,
  TaskStatus,
  TaskType,
} from '../domain/task.entity';
import {
  DEFAULT_NOTIFY_LEAD_DAYS,
  ScheduledTaskTemplate,
  ScheduleCycle,
} from '../domain/scheduled-task-template.entity';
import { ScheduledTaskReminder } from '../domain/scheduled-task-reminder.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Contract } from '../domain/contract.entity';
import { Project } from '../domain/project.entity';
import { ROLE_CODE } from '../domain/role.entity';
import { TaskEngineService } from '../tasks/task-engine.service';
import { UsersService } from '../users/users.service';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** 定时生成工单的 Cron 表达式（默认每天 05:00，可用环境变量 SCHEDULE_GENERATE_CRON 覆盖）。 */
const GENERATE_CRON =
  process.env.SCHEDULE_GENERATE_CRON ?? CronExpression.EVERY_DAY_AT_5AM;

/** 各周期对应的天数（简化：自然月按 30 天、季度按 90 天、半年按 180 天、年按 365 天）。 */
const CYCLE_DAYS: Record<ScheduleCycle, number> = {
  [ScheduleCycle.WEEKLY]: 7,
  [ScheduleCycle.MONTHLY]: 30,
  [ScheduleCycle.QUARTERLY]: 90,
  [ScheduleCycle.HALF_YEARLY]: 180,
  [ScheduleCycle.YEARLY]: 365,
};

/** 单次批量生成的期次上限（防御误填的超大起止区间）。 */
const MAX_RANGE_OCCURRENCES = 1000;

/** 定时工单列表项：已生成（②任务单已落地）或 计划生成（按模板周期推算的下次计划）。 */
export interface ScheduledTaskItem {
  kind: 'GENERATED' | 'PLANNED';
  /** 所属项目 id（全选视图下用于按项目归类展示）。 */
  projectId: number | null;
  templateId: number | null;
  templateName: string | null;
  cycle: ScheduleCycle | null;
  /** 工单名称（已生成取工单 taskName；计划生成取模板载荷或模板名）。 */
  name: string;
  taskId: number | null;
  orderNo: string | null;
  /** 工单状态（仅已生成有值）。 */
  status: TaskStatus | null;
  /** 实际生成时间（仅已生成有值）。 */
  generatedAt: string | null;
  /** 计划生成时间（已生成取计划开工时间；计划生成取 startAt + 周期，未生成过则为 null）。 */
  plannedAt: string | null;
  /** 模板开始时间（周期计时起点，仅计划生成有值）。 */
  startAt: string | null;
  /** 模板完成时间（本轮定时工单完成时间，仅计划生成有值）。 */
  completedAt: string | null;
  /** 开工前提醒的提前天数（模板配置，仅计划生成有值）。 */
  notifyLeadDays: number | null;
  /** 开工前提醒的提醒时间（仅已生成工单有提醒记录时有值）。 */
  reminderAt: string | null;
  /** 开工前提醒的实际发送时间（为空表示待发送）。 */
  reminderSentAt: string | null;
}

/** 按模板批量生成（开始时间 → 结束时间内所有期次）的结果。 */
export interface GenerateRangeResult {
  templateId: number;
  /** 实际采用的区间起点。 */
  from: string;
  /** 实际采用的区间终点。 */
  until: string;
  /** 本次新生成的工单。 */
  created: Task[];
  /** 因「同模板 + 同计划开工时间」已存在而跳过的期次数。 */
  skipped: number;
  /** 本次写入的开工前提醒条数。 */
  reminders: number;
}

function toIso(value: Date | string | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

/**
 * 把模板载荷里的可继承字段回填到新工单上。
 * 涵盖：任务名称/类别/内容（原有）、外协单位 / 合同编号 / 结算方式 / 金额估算（新增）。
 * 字段缺失或类型不匹配时静默忽略（保留原工单字段），便于模板按需配置。
 */
function applyTemplatePayload(task: Task, payload: Record<string, unknown>, fallbackName: string): void {
  task.taskName =
    typeof payload.taskName === 'string' && payload.taskName ? payload.taskName : fallbackName;
  task.taskCategory =
    typeof payload.taskCategory === 'string' ? payload.taskCategory : '';
  task.taskContent =
    typeof payload.taskContent === 'string' ? payload.taskContent : null;
  // 外协单位：以 companyId 形式落库（FK），名称与合同编号由 join 读取
  if (typeof payload.companyId === 'number' && payload.companyId > 0) {
    task.companyId = payload.companyId;
  }
  if (typeof payload.contractNo === 'string') {
    task.contractNo = payload.contractNo;
  }
  if (typeof payload.settlementMethod === 'string') {
    task.settlementMethod = payload.settlementMethod;
  }
  if (typeof payload.amountEstimate === 'number' && Number.isFinite(payload.amountEstimate)) {
    task.amountEstimate = payload.amountEstimate.toFixed(2);
  } else if (typeof payload.amountEstimate === 'string' && payload.amountEstimate.trim() !== '') {
    task.amountEstimate = payload.amountEstimate;
  }
}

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
    @InjectRepository(ScheduledTaskReminder)
    private readonly remindersRepository: Repository<ScheduledTaskReminder>,
    @InjectRepository(ChatGroup)
    private readonly groupsRepository: Repository<ChatGroup>,
    @InjectRepository(GroupMember)
    private readonly membersRepository: Repository<GroupMember>,
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    @InjectRepository(Contract)
    private readonly contractsRepository: Repository<Contract>,
    private readonly engine: TaskEngineService,
    private readonly usersService: UsersService,
  ) {}

  /** 占位系统用户 id 缓存（username='system'，由 migration seed）。 */
  private cachedSystemUserId: number | null = null;

  /**
   * 取占位系统用户 id（定时生成工单 creatorId / 消息 senderId 用）。
   * 懒加载并缓存，避免每次生成多次查询。首次失败抛出，由迁移或运维修复。
   */
  private async getSystemUserId(): Promise<number> {
    if (this.cachedSystemUserId !== null) {
      return this.cachedSystemUserId;
    }
    const user = await this.usersService.findByUsername('system');
    if (!user) {
      throw new Error('系统占位用户（username=system）不存在，请先运行迁移 seed-system-user');
    }
    this.cachedSystemUserId = user.id;
    return user.id;
  }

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
      if (template.startAt) {
        const days = CYCLE_DAYS[template.cycle] ?? CYCLE_DAYS[ScheduleCycle.WEEKLY];
        const elapsed = now.getTime() - new Date(template.startAt).getTime();
        if (elapsed < days * MS_PER_DAY) {
          continue; // 周期未到
        }
      }

      const payload = template.payload ?? {};
      const groupId = template.groupId ?? (await this.resolveGroupId(template.projectId));
      const systemUserId = await this.getSystemUserId();

      const task = await this.engine.createTask({
        type: TaskType.TASK,
        projectId: template.projectId,
        groupId,
        creatorId: systemUserId, // 系统生成，使用占位用户（migration seed）
        source: 'SCHEDULED',
      });

      // 回填模板载荷字段（引擎 createTask 只落固定字段）
      applyTemplatePayload(task, payload, template.name);
      await this.applyProjectDefaults(task, template.projectId);
      await this.applyAmountAboveThreshold(task, payload);
      task.templateId = template.id;
      task.status = TaskStatus.PENDING_CONFIRM;
      task.confirmedAt = null;
      const saved = await this.tasksRepository.save(task);

      template.startAt = now;
      await this.templatesRepository.save(template);

      created.push(saved);
    }

    return created;
  }

  /**
   * 定时任务入口：每天按 SCHEDULE_GENERATE_CRON（默认 05:00）扫描到期模板生成②任务单。
   * 生成的工单停留在 PENDING_CONFIRM，待维修班长确认后正式派发。
   * 周期判定以模板 startAt（开始时间）为准，重复触发天然幂等。
   */
  @Cron(GENERATE_CRON)
  async generateScheduledTasks(): Promise<Task[]> {
    return this.generateFromTemplates(new Date());
  }

  /**
   * 项目管理员手动生成免费工单（②任务单，待班长确认）。
   */
  async generateManual(
    adminId: number,
    projectId: number | null,
    payload: Record<string, unknown>,
    groupId?: number,
  ): Promise<Task> {
    if (!(await this.usersService.hasRole(adminId, ROLE_CODE.PROJECT_ADMIN))) {
      throw new ForbiddenException('仅项目管理员可生成免费工单');
    }

    // 归属解析：群内发起（小程序只传 groupId）优先按群定位项目；否则落到项目主群。
    let resolvedProjectId = projectId;
    let resolvedGroupId: number;
    if (groupId) {
      const group = await this.groupsRepository.findOne({ where: { id: groupId } });
      if (!group) {
        throw new NotFoundException('群不存在');
      }
      if (resolvedProjectId && group.projectId !== resolvedProjectId) {
        throw new BadRequestException('所选群不属于该项目');
      }
      // 群隔离：管理员须为群成员，避免跨群/跨项目派发。
      await this.assertGroupMember(groupId, adminId);
      resolvedProjectId = group.projectId;
      resolvedGroupId = group.id;
    } else {
      if (!resolvedProjectId) {
        throw new BadRequestException('projectId 与 groupId 至少提供一个');
      }
      resolvedGroupId = await this.resolveGroupId(resolvedProjectId);
    }

    const task = await this.engine.createTask({
      type: TaskType.TASK,
      projectId: resolvedProjectId as number,
      groupId: resolvedGroupId,
      creatorId: adminId,
      source: 'MANUAL_ADMIN',
    });

    // 回填载荷字段（引擎 createTask 只落固定字段）：管理员手动触发的也支持继承模板字段
    applyTemplatePayload(task, payload, '');
    await this.applyProjectDefaults(task, resolvedProjectId as number);
    await this.applyAmountAboveThreshold(task, payload);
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
      startAt?: string | null;
      completedAt?: string | null;
      notifyLeadDays?: number | null;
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
      startAt: dto.startAt ? new Date(dto.startAt) : null,
      completedAt: dto.completedAt ? new Date(dto.completedAt) : null,
      notifyLeadDays: dto.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS,
      payload: dto.payload ?? null,
      enabled: dto.enabled ?? true,
    });
    return this.templatesRepository.save(template);
  }

  /**
   * 列出定时模板。
   * - 不传 projectId：列出全部项目的所有模板（用于管理后台"默认全选"视图）
   * - 传 projectId：仅列出该项目的模板
   */
  listTemplates(adminId: number, projectId?: number): Promise<ScheduledTaskTemplate[]> {
    if (projectId === undefined) {
      return this.templatesRepository.find();
    }
    return this.templatesRepository.find({ where: { projectId } });
  }

  /**
   * 列出定时工单全景（PC 后台"定时工单"弹窗）：
   * - 不传 projectId：列出全部项目的已生成+计划生成
   * - 已生成：该项目 source=SCHEDULED 的 ②任务单（按生成时间倒序）
   * - 计划生成：启用的模板按"开始时间 + 周期"推算的下次计划（未开始过则为 null，表示下次定时扫描即生成）
   * 两类合并返回，已生成在前，计划生成按计划时间升序（无计划时间排最前）。
   */
  async listScheduledTasks(projectId?: number): Promise<ScheduledTaskItem[]> {
    const [tasks, templates] = await Promise.all([
      this.tasksRepository.find({
        where: projectId !== undefined
          ? { projectId, source: 'SCHEDULED' }
          : { source: 'SCHEDULED' },
        order: { id: 'DESC' },
      }),
      projectId !== undefined
        ? this.templatesRepository.find({ where: { projectId } })
        : this.templatesRepository.find(),
    ]);

    // 开工前提醒（按工单 id 归并，便于列表展示"提醒时间 / 是否已发"）。
    const taskIds = tasks.map((t) => t.id);
    const reminders = taskIds.length
      ? await this.remindersRepository.find({ where: { taskId: In(taskIds) } })
      : [];
    const reminderByTask = new Map(reminders.map((r) => [r.taskId, r]));
    const templateById = new Map(templates.map((t) => [t.id, t]));

    const generated: ScheduledTaskItem[] = tasks.map((task) => {
      const reminder = reminderByTask.get(task.id);
      const template = task.templateId != null ? templateById.get(task.templateId) : undefined;
      return {
        kind: 'GENERATED',
        projectId: task.projectId,
        templateId: task.templateId ?? null,
        templateName: template?.name ?? null,
        cycle: template?.cycle ?? null,
        name: task.taskName,
        taskId: task.id,
        orderNo: task.orderNo,
        status: task.status,
        generatedAt: toIso(task.createdAt),
        plannedAt: toIso(task.plannedStartAt),
        startAt: null,
        completedAt: null,
        notifyLeadDays: template?.notifyLeadDays ?? null,
        reminderAt: toIso(reminder?.notifyAt),
        reminderSentAt: toIso(reminder?.sentAt),
      } as ScheduledTaskItem;
    });

    const planned: ScheduledTaskItem[] = templates
      .filter((template) => template.enabled)
      .map((template) => {
        const payload = template.payload ?? {};
        const days = CYCLE_DAYS[template.cycle] ?? CYCLE_DAYS[ScheduleCycle.WEEKLY];
        const startAt = template.startAt ? new Date(template.startAt) : null;
        const nextAt = startAt ? new Date(startAt.getTime() + days * MS_PER_DAY) : null;
        return {
          kind: 'PLANNED',
          projectId: template.projectId,
          templateId: template.id,
          templateName: template.name,
          cycle: template.cycle,
          name: typeof payload.taskName === 'string' ? payload.taskName : template.name,
          taskId: null,
          orderNo: null,
          status: null,
          generatedAt: null,
          plannedAt: toIso(nextAt),
          startAt: toIso(startAt),
          completedAt: toIso(template.completedAt),
          notifyLeadDays: template.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS,
          reminderAt: null,
          reminderSentAt: null,
        } as ScheduledTaskItem;
      })
      .sort((a, b) => {
        if (!a.plannedAt) return -1;
        if (!b.plannedAt) return 1;
        return a.plannedAt < b.plannedAt ? -1 : 1;
      });

    return [...generated, ...planned];
  }

  /** 项目管理员更新定时模板（部分更新）。 */
  async updateTemplate(
    adminId: number,
    templateId: number,
    patch: {
      name?: string;
      cycle?: ScheduleCycle;
      startAt?: string | null;
      completedAt?: string | null;
      notifyLeadDays?: number | null;
      groupId?: number | null;
      payload?: Record<string, unknown> | null;
      enabled?: boolean;
    },
  ): Promise<ScheduledTaskTemplate> {
    if (!(await this.usersService.hasRole(adminId, ROLE_CODE.PROJECT_ADMIN))) {
      throw new ForbiddenException('仅项目管理员可修改定时模板');
    }

    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException('模板不存在');
    }

    if (patch.name !== undefined) template.name = patch.name;
    if (patch.cycle !== undefined) template.cycle = patch.cycle;
    if (patch.startAt !== undefined) {
      template.startAt = patch.startAt ? new Date(patch.startAt) : null;
    }
    if (patch.completedAt !== undefined) {
      template.completedAt = patch.completedAt ? new Date(patch.completedAt) : null;
    }
    if (patch.notifyLeadDays !== undefined) {
      template.notifyLeadDays = patch.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS;
    }
    if (patch.groupId !== undefined) template.groupId = patch.groupId ?? null;
    if (patch.payload !== undefined) template.payload = patch.payload ?? null;
    if (patch.enabled !== undefined) template.enabled = patch.enabled;
    return this.templatesRepository.save(template);
  }

  /** 项目管理员删除定时模板。 */
  async deleteTemplate(adminId: number, templateId: number): Promise<void> {
    if (!(await this.usersService.hasRole(adminId, ROLE_CODE.PROJECT_ADMIN))) {
      throw new ForbiddenException('仅项目管理员可删除定时模板');
    }

    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException('模板不存在');
    }
    await this.templatesRepository.delete(template.id);
  }

  /**
   * 项目管理员手动从指定模板生成定时工单（②任务单，待班长确认）。
   * 可指定生成时间（默认当前时刻）：作为工单计划开工时间，并重置模板 startAt（开始时间），
   * 使后续自动周期从该时间起算。手动触发不受周期到期限制。
   * 生成时间在未来时，同时写入开工前提醒（now 仅用于判断提醒窗口，缺省取当前时刻）。
   */
  async generateTemplateNow(
    adminId: number,
    templateId: number,
    opts: { at?: string; notifyLeadDays?: number; now?: Date } = {},
  ): Promise<Task> {
    if (!(await this.usersService.hasRole(adminId, ROLE_CODE.PROJECT_ADMIN))) {
      throw new ForbiddenException('仅项目管理员可生成定时工单');
    }

    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException('模板不存在');
    }

    const now = opts.now ?? new Date();
    const genAt = opts.at ? new Date(opts.at) : now;
    const payload = template.payload ?? {};
    const groupId = template.groupId ?? (await this.resolveGroupId(template.projectId));

    const task = await this.engine.createTask({
      type: TaskType.TASK,
      projectId: template.projectId,
      groupId,
      creatorId: adminId,
      source: 'SCHEDULED',
    });

    // 回填模板载荷字段（引擎 createTask 只落固定字段）。
    applyTemplatePayload(task, payload, template.name);
    await this.applyProjectDefaults(task, template.projectId);
    await this.applyAmountAboveThreshold(task, payload);
    task.plannedStartAt = genAt; // 指定生成时间 → 计划开工时间
    task.templateId = template.id;
    task.status = TaskStatus.PENDING_CONFIRM;
    task.confirmedAt = null;
    const saved = await this.tasksRepository.save(task);

    await this.upsertReminder(
      saved,
      opts.notifyLeadDays ?? template.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS,
      now,
    );

    template.startAt = genAt;
    await this.templatesRepository.save(template);

    return saved;
  }

  /**
   * 项目管理员按模板**批量**生成定时工单：把「开始时间 → 结束时间」区间内
   * 按周期推出的每一期都生成一个 ②任务单（PC 后台 /templates 的「生成定时工单」）。
   *
   * - 区间：起点缺省取模板开始时间（再没有取当前时刻），终点缺省取模板完成时间；
   *   终点无处可取时报错，避免无界生成。弹窗内可临时调整，不写回模板。
   * - 每期工单的计划开工时间即该期时间点；状态 PENDING_CONFIRM，待维修班长确认。
   * - 幂等：同模板 + 同计划开工时间的工单已存在则跳过（重复点击不会刷出一堆重复工单）。
   * - 提醒：每期写入开工前提醒（notifyAt = 计划开工 - 提前天数），
   *   由 NotificationService 的 cron 到期推送给群内相关角色；已过提醒窗口的期次不补发。
   * - 周期计时推进到本批最后一期，避免 cron 把已批量生成的区间再生成一遍。
   */
  async generateTemplateRange(
    adminId: number,
    templateId: number,
    opts: { from?: string; until?: string; notifyLeadDays?: number; now?: Date } = {},
  ): Promise<GenerateRangeResult> {
    if (!(await this.usersService.hasRole(adminId, ROLE_CODE.PROJECT_ADMIN))) {
      throw new ForbiddenException('仅项目管理员可生成定时工单');
    }

    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException('模板不存在');
    }

    const now = opts.now ?? new Date();
    const from = opts.from
      ? new Date(opts.from)
      : template.startAt
        ? new Date(template.startAt)
        : now;
    const until = opts.until
      ? new Date(opts.until)
      : template.completedAt
        ? new Date(template.completedAt)
        : null;
    if (!until) {
      throw new BadRequestException('请指定生成范围的结束时间（或在模板上填写完成时间）');
    }
    if (until.getTime() < from.getTime()) {
      throw new BadRequestException('结束时间不能早于开始时间');
    }

    const days = CYCLE_DAYS[template.cycle] ?? CYCLE_DAYS[ScheduleCycle.WEEKLY];
    const leadDays =
      opts.notifyLeadDays ?? template.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS;
    const payload = template.payload ?? {};
    const groupId = template.groupId ?? (await this.resolveGroupId(template.projectId));

    // 幂等：已存在的「同模板 + 同计划开工时间」集合。
    const existing = await this.tasksRepository.find({
      where: { projectId: template.projectId, source: 'SCHEDULED', templateId: template.id },
    });
    const existingAt = new Set(
      existing.map((t) => (t.plannedStartAt ? new Date(t.plannedStartAt).getTime() : NaN)),
    );

    const created: Task[] = [];
    let skipped = 0;
    let reminders = 0;
    let lastAt = from;
    let occurrence = from;
    let count = 0;

    while (occurrence.getTime() <= until.getTime()) {
      if (count >= MAX_RANGE_OCCURRENCES) {
        throw new BadRequestException(
          `生成期次超过上限（${MAX_RANGE_OCCURRENCES}），请缩小起止范围`,
        );
      }
      count += 1;
      lastAt = occurrence;

      if (existingAt.has(occurrence.getTime())) {
        skipped += 1;
      } else {
        const task = await this.engine.createTask({
          type: TaskType.TASK,
          projectId: template.projectId,
          groupId,
          creatorId: adminId,
          source: 'SCHEDULED',
        });

        applyTemplatePayload(task, payload, template.name);
        await this.applyProjectDefaults(task, template.projectId);
        await this.applyAmountAboveThreshold(task, payload);
        task.plannedStartAt = new Date(occurrence.getTime());
        task.templateId = template.id;
        task.status = TaskStatus.PENDING_CONFIRM;
        task.confirmedAt = null;
        const saved = await this.tasksRepository.save(task);
        created.push(saved);

        if (await this.upsertReminder(saved, leadDays, now)) {
          reminders += 1;
        }
      }

      occurrence = new Date(occurrence.getTime() + days * MS_PER_DAY);
    }

    // 周期计时推进到本批最后一期：后续自动周期从该时间起算。
    template.startAt = lastAt;
    await this.templatesRepository.save(template);

    return {
      templateId: template.id,
      from: from.toISOString(),
      until: until.toISOString(),
      created,
      skipped,
      reminders,
    };
  }

  /**
   * 写入/刷新工单的「开工前提醒」（一个工单一条，提醒时间 = 计划开工 - 提前天数）。
   * 已发送的提醒不再改动；提醒时间早于当前时刻（即该期已经开工或已过）则返回 null 不补发。
   */
  private async upsertReminder(
    task: Task,
    leadDays: number,
    now: Date,
  ): Promise<ScheduledTaskReminder | null> {
    if (!task.plannedStartAt) return null;
    const notifyAt = new Date(new Date(task.plannedStartAt).getTime() - leadDays * MS_PER_DAY);
    if (notifyAt.getTime() <= now.getTime()) return null;

    let reminder = await this.remindersRepository.findOne({ where: { taskId: task.id } });
    if (!reminder) {
      reminder = this.remindersRepository.create({
        taskId: task.id,
        notifyAt,
        sentAt: null,
      });
    } else if (reminder.sentAt) {
      return reminder; // 已发送，保持原样
    } else {
      reminder.notifyAt = notifyAt;
    }
    return this.remindersRepository.save(reminder);
  }

  /**
   * 用项目属性兜底工单的"外协单位 / 合同编号"（项目的既有属性，PC 后台选项目时已带出）：
   * 模板载荷未配置（含历史模板无该字段）时继承项目的乙方单位与关联合同编号。
   * 已配置的保持模板值，允许逐模板覆盖。
   */
  private async applyProjectDefaults(task: Task, projectId: number): Promise<void> {
    const project = await this.projectsRepository.findOne({ where: { id: projectId } });
    if (!project) return;

    if (task.companyId == null && project.contractedCompanyId != null) {
      task.companyId = project.contractedCompanyId;
    }
    if (!task.contractNo && project.contractId != null) {
      const contract = await this.contractsRepository.findOne({
        where: { id: project.contractId },
      });
      if (contract?.contractNo) task.contractNo = contract.contractNo;
    }
  }

  /**
   * "金额估算 ≥5万元 / <5万元" 单选语义映射：
   * 模板 payload.amountAboveThreshold=true 时把 task.amountEstimate 写成"阈值 + 1 元"占位，
   * false 写 0（不到阈值）。下游审批链与 PDF 仍按 amountEstimate 数值分支，避免四处改造。
   * 仅在 payload 显式提供 amountAboveThreshold 时生效；若模板仍用旧 amountEstimate 数字则原样保留。
   */
  private async applyAmountAboveThreshold(
    task: Task,
    payload: Record<string, unknown>,
  ): Promise<void> {
    if (typeof payload.amountAboveThreshold !== 'boolean') return;
    const threshold = await this.engine.getFeeThreshold();
    task.amountEstimate = payload.amountAboveThreshold
      ? (threshold + 1).toFixed(2)
      : '0.00';
  }

  private async assertGroupMember(groupId: number, userId: number): Promise<void> {
    const member = await this.membersRepository.findOne({ where: { groupId, userId } });
    if (!member) {
      throw new ForbiddenException('非该群成员，不能在该群派发工单');
    }
  }

  private async resolveGroupId(projectId: number): Promise<number> {
    const group = await this.groupsRepository.findOne({ where: { projectId } });
    if (!group) {
      throw new NotFoundException('项目主群不存在');
    }
    return group.id;
  }
}
