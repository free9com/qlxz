import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApprovalStep, ApprovalAction } from '../domain/approval-step.entity';
import { Task } from '../domain/task.entity';
import { WechatService } from '../wechat/wechat.service';

const MS_PER_HOUR = 60 * 60 * 1000;

export interface ReminderResult {
  stepId: number;
  assigneeId: number;
  remindCount: number;
}

export interface SummaryResult {
  userId: number;
  pendingApprovals: number;
}

/**
 * 订阅消息提醒：超时催办 + 每日待办摘要。
 * 时钟通过方法参数 now 注入，便于模拟时钟单测。
 */
@Injectable()
export class NotificationService {
  constructor(
    @InjectRepository(ApprovalStep)
    private readonly stepsRepository: Repository<ApprovalStep>,
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly wechatService: WechatService,
  ) {}

  /**
   * 超时催办：审批节点 24h 未处理催第一次、48h 再催第二次，最多两次。
   * 返回本次实际发出的催办列表。
   */
  async checkReminders(now: Date): Promise<ReminderResult[]> {
    const pending = await this.stepsRepository.find({
      where: { action: ApprovalAction.PENDING },
    });
    const results: ReminderResult[] = [];

    for (const step of pending) {
      if (step.assigneeId == null) continue; // 未指派处理人，跳过
      if (step.remindCount >= 2) continue; // 已催满两次

      const hours = (now.getTime() - new Date(step.createdAt).getTime()) / MS_PER_HOUR;
      const due = step.remindCount === 0 ? 24 : 48; // 第一次 24h、第二次 48h
      if (hours < due) continue;

      step.remindCount += 1;
      step.remindedAt = now;
      await this.stepsRepository.save(step);

      await this.wechatService.sendSubscribeMessage(step.assigneeId, 'REMIND', {
        thing1: { value: '您有超时未处理的审批待办，请及时处理' },
        time2: { value: now.toISOString() },
        thing3: { value: '第 ' + step.remindCount + ' 次提醒' },
      });

      results.push({
        stepId: step.id,
        assigneeId: step.assigneeId,
        remindCount: step.remindCount,
      });
    }

    return results;
  }

  /**
   * 每日待办摘要：统计每个处理人的待审批步骤数并推送摘要。
   * 返回各用户的待办统计。
   */
  async sendDailySummary(now: Date): Promise<SummaryResult[]> {
    const pending = await this.stepsRepository.find({
      where: { action: ApprovalAction.PENDING },
    });

    const byUser = new Map<number, number>();
    for (const step of pending) {
      if (step.assigneeId == null) continue;
      byUser.set(step.assigneeId, (byUser.get(step.assigneeId) ?? 0) + 1);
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
}
