/**
 * 流程跳转条件表达式求值器。
 *
 * 供流程引擎在网关节点判定「该走哪条分支」时使用。刻意做得极小：
 * 只支持「操作数 比较符 操作数」，后续按需再扩。
 *
 * 安全约束：不使用 `eval` / `new Function` 等任何动态执行手段，纯手写词法与语法分析。
 */

/** 条件表达式中允许出现的取值类型。 */
export type ConditionValue = number | string | boolean | null;

/** 求值所需的流程变量。 */
export type ConditionVariables = Record<string, ConditionValue | undefined>;

/** 条件表达式错误：语法非法、变量未获授权、变量缺失或类型不匹配。 */
export class ConditionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConditionError';
  }
}

/** 变量白名单。新增可用变量必须显式登记，避免业务数据被随意引用。 */
export const ALLOWED_VARIABLES: ReadonlySet<string> = new Set([
  'amount',
  'feeThreshold',
  'taskType',
  'projectId',
]);

const COMPARATORS = ['>=', '<=', '!=', '==', '>', '<'] as const;
type Comparator = (typeof COMPARATORS)[number];

type Token =
  | { kind: 'ident'; value: string }
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'op'; value: Comparator };

type Node =
  | { kind: 'and'; left: Node; right: Node }
  | { kind: 'or'; left: Node; right: Node }
  | { kind: 'compare'; left: Token; op: Comparator; right: Token };

const AND_KEYWORDS = new Set(['AND']);
const OR_KEYWORDS = new Set(['OR']);

/**
 * 求值条件表达式。
 *
 * 语法：`操作数 比较符 操作数`，可用 `AND` / `OR` 连接，`AND` 优先于 `OR`（不支持括号）。
 * 任一侧语法非法、引用未授权变量、缺少取值或类型不匹配时抛 {@link ConditionError}——
 * 宁可阻断推进，也不静默选错分支。
 */
export function evaluateCondition(
  expression: string,
  variables: ConditionVariables,
): boolean {
  const tokens = tokenize(expression);
  if (tokens.length === 0) {
    throw new ConditionError('条件表达式为空');
  }
  return evalNode(parseTokens(tokens, expression), variables);
}

function parseTokens(tokens: Token[], source: string): Node {
  let pos = 0;
  const peek = (): Token | undefined => tokens[pos];
  const isJoiner = (keywords: Set<string>): boolean => {
    const token = peek();
    return token?.kind === 'ident' && keywords.has(token.value.toUpperCase());
  };

  const parseComparison = (): Node => {
    const left = tokens[pos];
    const op = tokens[pos + 1];
    const right = tokens[pos + 2];
    if (!left || left.kind === 'op') throw new ConditionError(`条件表达式语法错误：${source}`);
    if (!op || op.kind !== 'op') throw new ConditionError(`条件表达式语法错误：${source}`);
    if (!right || right.kind === 'op') {
      throw new ConditionError(`条件表达式语法错误：${source}`);
    }
    pos += 3;
    return { kind: 'compare', left, op: op.value, right };
  };

  const parseAnd = (): Node => {
    let node = parseComparison();
    while (isJoiner(AND_KEYWORDS)) {
      pos += 1;
      node = { kind: 'and', left: node, right: parseComparison() };
    }
    return node;
  };

  const parseOr = (): Node => {
    let node = parseAnd();
    while (isJoiner(OR_KEYWORDS)) {
      pos += 1;
      node = { kind: 'or', left: node, right: parseAnd() };
    }
    return node;
  };

  const node = parseOr();
  if (pos < tokens.length) {
    throw new ConditionError(`条件表达式语法错误：${source}`);
  }
  return node;
}

function evalNode(node: Node, variables: ConditionVariables): boolean {
  switch (node.kind) {
    case 'and': {
      // 不短路：两侧都先求值，保证缺变量/类型错误必定暴露，而不是被左侧结果掩盖。
      const left = evalNode(node.left, variables);
      const right = evalNode(node.right, variables);
      return left && right;
    }
    case 'or': {
      const left = evalNode(node.left, variables);
      const right = evalNode(node.right, variables);
      return left || right;
    }
    case 'compare':
      return compare(
        resolveOperand(node.left, variables),
        node.op,
        resolveOperand(node.right, variables),
      );
  }
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = input.indexOf(ch, i + 1);
      if (end === -1) throw new ConditionError(`条件表达式字符串未闭合：${input}`);
      tokens.push({ kind: 'string', value: input.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const twoChar = input.slice(i, i + 2);
    const comparator = COMPARATORS.find((c) => c === twoChar);
    if (comparator) {
      tokens.push({ kind: 'op', value: comparator });
      i += 2;
      continue;
    }
    if (ch === '>' || ch === '<') {
      tokens.push({ kind: 'op', value: ch });
      i += 1;
      continue;
    }
    const rest = input.slice(i);
    const numberMatch = /^\d+(\.\d+)?/.exec(rest);
    if (numberMatch) {
      tokens.push({ kind: 'number', value: Number(numberMatch[0]) });
      i += numberMatch[0].length;
      continue;
    }
    const identMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
    if (identMatch) {
      tokens.push({ kind: 'ident', value: identMatch[0] });
      i += identMatch[0].length;
      continue;
    }
    throw new ConditionError(`条件表达式含无法识别的字符「${ch}」：${input}`);
  }
  return tokens;
}

function resolveOperand(token: Token, variables: ConditionVariables): ConditionValue {
  if (token.kind === 'number' || token.kind === 'string') return token.value;
  const name = token.value;
  if (name === 'true') return true;
  if (name === 'false') return false;
  if (name === 'null') return null;
  if (!ALLOWED_VARIABLES.has(name)) {
    throw new ConditionError(`条件表达式引用了未授权的变量「${name}」`);
  }
  const value = variables[name];
  if (value === undefined) {
    throw new ConditionError(`条件表达式缺少变量取值「${name}」`);
  }
  return value;
}

function compare(left: ConditionValue, op: Comparator, right: ConditionValue): boolean {
  if (typeof left !== typeof right) {
    throw new ConditionError(
      `条件表达式类型不匹配：${JSON.stringify(left)} ${op} ${JSON.stringify(right)}`,
    );
  }
  switch (op) {
    case '>':
      return (left as number) > (right as number);
    case '>=':
      return (left as number) >= (right as number);
    case '<':
      return (left as number) < (right as number);
    case '<=':
      return (left as number) <= (right as number);
    case '==':
      return left === right;
    case '!=':
      return left !== right;
  }
}
