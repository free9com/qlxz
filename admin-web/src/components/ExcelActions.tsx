import { useState } from 'react';
import { Button, Space, Upload, message } from 'antd';
import { DownloadOutlined, ImportOutlined } from '@ant-design/icons';

interface ExcelActionsProps {
  /** 后端导出端点路径，如 `/admin/users/export` */
  exportUrl: string;
  /** 后端导入端点路径，如 `/admin/users/import`。disableImport 时可不传。 */
  importUrl?: string;
  /** 触发导入后回调，用于重新加载当前表格。 */
  onImported?: () => void;
  /** 按钮文案前缀，默认为空（按钮文案固定为「导出 Excel」「导入 Excel」）。 */
  label?: string;
  /** 是否禁用导入按钮（角色预置表无导入）。 */
  disableImport?: boolean;
}

/**
 * 通用 Excel 导入/导出按钮组。
 * - 导出：浏览器直接 `<a>` 下载 JWT 头部 axios 拿到的 blob。
 * - 导入：Upload 选择 .xlsx 后 POST FormData，成功后提示 + 回调刷新列表。
 */
export default function ExcelActions({
  exportUrl,
  importUrl,
  onImported,
  disableImport,
}: ExcelActionsProps) {
  const [downloading, setDownloading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const handleExport = async () => {
    setDownloading(true);
    try {
      const token = localStorage.getItem('qlxz_admin_token');
      const resp = await fetch(exportUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(text || `导出失败 ${resp.status}`);
      }
      const blob = await resp.blob();
      const disposition = resp.headers.get('Content-Disposition') ?? '';
      const filename = parseFilename(disposition) ?? 'export.xlsx';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
      message.success('已导出');
    } catch (e) {
      message.error(e instanceof Error ? e.message : '导出失败');
    } finally {
      setDownloading(false);
    }
  };

  const uploadProps = {
    accept: '.xlsx',
    showUploadList: false,
    beforeUpload: async (file: File) => {
      if (!importUrl) {
        message.error('导入功能未启用');
        return false;
      }
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append('file', file);
        const token = localStorage.getItem('qlxz_admin_token');
        const resp = await fetch(importUrl, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok) {
          throw new Error(formatError(data) || `导入失败 ${resp.status}`);
        }
        const created = data?.created ?? 0;
        const updated = data?.updated ?? 0;
        const skipped = data?.skipped ?? 0;
        const errorCount: number = Array.isArray(data?.errors) ? data.errors.length : 0;
        message.success(
          `导入完成：新建 ${created}，更新 ${updated}，跳过 ${skipped}，失败 ${errorCount}`,
        );
        onImported?.();
      } catch (e) {
        message.error(e instanceof Error ? e.message : '导入失败');
      } finally {
        setUploading(false);
      }
      return false; // 阻止 antd 自动上传
    },
  };

  return (
    <Space>
      <Button icon={<DownloadOutlined />} loading={downloading} onClick={handleExport}>
        导出 Excel
      </Button>
      {!disableImport && (
        <Upload {...uploadProps}>
          <Button icon={<ImportOutlined />} loading={uploading}>
            导入 Excel
          </Button>
        </Upload>
      )}
    </Space>
  );
}

function parseFilename(disposition: string): string | null {
  // 示例：`attachment; filename="users.xlsx"` 或 `attachment; filename*=UTF-8''...`
  const m1 = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^;"']+)["']?/i);
  if (m1 && m1[1]) {
    try {
      return decodeURIComponent(m1[1]);
    } catch {
      return m1[1];
    }
  }
  return null;
}

function formatError(data: unknown): string {
  if (!data) return '';
  if (typeof data === 'string') return data;
  const obj = data as { message?: string | string[] };
  if (Array.isArray(obj.message)) return obj.message.join('；');
  return obj.message ?? '';
}
