import {
  normalizeKey,
  pickByHeader,
  rowsFromWorkbook,
  workbookFromRows,
} from './excel.util';

interface DemoRow {
  id: number;
  name: string;
  enabled: boolean;
}

describe('excel.util', () => {
  const cols = [
    { header: 'ID', key: 'id', width: 8 },
    { header: '姓名', key: 'name', width: 12 },
    { header: '启用', key: 'enabled', format: (r: DemoRow) => (r.enabled ? '是' : '否') },
  ];

  it('行 → 工作簿 → 行 往返一致', () => {
    const rows: DemoRow[] = [
      { id: 1, name: '张三', enabled: true },
      { id: 2, name: '李四', enabled: false },
    ];
    const buf = workbookFromRows(rows, cols, '测试');
    const back = rowsFromWorkbook(buf);
    expect(back).toHaveLength(2);
    // 表头是字符串原值；读取按表头名取
    expect(back[0]).toMatchObject({ ID: 1, 姓名: '张三', 启用: '是' });
    expect(back[1]).toMatchObject({ ID: 2, 姓名: '李四', 启用: '否' });
  });

  it('normalizeKey 去除空格并小写', () => {
    expect(normalizeKey('  HELLO ')).toBe('hello');
  });

  it('pickByHeader 按规范化表头名取值', () => {
    expect(pickByHeader({ '  姓名 ': '张三', other: 'x' }, '姓名')).toBe('张三');
    expect(pickByHeader({ '姓名': '李四' }, '姓名')).toBe('李四');
    expect(pickByHeader({ '姓名': '' }, '姓名')).toBeUndefined();
    expect(pickByHeader({}, '姓名')).toBeUndefined();
  });
});
