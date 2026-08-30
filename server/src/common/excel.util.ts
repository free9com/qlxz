import * as XLSX from 'xlsx';

const { utils, write } = XLSX;

/** Excel 列定义（header=中文表头，key=数据字段，width=列宽，可选）。 */
export interface ExcelColumn<T> {
  header: string;
  key: keyof T | string;
  width?: number;
  /** 将数据行单元格值序列化为字符串（默认返回 v 本身）。 */
  format?: (row: T) => unknown;
}

/** 通用工具：表头行+数据行 → Sheet → 工作簿 → Buffer。 */
export function workbookFromRows<T>(
  rows: T[],
  columns: ExcelColumn<T>[],
  sheetName = 'Sheet1',
): Buffer {
  const wb = utils.book_new();
  const aoa: unknown[][] = [];
  // 表头。
  aoa.push(columns.map((c) => c.header));
  // 数据行。
  for (const row of rows) {
    aoa.push(
      columns.map((c) => {
        const v = c.format ? c.format(row) : (row as Record<string, unknown>)[c.key as string];
        return v == null ? '' : v;
      }),
    );
  }
  const ws = utils.aoa_to_sheet(aoa);
  // 列表头列宽。
  ws['!cols'] = columns.map((c) => ({ wch: c.width ?? 16 }));
  utils.book_append_sheet(wb, ws, sheetName);
  const buf = write(wb, { type: 'buffer', bookType: 'xlsx' });
  return buf as Buffer;
}

/**
 * 从 .xlsx Buffer 中读取首张工作表为对象数组。
 * 约定：第一行为表头（与 ExcelColumn.header 一致；不区分大小写、忽略首尾空白）。
 * 返回 Map<表头, 单元格值>[]，调用方自行根据表头取值。
 */
export function rowsFromWorkbook(buf: Buffer): Record<string, unknown>[] {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const ws = wb.Sheets[firstSheetName];
  // defval: 空单元格返回 ''；raw: 保留原始值（不去格式化），方便数字/日期处理。
  return utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: '',
    raw: true,
  });
}

/**
 * 规范化表头键：去除首尾空白、转小写。
 * sheet_to_json 的 header 即原始首行文本，做同样规范化以便 lookup。
 */
export function normalizeKey(k: string): string {
  return k.trim().toLowerCase();
}

/** 从行对象中按规范化表头取值，容错：键不存在返回 undefined。 */
export function pickByHeader(
  row: Record<string, unknown>,
  header: string,
): unknown {
  const target = normalizeKey(header);
  for (const k of Object.keys(row)) {
    if (normalizeKey(k) === target) {
      const v = row[k];
      return v == null || v === '' ? undefined : v;
    }
  }
  return undefined;
}
