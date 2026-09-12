import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Task, TaskStatus, TaskType } from '../domain/task.entity';
import { Project } from '../domain/project.entity';
import { Signature } from '../domain/signature.entity';
import { TaskSegment } from '../domain/task-segment.entity';
import { Attachment, AttachmentKind } from '../domain/attachment.entity';
import { ChatGroup } from '../domain/chat-group.entity';
import { GroupMember } from '../domain/group-member.entity';
import { Company } from '../domain/company.entity';
import { ROLE_CODE, RoleCode } from '../domain/role.entity';
import { MessageType } from '../domain/message.entity';
import { UsersService } from '../users/users.service';
import { ChatService } from '../chat/chat.service';
import { StorageService } from '../chat/storage.service';
import { businessIdOf, TaskEngineService } from './task-engine.service';
import { FlowEngineService } from '../flow/flow-engine.service';
import {
  ApprovalStepView,
  currentPendingStep,
  projectApprovalSteps,
} from './approval-steps.view';
import { WatermarkService } from './watermark.service';
import { ArchiveService } from '../archive/archive.service';
import { rolesForType } from './workflow.definition';
import { CreateTaskDto } from './tasks.dto';
import { UploadKind } from '../chat/file-limits';

/** @面板可用操作项。 */
export interface PanelAction {
  kind: 'CREATE' | 'APPROVE' | 'SIGN' | 'ADMIN_GENERATE';
  taskType?: TaskType;
  label: string;
}

/** @面板待办项的类别。 */
export type PanelTodoKind =
  | 'APPROVE' // 待我审批（单据①当前节点角色与我匹配）
  | 'SIGN' // 待我签署（②③④未签角色与我匹配）
  | 'FILL_SEGMENT'; // 待我填写工程量段落（单据③）

/** @面板待办项：待我审批 / 待我签字 / 待我填写工程量。 */
export interface PanelTodo {
  taskId: number;
  taskType: TaskType;
  orderNo: string;
  taskName: string;
  status: TaskStatus;
  kind: PanelTodoKind;
  /**
   * 审批中当前节点角色 或 待签署角色。
   * `kind=FILL_SEGMENT` 时为空串——填段落不绑定单一角色（可填角色有多个）。
   */
  role: string;
}

/** @面板结果：当前用户角色 + 可用操作 + 待办（待办置顶）。 */
export interface PanelResult {
  roles: string[];
  actions: PanelAction[];
  todos: PanelTodo[];
}

/** 四类单据发起所需的角色（SPEC §4）。 */
const CREATE_ACTIONS: Record<TaskType, { role: RoleCode; label: string }> = {
  [TaskType.APPROVAL]: { role: ROLE_CODE.REPAIR_LEADER, label: '发起任务审批单' },
  [TaskType.TASK]: { role: ROLE_CODE.REPAIR_LEADER, label: '发起任务单' },
  [TaskType.QUANTITY]: { role: ROLE_CODE.REPAIR_LEADER, label: '填写工程量确认单' },
  [TaskType.ACCEPTANCE]: { role: ROLE_CODE.REPAIR_LEADER, label: '发起完工验收单' },
};

/** 单据类型中文名（错误文案用）。 */
const TASK_TYPE_NAME: Record<TaskType, string> = {
  [TaskType.APPROVAL]: '任务审批单',
  [TaskType.TASK]: '任务单',
  [TaskType.QUANTITY]: '工程量确认单',
  [TaskType.ACCEPTANCE]: '完工验收单',
};

/**
 * 各下游单据的**直接上游**类型（`parent_id` 串的承接顺序）：
 * A 线 ①→②→③→④；B 线从 ② 起步，③④ 同样逐级承接。① 无上游。
 */
const UPSTREAM_TYPE: Partial<Record<TaskType, TaskType>> = {
  [TaskType.TASK]: TaskType.APPROVAL,
  [TaskType.QUANTITY]: TaskType.TASK,
  [TaskType.ACCEPTANCE]: TaskType.QUANTITY,
};

