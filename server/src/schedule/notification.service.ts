import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { Task } from '../domain/task.entity';
import { FlowStatus } from '../flow/flow-instance.entity';
import { FlowTask } from '../flow/flow-task.entity';
import { Role, ROLE_CODE, RoleCode } from '../domain/role.entity';
import { UserRole } from '../domain/user-role.entity';
import { GroupMember } from '../domain/group-member.entity';
import { ScheduledTaskReminder } from '../domain/scheduled-task-reminder.entity';
import { WechatService } from '../wechat/wechat.service';

const MS_PER_HOUR = 60 * 60 * 1000;

/** 开工前提醒的 Cron（默认每天 09:00，可用环境变量 SCHEDULE_REMINDER_CRON 覆盖）。 */
const REMINDER_CRON =
  process.env.SCHEDULE_REMINDER_CRON ?? CronExpression.EVERY_DAY_AT_9AM;

/**
 * 定时工单「开工前提醒」的接收角色（限该工作群内的成员）：
 * 维修班长 / 主管部门经理 / 外协负责人 / 业主现场代表 / 现场负责人 / 项目管理员。
 */
export const UPCOMING_NOTIFY_ROLES: RoleCode[] = [
  ROLE_CODE.REPAIR_LEADER,
  ROLE_CODE.DEPT_MANAGER_SUPERVISING,
  ROLE_CODE.CONTRACTOR_LEADER,
  ROLE_CODE.OWNER_SITE_REP,
  ROLE_CODE.SITE_LEADER,
  ROLE_CODE.PROJECT_ADMIN,
];

export interface ReminderResult {
  /** 被催办的引擎待办 ID（`flow_tasks.id`）。 */
  taskId: number;
  assigneeId: number;
  remindCount: number;
}

export interface SummaryResult {
  userId: number;
  /** 待办数（引擎待办表中归属该用户、仍未办结的任务数）。 */
  pendingApprovals: number;
}

/** 一次开工前提醒的发送结果（后台可据此核对发送情况）。 */
export interface UpcomingReminderResult {
  reminderId: number;
  taskId: number;
  groupId: number | null;
  notifyAt: string | null;
  /** 目标人数（群内命中提醒角色的成员，去重）。 */
  recipients: number;
  /** 实际推送成功人数。 */
  sent: number;
}

/**
 * 订阅消息提醒：超时催办 + 每日待办摘要 + 定时工单开工前提醒。
 * 时钟通过方法参数 now 注入，便于模拟时钟单测。
 *
 * 催办与摘要的载体是引擎待办表 `flow_tasks`（T10-10 由 `approval_steps` 迁入）：
 * 该表只留未办结的待办，办结即归档进 `flow_his_tasks` 并从本表删除，
 * 因此「已办结的待办不再进入催办范围」由表的语义天然保证。
 */
@Injectable()
export class NotificationService {
  constructor(
    @InjectRepository(FlowTask)
    private readonly flowTasksRepository: Repository<FlowTask>,
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    @InjectRepository(ScheduledTaskReminder)
    private readonly remindersRepository: Repository<ScheduledTaskReminder>,
    @InjectRepository(GroupMember)
    private readonly membersRepository: Repository<GroupMember>,
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
    @InjectRepository(UserRole)
    private readonly userRolesRepository: Repository<UserRole>,
    private readonly wechatService: WechatService,
  ) {}

  /**
   * 超时催办：待办 24h 未处理催第一次、48h 再催第二次，最多两次。
   * 返回本次实际发出的催办列表。
   *
   * 幂等：先累加次数并落库、再推送，重复扫描时次数已成 1（或 2），
   * 既被「已催满两次」挡住，也被第二次的 48h 门槛挡住。
   */
  async checkReminders(now: Date): Promise<ReminderResult[]> {
    const pending = await this.flowTasksRepository.find({
      where: { flowStatus: FlowStatus.RUNNING },
    });
    const results: ReminderResult[] = [];

    for (const flowTask of pending) {
      if (flowTask.assigneeId == null) continue; // 未指派处理人的待办，跳过
      if (flowTask.remindCount >= 2) continue; // 已催满两次

      const hours =
        (now.getTime() - new Date(flowTask.createdAt).getTime()) / MS_PER_HOUR;
      const due = flowTask.remindCount === 0 ? 24 : 48; // 第一次 24h、第二次 48h
      if (hours < due) continue;

      flowTask.remindCount += 1;
      flowTask.remindedAt = now;
      await this.flowTasksRepository.save(flowTask);

      await this.wechatService.sendSubscribeMessage(flowTask.assigneeId, 'REMIND', {
        thing1: { value: '您有超时未处理的审批待办，请及时处理' },
        time2: { value: now.toISOString() },
        thing3: { value: '第 ' + flowTask.remindCount + ' 次提醒' },
      });

      results.push({
        taskId: flowTask.id,
        assigneeId: flowTask.assigneeId,
        remindCount: flowTask.remindCount,
      });
    }

    return results;
  }

