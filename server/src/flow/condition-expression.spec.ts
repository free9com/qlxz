import { ConditionError, evaluateCondition } from './condition-expression';

describe('流程条件表达式求值', () => {
  it('金额达到阈值时条件成立', () => {
    expect(
      evaluateCondition('amount >= feeThreshold', { amount: 60000, feeThreshold: 50000 }),
    ).toBe(true);
  });

  it('金额未达阈值时条件不成立', () => {
    expect(
      evaluateCondition('amount >= feeThreshold', { amount: 40000, feeThreshold: 50000 }),
    ).toBe(false);
  });

  it('AND 连接：两个条件都成立才成立', () => {
    expect(
      evaluateCondition('amount >= feeThreshold AND projectId == 3', {
        amount: 60000,
        feeThreshold: 50000,
        projectId: 3,
      }),
    ).toBe(true);
  });

  it('AND 连接：其一不成立则不成立', () => {
    expect(
      evaluateCondition('amount >= feeThreshold AND projectId == 3', {
        amount: 60000,
        feeThreshold: 50000,
        projectId: 4,
      }),
    ).toBe(false);
  });

  it('OR 连接：其一成立即成立', () => {
    expect(
      evaluateCondition('amount >= 100000 OR taskType == "TASK"', {
        amount: 60000,
        taskType: 'TASK',
      }),
    ).toBe(true);
  });

  it('AND 优先于 OR', () => {
    // 期望解析为 (amount >= feeThreshold AND projectId == 3) OR taskType == 'TASK'
    expect(
      evaluateCondition('amount >= feeThreshold AND projectId == 3 OR taskType == "TASK"', {
        amount: 60000,
        feeThreshold: 50000,
        projectId: 9,
        taskType: 'TASK',
      }),
    ).toBe(true);
  });

  it('字符串取值可比较', () => {
    expect(evaluateCondition("taskType == 'QUANTITY'", { taskType: 'QUANTITY' })).toBe(true);
    expect(evaluateCondition("taskType != 'QUANTITY'", { taskType: 'TASK' })).toBe(true);
  });

  it('引用未授权变量时报错', () => {
    expect(() => evaluateCondition('secret >= 1', { secret: 2 })).toThrow(ConditionError);
  });

  it('变量缺少取值时报错', () => {
    expect(() => evaluateCondition('amount >= feeThreshold', { amount: 1 })).toThrow(
      ConditionError,
    );
  });

  it('语法非法时报错', () => {
    expect(() => evaluateCondition('amount >=', { amount: 1 })).toThrow(ConditionError);
    expect(() => evaluateCondition('>= 1', { amount: 1 })).toThrow(ConditionError);
    expect(() => evaluateCondition('amount 1', { amount: 1 })).toThrow(ConditionError);
  });

  it('比较两侧类型不匹配时报错', () => {
    expect(() => evaluateCondition('amount >= "5000"', { amount: 5000 })).toThrow(
      ConditionError,
    );
  });

  it('空表达式时报错', () => {
    expect(() => evaluateCondition('   ', { amount: 1 })).toThrow(ConditionError);
    expect(() => evaluateCondition('', { amount: 1 })).toThrow(ConditionError);
  });

  it('字符串未闭合时报错', () => {
    expect(() => evaluateCondition("taskType == 'TASK", { taskType: 'TASK' })).toThrow(
      ConditionError,
    );
  });

  it('AND 左侧已不成立时，右侧的错误仍然暴露（不短路）', () => {
    expect(() =>
      evaluateCondition('amount >= 100000 AND missingVar == 1', { amount: 1 }),
    ).toThrow(ConditionError);
  });
});