/** 可"填写工程量确认单"的角色（班长/外协负责人/外协员工/甲方现场人员）。 */
const QUANTITY_EDITOR_ROLES: readonly RoleCode[] = [
  ROLE_CODE.REPAIR_LEADER,
  ROLE_CODE.CONTRACTOR_LEADER,
  ROLE_CODE.CONTRACTOR_WORKER,
  ROLE_CODE.OWNER_SITE_REP,
  ROLE_CODE.SITE_LEADER,
];

/** 「我的」页工单项：列表展示字段 + 是否轮到我处理。 */
export interface MyTaskItem {
  id: number;
  type: TaskType;
  status: TaskStatus;
  orderNo: string;
  taskName: string;
  taskCategory: string;
  siteLocation: string;
  groupId: number;
  groupName: string;
  projectName: string;
  companyName: string;
  createdAt: Date;
  updatedAt: Date;
  /** 当前是否轮到我处理（审批节点命中 / 待我签字 / 待我确认）。 */
  waiting: boolean;
  /** 待我处理的角色编码（waiting 为 true 时有值）。 */
  waitingRole: string | null;
}

/** 活跃工单：草稿 / 待班长确认 / 流转中。 */
const ACTIVE_STATUSES: readonly TaskStatus[] = [
  TaskStatus.DRAFT,
  TaskStatus.PENDING_CONFIRM,
  TaskStatus.IN_PROGRESS,
];

/** 历史工单：已完成 / 已归档。 */
const HISTORY_STATUSES: readonly TaskStatus[] = [TaskStatus.COMPLETED, TaskStatus.ARCHIVED];

/**
 * 单据链路上的相邻单据摘要（上游 / 下游）。
 * `parent_id` 串联 A 线 ①→②→③→④ 与 B 线 ②→③→④；只暴露可跳转所需的标识信息。
 */
export interface TaskLineageItem {
  id: number;
  type: TaskType;
  orderNo: string;
  taskName: string;
  status: TaskStatus;
}