  /**
   * 每日待办摘要：统计每个处理人的待办数并推送摘要。
   * 返回各用户的待办统计。
   */
  async sendDailySummary(now: Date): Promise<SummaryResult[]> {
    const pending = await this.flowTasksRepository.find({
      where: { flowStatus: FlowStatus.RUNNING },
    });

    const byUser = new Map<number, number>();
    for (const flowTask of pending) {
      if (flowTask.assigneeId == null) continue;
      byUser.set(flowTask.assigneeId, (byUser.get(flowTask.assigneeId) ?? 0) + 1);
    }

    const results: SummaryResult[] = [];
    for (const [userId, pendingApprovals] of byUser) {
      await this.wechatService.sendSubscribeMessage(userId, 'DAILY_SUMMARY', {
        thing1: { value: `您有 ${pendingApprovals} 项待办，请及时处理` },
        date2: { value: now.toISOString().slice(0, 10) },
      });
      results.push({ userId, pendingApprovals });
    }

    return results;
  }

  /**
   * 定时工单「开工前提醒」：扫描到期未发的提醒记录，向工单所在群里
   * 维修班长 / 主管部门经理 / 外协负责人 / 业主现场代表 / 现场负责人 / 项目管理员
   * 推送订阅消息。发送后写 sentAt 与发送统计，重复触发天然幂等。
   */
  async sendUpcomingTaskReminders(now: Date): Promise<UpcomingReminderResult[]> {
    const due = await this.remindersRepository.find({
      where: { sentAt: IsNull(), notifyAt: LessThanOrEqual(now) },
    });
    const results: UpcomingReminderResult[] = [];

    for (const reminder of due) {
      const task = await this.tasksRepository.findOne({ where: { id: reminder.taskId } });
      if (!task) {
        // 工单已被删除：标记已处理，避免每次扫描都命中。
        reminder.sentAt = now;
        reminder.recipientCount = 0;
        reminder.sentCount = 0;
        await this.remindersRepository.save(reminder);
        continue;
      }

      const recipients = await this.findRecipientIds(task.groupId);
      let sent = 0;
      for (const userId of recipients) {
        const ok = await this.wechatService.sendSubscribeMessage(userId, 'UPCOMING_TASK', {
          thing1: { value: `定时工单「${task.taskName || '未命名工单'}」即将开工，请提前安排` },
          time2: {
            value: task.plannedStartAt
              ? new Date(task.plannedStartAt).toISOString().slice(0, 16).replace('T', ' ')
              : '',
          },
          thing3: { value: task.orderNo || `#${task.id}` },
        });
        if (ok) sent += 1;
      }

      reminder.sentAt = now;
      reminder.recipientCount = recipients.length;
      reminder.sentCount = sent;
      await this.remindersRepository.save(reminder);

      results.push({
        reminderId: reminder.id,
        taskId: task.id,
        groupId: task.groupId,
        notifyAt: reminder.notifyAt ? new Date(reminder.notifyAt).toISOString() : null,
        recipients: recipients.length,
        sent,
      });
    }

    return results;
  }

  /**
   * 定时任务入口：每天按 SCHEDULE_REMINDER_CRON（默认 09:00）发送开工前提醒。
   * 提醒记录由 ScheduleService 在生成定时工单时写入（notifyAt = 计划开工 - 提前天数）。
   */
  @Cron(REMINDER_CRON)
  async sendScheduledUpcomingReminders(): Promise<UpcomingReminderResult[]> {
    return this.sendUpcomingTaskReminders(new Date());
  }

  /**
   * 取群内命中「开工前提醒角色」的成员 user_id（去重）。
   * 一人可多角色，命中任一提醒角色即纳入，且不重复推送。
   */
  private async findRecipientIds(groupId: number): Promise<number[]> {
    const members = await this.membersRepository.find({ where: { groupId } });
    if (members.length === 0) return [];

    const roles = await this.rolesRepository.find({
      where: { code: In(UPCOMING_NOTIFY_ROLES) },
    });
    if (roles.length === 0) return [];

    const links = await this.userRolesRepository.find({
      where: {
        userId: In(members.map((m) => m.userId)),
        roleId: In(roles.map((r) => r.id)),
      },
    });
    return Array.from(new Set(links.map((l) => l.userId)));
  }
}
