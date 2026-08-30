import { formatError } from './error-format';

describe('formatError', () => {
  it('统一错误输出为 code/message 结构', () => {
    expect(formatError('UNAUTHORIZED', '未授权')).toEqual({
      code: 'UNAUTHORIZED',
      message: '未授权',
    });
  });

  it('不带 code 时默认为 INTERNAL', () => {
    expect(formatError(undefined, '出错了')).toEqual({
      code: 'INTERNAL',
      message: '出错了',
    });
  });
});