/** 单据详情（含审批链/签名/分段/附件/外协单位/上下游链路）。 */
export interface TaskDetail {
  task: Task;
  steps: ApprovalStepView[];
  signatures: Signature[];
  segments: TaskSegment[];
  attachments: Attachment[];
  company: Company | null;
  /** 上游单据（承接来源）；无上游时为 null（如 A 线的 ①、B 线的 ②）。 */
  upstream: TaskLineageItem | null;
  /** 下游单据（由本单承接产生的下一环）；可能为空或不止一条。 */
  downstream: TaskLineageItem[];
}

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    @InjectRepository(Signature)
    private readonly signaturesRepository: Repository<Signature>,
    @InjectRepository(TaskSegment)
    private readonly segmentsRepository: Repository<TaskSegment>,
    @InjectRepository(Attachment)
    private readonly attachmentsRepository: Repository<Attachment>,
    @InjectRepository(ChatGroup)
    private readonly groupsRepository: Repository<ChatGroup>,
    @InjectRepository(GroupMember)
    private readonly membersRepository: Repository<GroupMember>,
    @InjectRepository(Company)
    private readonly companiesRepository: Repository<Company>,
    @InjectRepository(Project)
    private readonly projectsRepository: Repository<Project>,
    private readonly usersService: UsersService,
    private readonly chatService: ChatService,
    private readonly storageService: StorageService,
    private readonly engine: TaskEngineService,
    private readonly flowEngine: FlowEngineService,
    private readonly watermarkService: WatermarkService,
    private readonly archiveService: ArchiveService,
  ) {}

  // ---------------------------------------------------------------- @面板

  /** 返回当前用户在某群内的 @面板（角色 + 操作 + 待办）。 */
  async getPanel(groupId: number, userId: number): Promise<PanelResult> {
    const group = await this.mustGetGroup(groupId);
    await this.assertMember(groupId, userId);
    const roles = await this.usersService.getRoles(userId);
    const roleSet = new Set(roles as RoleCode[]);

    const actions: PanelAction[] = [];
    for (const [typeStr, def] of Object.entries(CREATE_ACTIONS)) {
      const type = Number(typeStr) as TaskType;
      if (roleSet.has(def.role)) {
        actions.push({ kind: 'CREATE', taskType: type, label: def.label });
      }
    }
    // 注：③ 工程量确认单**只由维修班长发起**（SPEC §5.1③ / CONTEXT.md 四类单据审批链 3.）。
    // 外协负责人 / 外协员工 / 甲方现场人员不创建 ③，他们的职责是给**已存在**的 ③
    // 填写自己那一段（走 `assertQuantityEditor`，入口在 ③ 详情页的分段编辑区）。
    // 这里曾给这些角色也挂过「填写工程量确认单」的发起项，但 `createTask` 的
    // `assertCanCreate` 对四类单据一律要求 REPAIR_LEADER，点进去必然 403——已移除。
    //
    // 项目管理员：B 线手动派发免费工单（②任务单，跳过单据①，待班长确认后正式派发）。
    if (roleSet.has(ROLE_CODE.PROJECT_ADMIN)) {
      actions.push({
        kind: 'ADMIN_GENERATE',
        taskType: TaskType.TASK,
        label: '派发免费工单',
      });
    }

    const todos = await this.collectTodos(group.projectId, userId, roleSet);

    return { roles, actions, todos };
  }

  /**
   * 收集待办：
   * - 待审批：单据①当前节点角色与我匹配；
   * - 待签字：②③④未签角色与我匹配；
   * - 待填工程量：单据③中我可填段落、且尚未写过段落。
   *
   * 第三条是为**外协员工 / 甲方现场人员**这类"只填段落、不签字"的角色准备的入口：
   * 他们不在 ③ 的签署角色集合里，没有签署待办，否则只能从「我的」列表翻进去。
   */
  private async collectTodos(
    projectId: number,
    userId: number,
    roleSet: Set<RoleCode>,
  ): Promise<PanelTodo[]> {
    const todos: PanelTodo[] = [];
    const inProgress = await this.tasksRepository.find({
      where: { projectId, status: TaskStatus.IN_PROGRESS },
    });

    for (const task of inProgress) {
      if (task.type === TaskType.APPROVAL) {
        const current = currentPendingStep(await this.approvalStepsOf(task));
        if (current && roleSet.has(current.stepRole as RoleCode)) {
          todos.push(this.toTodo(task, 'APPROVE', current.stepRole));
        }
        continue;
      }

      // 单据③：可填段落的角色若还没写过段落 → 提示去填自己的段落。
      if (
        task.type === TaskType.QUANTITY &&
        QUANTITY_EDITOR_ROLES.some((r) => roleSet.has(r))
      ) {
        const mine = await this.segmentsRepository.find({
          where: { taskId: task.id, authorId: userId },
        });
        if (mine.length === 0) {
          todos.push(this.toTodo(task, 'FILL_SEGMENT', ''));
        }
      }

      const allowed = rolesForType(task.type);
      const sigs = await this.signaturesRepository.find({ where: { taskId: task.id } });
      const signedRoles = new Set(sigs.map((s) => s.role));
      const missing = allowed.filter((r) => !signedRoles.has(r));
      // 按**角色**判重，而不是「该用户签过就整体跳过」：同一人兼任多个签署角色时，
      // 每个角色各存一条签名记录，签完一个后其余角色仍要提示（否则他会卡住）。
      for (const role of missing) {
        if (roleSet.has(role as RoleCode)) {
          todos.push(this.toTodo(task, 'SIGN', role));
        }
      }
    }
    return todos;
  }

  private toTodo(task: Task, kind: PanelTodoKind, role: string): PanelTodo {
    return {
      taskId: task.id,
      taskType: task.type,
      orderNo: task.orderNo,
      taskName: task.taskName,
      status: task.status,
      kind,
      role,
    };
  }

  /**
   * 工单的审批节点视图（单据①）。由流程引擎现场投影，不落库。
   * 无引擎实例（历史工单 / 非审批单）时返回空数组。
   */
  private async approvalStepsOf(task: Task): Promise<ApprovalStepView[]> {
    const view = await this.flowEngine.describe(businessIdOf(task.id));
    return projectApprovalSteps(task.id, task.type, view);
  }

  // ---------------------------------------------------------------- 创建/查询

  /** 创建单据（草稿）。校验发起角色；②③④ 从**直接上游**承接数据。 */
  async createTask(userId: number, dto: CreateTaskDto): Promise<Task> {
    const group = await this.mustGetGroup(dto.groupId);
    await this.assertMember(dto.groupId, userId);
    await this.assertCanCreate(userId, dto.type);

    // 表单未填的日期以空串传上来，`@Type(() => Date)` 会把它转成 Invalid Date，
    // 直接落库会报 "Incorrect datetime value"。统一清成 undefined，交给继承规则兜底。
    dto.plannedStartAt = validDateOrUndefined(dto.plannedStartAt);
    dto.acceptanceAt = validDateOrUndefined(dto.acceptanceAt);

    let companyId = dto.companyId ?? null;
    const parentId = dto.parentId ?? null;

    // ②③④ 是承接上游单据数据的**下游单据**：外协单位 / 合同编号 / 任务描述类字段
    // 一律从直接上游继承（本单已填的优先，即"空值才继承"）。
    // 逐级承接（①→②→③→④，B 线 ②→③→④）使整条链的数据保持一致（Q19）。
    if (parentId && dto.type !== TaskType.APPROVAL) {
      const parent = await this.mustGetTask(parentId);
      const expected = UPSTREAM_TYPE[dto.type];
      if (expected != null && parent.type !== expected) {
        throw new BadRequestException(
          `${TASK_TYPE_NAME[dto.type]} 的上游应为${TASK_TYPE_NAME[expected]}`,
        );
      }
      if (!companyId && parent.companyId) {
        companyId = parent.companyId;
      }
      dto.contractNo = dto.contractNo || parent.contractNo;
      dto.taskName = dto.taskName || parent.taskName;
      dto.taskCategory = dto.taskCategory || parent.taskCategory;
      dto.taskContent = dto.taskContent || parent.taskContent || undefined;
      dto.siteLocation = dto.siteLocation || parent.siteLocation;
      dto.plannedStartAt = dto.plannedStartAt ?? parent.plannedStartAt ?? undefined;
    }

    const task = await this.engine.createTask({
      type: dto.type,
      projectId: group.projectId,
      groupId: dto.groupId,
      creatorId: userId,
      parentId,
      companyId,
      amountEstimate: dto.amountEstimate ?? null,
      source: 'MANUAL',
    });

    // 回填字段（附表2/3/8/10）。
    const patch = this.pickFields(dto);
    if (Object.keys(patch).length > 0) {
      Object.assign(task, patch);
      await this.tasksRepository.save(task);
    }

    return task;
  }

  /** 生成单据编号：YMD + 当日序号。 */
  private async nextOrderNo(task: Task): Promise<string> {
    const d = new Date();
    const prefix = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
      d.getDate(),
    ).padStart(2, '0')}`;
    const count = await this.tasksRepository
      .createQueryBuilder('o')
      .where('o.order_no LIKE :prefix', { prefix: `${prefix}%` })
      .getCount();
    const no = `${prefix}-${String(count + 1).padStart(4, '0')}`;
    task.orderNo = no;
    await this.tasksRepository.save(task);
    return no;
  }

  async getDetail(taskId: number, userId: number): Promise<TaskDetail> {
    const task = await this.mustGetTask(taskId);
    await this.assertMember(task.groupId, userId);

    const [steps, signatures, segments, attachments, upstream, downstream] =
      await Promise.all([
        this.approvalStepsOf(task),
        this.signaturesRepository.find({ where: { taskId }, order: { signedAt: 'ASC' } }),
        this.segmentsRepository.find({ where: { taskId }, order: { seq: 'ASC', id: 'ASC' } }),
        this.attachmentsRepository.find({ where: { taskId }, order: { id: 'ASC' } }),
        this.upstreamOf(task),
        this.downstreamOf(task),
      ]);
    const company = task.companyId
      ? await this.companiesRepository.findOne({ where: { id: task.companyId } })
      : null;

    return {
      task,
      steps,
      signatures,
      segments,
      attachments,
      company,
      upstream,
      downstream,
    };
  }

  /**
   * 上游单据摘要。仅在同群内返回——链路本应由「同群内从上游生成下游」建立，
   * 若 `parent_id` 跨群（异常数据）则不暴露，避免越权看到别的群的单据编号。
   */
  private async upstreamOf(task: Task): Promise<TaskLineageItem | null> {
    if (task.parentId == null) return null;
    const parent = await this.tasksRepository.findOne({ where: { id: task.parentId } });
    if (!parent || parent.groupId !== task.groupId) return null;
    return this.toLineage(parent);
  }

  /** 下游单据摘要（可能多条），口径同上：只取同群。 */
  private async downstreamOf(task: Task): Promise<TaskLineageItem[]> {
    const children = await this.tasksRepository.find({
      where: { parentId: task.id },
      order: { id: 'ASC' },
    });
    return children.filter((c) => c.groupId === task.groupId).map((c) => this.toLineage(c));
  }

  private toLineage(task: Task): TaskLineageItem {
    return {
      id: task.id,
      type: task.type,
      orderNo: task.orderNo,
      taskName: task.taskName,
      status: task.status,
    };
  }

  async listTasks(userId: number, query: { groupId?: number; type?: TaskType; status?: string }): Promise<Task[]> {
    if (query.groupId) {
      await this.assertMember(query.groupId, userId);
    }
    const where: Record<string, unknown> = {};
    if (query.groupId) where.groupId = query.groupId;
    if (query.type != null) where.type = query.type;
    if (query.status) where.status = query.status;
    return this.tasksRepository.find({ where, order: { id: 'DESC' } });
  }

  /**
   * 「我的」工单：与我相关的工单（我加入的群内的单据 + 我发起的单据）。
   * scope=ACTIVE 返回未结束的活跃工单；scope=HISTORY 返回已完成/已归档工单。
   * 与 listTasks 不同：这里始终按当前用户收敛，不带 groupId 也不会越权看到全部工单。
   */
  async listMyTasks(userId: number, scope: 'ACTIVE' | 'HISTORY'): Promise<MyTaskItem[]> {
    // 群范围：普通成员取自己加入的群；项目管理员可见全部（与群列表口径一致）。
    const memberships = await this.membersRepository.find({ where: { userId } });
    let groupIds = memberships.map((m) => m.groupId);
    if (await this.chatService.isAdmin(userId)) {
      groupIds = (await this.groupsRepository.find({ order: { id: 'ASC' } })).map((g) => g.id);
    }

    const qb = this.tasksRepository.createQueryBuilder('t');
    if (groupIds.length > 0) {
      qb.where('(t.group_id IN (:...groupIds) OR t.creator_id = :userId)', { groupIds, userId });
    } else {
      qb.where('t.creator_id = :userId', { userId });
    }
    const statuses = scope === 'HISTORY' ? HISTORY_STATUSES : ACTIVE_STATUSES;
    qb.andWhere('t.status IN (:...statuses)', { statuses })
      .orderBy('t.updated_at', 'DESC')
      .take(200);
    const tasks = await qb.getMany();
    if (tasks.length === 0) {
      return [];
    }

    // 群 / 项目 / 外协单位名：各一次批量查询补齐展示字段，避免逐条 N+1。
    const groupIdsOfTasks = [...new Set(tasks.map((t) => t.groupId))];
    const groups = await this.groupsRepository.find({ where: { id: In(groupIdsOfTasks) } });
    const groupMap = new Map(groups.map((g) => [g.id, g]));

    const projectIds = [...new Set(groups.map((g) => g.projectId))];
    const projects = projectIds.length
      ? await this.projectsRepository.find({ where: { id: In(projectIds) } })
      : [];
    const projectMap = new Map(projects.map((p) => [p.id, p.name]));

    const companyIds = [
      ...new Set(tasks.map((t) => t.companyId).filter((id): id is number => id != null)),
    ];
    const companies = companyIds.length
      ? await this.companiesRepository.find({ where: { id: In(companyIds) } })
      : [];
    const companyMap = new Map(companies.map((c) => [c.id, c.name]));

    const roles = await this.usersService.getRoles(userId);
    const roleSet = new Set(roles as RoleCode[]);
    const waitingMap = await this.collectWaiting(tasks, userId, roleSet);

    return tasks.map((task) => {
      const group = groupMap.get(task.groupId);
      const waitingRole = waitingMap.get(task.id) ?? null;
      return {
        id: task.id,
        type: task.type,
        status: task.status,
        orderNo: task.orderNo,
        taskName: task.taskName,
        taskCategory: task.taskCategory,
        siteLocation: task.siteLocation,
        groupId: task.groupId,
        groupName: group?.name ?? '',
        projectName: group ? projectMap.get(group.projectId) ?? '' : '',
        companyName: task.companyId ? companyMap.get(task.companyId) ?? '' : '',
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        waiting: waitingRole != null,
        waitingRole,
      };
    });
  }

  /**
   * 判断每张流转中工单是否轮到我处理，返回 taskId → 角色编码。
   * 与 collectTodos 口径一致：①看当前 PENDING 审批节点角色；②③④看未签且我具备的签署角色。
   */
  private async collectWaiting(
    tasks: Task[],
    userId: number,
    roleSet: Set<RoleCode>,
  ): Promise<Map<number, string>> {
    const result = new Map<number, string>();
    const ids = tasks.filter((t) => t.status !== TaskStatus.COMPLETED && t.status !== TaskStatus.ARCHIVED).map((t) => t.id);
    if (ids.length === 0) {
      return result;
    }

    // B 线：待维修班长确认的工单。
    for (const task of tasks) {
      if (task.status === TaskStatus.PENDING_CONFIRM && roleSet.has(ROLE_CODE.REPAIR_LEADER)) {
        result.set(task.id, ROLE_CODE.REPAIR_LEADER);
      }
    }

    const inProgressIds = tasks.filter((t) => t.status === TaskStatus.IN_PROGRESS).map((t) => t.id);
    if (inProgressIds.length === 0) {
      return result;
    }

    const signatures = await this.signaturesRepository.find({
      where: { taskId: In(inProgressIds) },
    });

    const sigsOf = new Map<number, Signature[]>();
    for (const sig of signatures) {
      const list = sigsOf.get(sig.taskId) ?? [];
      list.push(sig);
      sigsOf.set(sig.taskId, list);
    }

    for (const task of tasks) {
      if (task.status !== TaskStatus.IN_PROGRESS) {
        continue;
      }
      if (task.type === TaskType.APPROVAL) {
        const current = currentPendingStep(await this.approvalStepsOf(task));
        if (current && roleSet.has(current.stepRole as RoleCode)) {
          result.set(task.id, current.stepRole);
        }
        continue;
      }
      const sigs = sigsOf.get(task.id) ?? [];
      const signedRoles = new Set(sigs.map((s) => s.role));
      // 同一人兼多个角色：已签过就不再重复提醒。
      if (sigs.some((s) => s.userId === userId)) {
        continue;
      }
      for (const role of rolesForType(task.type)) {
        if (!signedRoles.has(role) && roleSet.has(role as RoleCode)) {
          result.set(task.id, role);
          break;
        }
      }
    }
    return result;
  }

  // ---------------------------------------------------------------- 流转

  /** 提交：进入审批/签署中；生成编号；回流卡片消息。 */
  async submitTask(taskId: number, userId: number): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    await this.assertMember(task.groupId, userId);
    const updated = await this.engine.submitTask(taskId, userId);
    if (!updated.orderNo) {
      await this.nextOrderNo(updated);
    }
    await this.sendCard(updated);
    return updated;
  }

  async approveTask(taskId: number, userId: number, dto: { role: string; approve: boolean; comment?: string | null }): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    await this.assertMember(task.groupId, userId);
    await this.assertUserRole(userId, dto.role);
    const updated = await this.engine.approveStep(taskId, {
      operatorId: userId,
      role: dto.role as RoleCode,
      approve: dto.approve,
      comment: dto.comment ?? null,
    });
    await this.sendCard(updated);
    // 审批全部通过 → 已完成 → 自动归档（PDF 生成）。
    if (updated.status === TaskStatus.COMPLETED) {
      await this.archiveAfterComplete(updated);
    }
    return updated;
  }

  async withdrawTask(taskId: number, userId: number): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    await this.assertMember(task.groupId, userId);
    return this.engine.withdrawTask(taskId, userId);
  }

  /**
   * 签名。操作者在本单上持有的**全部**签署角色一并传给引擎：兼任多角色时一次
   * 签署即覆盖其所有角色节点（Q10），并按角色各存一行签名记录。
   */
  async signTask(
    taskId: number,
    userId: number,
    dto: { role: string; imageKey: string },
  ): Promise<Signature[]> {
    const task = await this.mustGetTask(taskId);
    await this.assertMember(task.groupId, userId);
    await this.assertUserRole(userId, dto.role);

    // 角色由服务端从库里取，客户端只提交"当前点的那个角色"，避免伪造签署角色。
    const myRoles = await this.usersService.getRoles(userId);
    const roles = rolesForType(task.type).filter((r) => myRoles.includes(r));

    return this.engine.signTask(taskId, {
      operatorId: userId,
      role: dto.role as RoleCode,
      imageKey: dto.imageKey,
      roles,
    });
  }

  /** 完成签署：校验角色齐备后置已完成。 */
  async completeSigning(taskId: number, userId: number): Promise<Task> {
    const task = await this.mustGetTask(taskId);
    await this.assertMember(task.groupId, userId);
    const updated = await this.engine.completeSigning(taskId);
    await this.sendCard(updated);
    // 签署完成 → 已完成 → 自动归档（PDF 生成）。
    if (updated.status === TaskStatus.COMPLETED) {
      await this.archiveAfterComplete(updated);
    }
    return updated;
  }

  /** 归档（完成时自动触发）；失败不阻断主流程（可后续手动补归档）。 */
  private async archiveAfterComplete(task: Task): Promise<void> {
    try {
      await this.archiveService.archive(task.id);
    } catch {
      // 归档失败不阻断完成流程；工单保持 COMPLETED，可经 /archive/:id 手动补归档。
    }
  }

  // ---------------------------------------------------------------- 单据③分段

  async upsertSegment(taskId: number, userId: number, content: string): Promise<TaskSegment> {
    const task = await this.mustGetTask(taskId);
    await this.assertMember(task.groupId, userId);
    await this.assertQuantityEditor(userId);
    return this.engine.upsertSegment(taskId, userId, { content });
  }

  async updateSegment(segmentId: number, userId: number, content: string): Promise<TaskSegment> {
    const segment = await this.segmentsRepository.findOne({ where: { id: segmentId } });
    if (!segment) {
      throw new NotFoundException('段落不存在');
    }
    const task = await this.mustGetTask(segment.taskId);
    await this.assertMember(task.groupId, userId);
    // 越权拦截（接口层）；引擎层 updateSegment 也有二次校验。
    if (segment.authorId !== userId) {
      throw new ForbiddenException('不能修改他人填写的段落');
    }
    return this.engine.updateSegment(segmentId, userId, content);
  }

  // ---------------------------------------------------------------- 附件/签名上传

  /** 上传签名图（canvas→PNG），返回 object key。 */
  async uploadSignature(userId: number, data: Buffer, ext: string): Promise<{ key: string }> {
    const safeExt = this.sanitizeExt(ext) || 'png';
    const stored = await this.storageService.put('FILE' as UploadKind, data, safeExt);
    return { key: stored.key };
  }

  /** 上传单据附件（图片/录像/盖章件），图片叠加时间戳水印。 */
  async uploadAttachment(
    userId: number,
    taskId: number,
    kind: AttachmentKind,
    data: Buffer,
    ext: string,
    segmentId?: number | null,
  ): Promise<Attachment> {
    const task = await this.mustGetTask(taskId);
    await this.assertMember(task.groupId, userId);
    if (kind === AttachmentKind.SEAL && task.type !== TaskType.ACCEPTANCE) {
      throw new BadRequestException('仅完工验收单支持上传盖章件');
    }

    const safeExt = this.sanitizeExt(ext) || 'bin';
    const uploadKind: UploadKind = kind === AttachmentKind.VIDEO ? 'VIDEO' : 'IMAGE';

    // 图片叠加时间戳水印；录像 MVP 记录时间戳元数据（不逐帧）。
    let payload = data;
    let watermarked = false;
    if (kind === AttachmentKind.IMAGE) {
      const stamped = await this.watermarkService.watermarkImage(data, new Date());
      if (stamped !== data) {
        payload = stamped;
        watermarked = true;
      }
    }

    const stored = await this.storageService.put(uploadKind, payload, safeExt);
    const attachment = this.attachmentsRepository.create({
      taskId,
      segmentId: segmentId ?? null,
      kind,
      key: stored.key,
      watermarked,
      uploaderId: userId,
    });
    return this.attachmentsRepository.save(attachment);
  }

  // ---------------------------------------------------------------- 内部工具

  private async sendCard(task: Task): Promise<void> {
    try {
      await this.chatService.sendMessage({
        groupId: task.groupId,
        senderId: task.creatorId,
        type: MessageType.ORDER_CARD,
        content: JSON.stringify({
          taskType: task.type,
          taskName: task.taskName,
          status: task.status,
          orderNo: task.orderNo,
        }),
        refTaskId: task.id,
      });
    } catch {
      // 卡片回流失败不阻断主流程。
    }
  }

  private async assertCanCreate(userId: number, type: TaskType): Promise<void> {
    const def = CREATE_ACTIONS[type];
    if (!(await this.usersService.hasRole(userId, def.role))) {
      throw new ForbiddenException(`仅${def.role === ROLE_CODE.REPAIR_LEADER ? '维修班长' : '相应角色'}可发起该单据`);
    }
  }

  private async assertQuantityEditor(userId: number): Promise<void> {
    for (const role of QUANTITY_EDITOR_ROLES) {
      if (await this.usersService.hasRole(userId, role)) {
        return;
      }
    }
    throw new ForbiddenException('当前角色不可填写工程量确认单');
  }

  private async assertUserRole(userId: number, role: string): Promise<void> {
    if (!(await this.usersService.hasRole(userId, role))) {
      throw new ForbiddenException(`当前用户不具备角色 ${role}`);
    }
  }

  private async assertMember(groupId: number, userId: number): Promise<void> {
    await this.chatService.assertMember(groupId, userId);
  }

  private async mustGetGroup(groupId: number): Promise<ChatGroup> {
    const group = await this.groupsRepository.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException('群不存在');
    }
    return group;
  }

  private async mustGetTask(taskId: number): Promise<Task> {
    const task = await this.tasksRepository.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('工单不存在');
    }
    return task;
  }

  private sanitizeExt(ext: string): string {
    return (ext || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
  }

  /** 提取 DTO 中属于 Task 实体的字段（白名单回填）。 */
  private pickFields(dto: CreateTaskDto): Partial<Task> {
    const src = dto as unknown as Record<string, unknown>;
    const fields: (keyof Task)[] = [
      'handlingDept',
      'handlerName',
      'taskName',
      'taskCategory',
      'plannedStartAt',
      'siteLocation',
      'contractNo',
      'settlementMethod',
      'taskContent',
      'acceptanceAt',
      'constructionDuration',
      'acceptanceContent',
      'defectRecord',
      'acceptanceOpinion',
      'acceptanceConclusion',
    ];
    const patch: Partial<Task> = {};
    for (const f of fields) {
      if (src[f] != null) {
        (patch as Record<string, unknown>)[f] = src[f];
      }
    }
    return patch;
  }
}

/** 空串 / 非法日期一律视作「未填」（表单未填日期会传空串，经 `@Type` 变成 Invalid Date）。 */
function validDateOrUndefined(value: Date | undefined): Date | undefined {
  if (!value) return undefined;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(time) ? undefined : value;
}
