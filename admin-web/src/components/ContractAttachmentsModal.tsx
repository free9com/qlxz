import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button,
  Empty,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Upload,
  message,
} from 'antd';
import { DeleteOutlined, DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import {
  deleteContractAttachment,
  downloadContractAttachmentUrl,
  listContractAttachments,
  uploadContractAttachment,
} from '../api/admin';
import type { Contract, ContractAttachment } from '../api/types';

/** 允许上传的扩展名，与后端白名单保持一致。 */
const ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.bmp,.gif,.webp,.txt,.csv,.zip,.rar,.7z';

/** 单文件大小上限（与后端 file-limits 的 MAX_IMAGE_BYTES 一致）。 */
const MAX_BYTES = 10 * 1024 * 1024;

/** 字节数 → 人类可读（1024 进制）。 */
function fmtSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** ISO 时间 → 本地可读字符串。 */
function fmtTime(v: string): string {
  return new Date(v).toLocaleString('zh-CN');
}

interface ContractAttachmentsModalProps {
  /** 当前管理的合同；为 null 时关闭。 */
  contract: Contract | null;
  /** 关闭弹窗。 */
  onClose: () => void;
  /** 附件数量变化（供列表刷新角标）。 */
  onChanged?: (contractId: number, count: number) => void;
}

/**
 * 合同附件管理：拖拽上传 + 附件列表（下载/删除）。
 * 合同须先保存（有 id）才能挂附件，因此入口在合同列表行而非新增表单。
 */
export default function ContractAttachmentsModal({
  contract,
  onClose,
  onChanged,
}: ContractAttachmentsModalProps) {
  const [items, setItems] = useState<ContractAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const contractId = contract?.id ?? null;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  const load = useCallback(async () => {
    if (contractId == null) return;
    setLoading(true);
    try {
      const list = await listContractAttachments(contractId);
      setItems(list);
      onChangedRef.current?.(contractId, list.length);
    } finally {
      setLoading(false);
    }
  }, [contractId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 串行上传队列中的文件（beforeUpload 同步触发，需排队避免并发写库）。 */
  const drainQueue = useCallback(
    async (queue: File[]) => {
      if (contractId == null || queue.length === 0) return;
      setUploading(true);
      try {
        for (const file of queue) {
          try {
            await uploadContractAttachment(contractId, file);
          } catch {
            // axios 拦截器已统一提示错误，继续上传其余文件。
          }
        }
        await load();
      } finally {
        setUploading(false);
      }
    },
    [contractId, load],
  );

  /** 已入队待上传的文件（本次 beforeUpload 批次）。 */
  const pendingRef = useRef<File[]>([]);

  const beforeUpload = (file: File) => {
    // 先在前端拦一道，避免把超限文件整个传上去再被后端拒绝。
    if (file.size > MAX_BYTES) {
      message.error(`${file.name} 超过 10MB，无法上传`);
      return false;
    }
    pendingRef.current.push(file);
    // 同一批选择的文件会在同一 tick 内连续触发，延后一拍统一上传。
    setTimeout(() => {
      const batch = pendingRef.current;
      pendingRef.current = [];
      void drainQueue(batch);
    }, 0);
    return false; // 阻止 antd 自动上传
  };

  const handleDownload = async (attachment: ContractAttachment) => {
    const url = await downloadContractAttachmentUrl(attachment.id);
    const a = document.createElement('a');
    a.href = url;
    a.download = attachment.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (attachment: ContractAttachment) => {
    await deleteContractAttachment(attachment.id);
    message.success('已删除');
    void load();
  };

  const columns = [
    {
      title: '文件名',
      dataIndex: 'fileName',
      ellipsis: true,
      render: (v: string) => (
        <Space size={4}>
          <span>{v}</span>
          {/\.(jpe?g|png|bmp|gif|webp)$/i.test(v) && <Tag color="blue">图片</Tag>}
          {/\.pdf$/i.test(v) && <Tag color="red">PDF</Tag>}
        </Space>
      ),
    },
    {
      title: '大小',
      dataIndex: 'fileSize',
      width: 100,
      render: (v: number) => fmtSize(v),
    },
    {
      title: '上传时间',
      dataIndex: 'createdAt',
      width: 170,
      render: (v: string) => fmtTime(v),
    },
    {
      title: '操作',
      key: 'action',
      width: 110,
      render: (_: unknown, record: ContractAttachment) => (
        <Space size="small">
          <a onClick={() => void handleDownload(record)}>
            <DownloadOutlined /> 下载
          </a>
          <Popconfirm title="确认删除该附件？" onConfirm={() => handleDelete(record)}>
            <a style={{ color: 'red' }}>
              <DeleteOutlined /> 删除
            </a>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <Modal
      title={contract ? `合同附件 - ${contract.name}（${contract.contractNo}）` : '合同附件'}
      open={contract != null}
      onCancel={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
      destroyOnClose
      width={720}
    >
      <Upload.Dragger
        accept={ACCEPT}
        multiple
        showUploadList={false}
        beforeUpload={beforeUpload}
        style={{ marginBottom: 16 }}
      >
        <p className="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p className="ant-upload-text">点击或拖拽文件到此上传</p>
        <p className="ant-upload-hint">
          支持 PDF、Word、Excel、图片、压缩包等，单个文件不超过 10MB
        </p>
      </Upload.Dragger>

      <div style={{ height: 16 }} />

      {items.length > 0 ? (
        <Table
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={items}
          loading={loading || uploading}
          pagination={false}
        />
      ) : (
        <Empty description={loading || uploading ? '加载中…' : '暂无附件'} />
      )}
    </Modal>
  );
}
