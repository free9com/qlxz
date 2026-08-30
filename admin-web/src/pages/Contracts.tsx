import { useCallback, useEffect, useState } from 'react';
import { Button, DatePicker, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Table, Tag, message } from 'antd';
import { PaperClipOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { createContract, deleteContract, listContracts, updateContract } from '../api/admin';
import type { Contract, ContractType } from '../api/types';
import ContractAttachmentsModal from '../components/ContractAttachmentsModal';

const DATE_FORMAT = 'YYYY-MM-DD';

/** 合同类型下拉选项。 */
const TYPE_OPTIONS = [
  { value: 'CONTRACT', label: '合同' },
  { value: 'PURCHASE', label: '采购' },
];

const TYPE_LABELS: Record<ContractType, string> = {
  CONTRACT: '合同',
  PURCHASE: '采购',
};

const TYPE_COLORS: Record<ContractType, string> = {
  CONTRACT: 'blue',
  PURCHASE: 'orange',
};

/** 'YYYY-MM-DD' → dayjs；空值返回 null。 */
function parseDate(v: string | null | undefined): dayjs.Dayjs | null {
  return v ? dayjs(v) : null;
}

/** 列表单元格显示；空值显示 '-'. */
function fmtDate(v: string | null | undefined): string {
  return v ?? '-';
}

export default function Contracts() {
  const [items, setItems] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Contract | null>(null);
  const [form] = Form.useForm();
  /** 正在管理附件的合同；非 null 时展示附件弹窗。 */
  const [attachmentFor, setAttachmentFor] = useState<Contract | null>(null);
  /** contractId → 附件数量（列表角标，打开弹窗或上传后刷新）。 */
  const [attachmentCounts, setAttachmentCounts] = useState<Record<number, number>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listContracts();
      setItems(list);
      setAttachmentCounts(
        Object.fromEntries(list.map((c) => [c.id, c.attachmentCount ?? 0])),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ type: 'CONTRACT' });
    setModalOpen(true);
  };

  const openEdit = (c: Contract) => {
    setEditing(c);
    form.setFieldsValue({
      contractNo: c.contractNo,
      name: c.name,
      type: c.type ?? 'CONTRACT',
      partyA: c.partyA,
      partyB: c.partyB,
      amount: c.amount != null ? Number(c.amount) : null,
      signDate: parseDate(c.signDate),
      startDate: parseDate(c.startDate),
      endDate: parseDate(c.endDate),
      description: c.description,
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    const payload = {
      contractNo: values.contractNo,
      name: values.name,
      type: values.type,
      partyA: values.partyA,
      partyB: values.partyB,
      amount: values.amount != null ? String(values.amount) : undefined,
      signDate: values.signDate ? values.signDate.format(DATE_FORMAT) : undefined,
      startDate: values.startDate ? values.startDate.format(DATE_FORMAT) : undefined,
      endDate: values.endDate ? values.endDate.format(DATE_FORMAT) : undefined,
      description: values.description,
    };
    if (editing) {
      await updateContract(editing.id, payload);
    } else {
      await createContract(payload);
    }
    message.success('已保存');
    setModalOpen(false);
    void load();
  };

  const handleDelete = async (id: number) => {
    await deleteContract(id);
    message.success('已删除');
    void load();
  };

  /** 附件数量变化回写列表角标。 */
  const handleAttachmentCountChanged = useCallback((contractId: number, count: number) => {
    setAttachmentCounts((prev) =>
      prev[contractId] === count ? prev : { ...prev, [contractId]: count },
    );
  }, []);

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '合同编号', dataIndex: 'contractNo', width: 130 },
    { title: '合同名称', dataIndex: 'name' },
    {
      title: '类型',
      dataIndex: 'type',
      width: 80,
      render: (v: ContractType | null | undefined) =>
        v ? <Tag color={TYPE_COLORS[v]}>{TYPE_LABELS[v]}</Tag> : '-',
    },
    { title: '甲方', dataIndex: 'partyA', render: fmtDate },
    { title: '乙方', dataIndex: 'partyB', render: fmtDate },
    {
      title: '合同金额（元）',
      dataIndex: 'amount',
      width: 130,
      render: (v: string | null) =>
        v != null ? Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2 }) : '-',
    },
    { title: '签订日期', dataIndex: 'signDate', width: 110, render: fmtDate },
    { title: '开始日期', dataIndex: 'startDate', width: 110, render: fmtDate },
    { title: '结束日期', dataIndex: 'endDate', width: 110, render: fmtDate },
    {
      title: '附件',
      key: 'attachments',
      width: 70,
      render: (_: unknown, record: Contract) => {
        const count = attachmentCounts[record.id] ?? 0;
        return count > 0 ? <Tag color="blue">{count}</Tag> : <span>-</span>;
      },
    },
    {
      title: '操作',
      key: 'action',
      width: 160,
      render: (_: unknown, record: Contract) => (
        <Space size="small">
          <a onClick={() => openEdit(record)}>编辑</a>
          <a onClick={() => setAttachmentFor(record)}>
            <PaperClipOutlined /> 附件
          </a>
          <Popconfirm title="确认删除？" onConfirm={() => handleDelete(record.id)}>
            <a style={{ color: 'red' }}>删除</a>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ReloadOutlined />} onClick={load}>
          刷新
        </Button>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          新增合同
        </Button>
      </Space>
      <Table rowKey="id" columns={columns} dataSource={items} loading={loading} pagination={{ pageSize: 20 }} />

      <Modal
        title={editing ? '编辑合同' : '新增合同'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
        width={560}
      >
        <Form form={form} layout="vertical">
          <Space size="large" style={{ width: '100%' }}>
            <Form.Item
              name="contractNo"
              label="合同编号"
              style={{ marginBottom: 0, width: 220 }}
              rules={[{ required: true, message: '请输入合同编号' }]}
            >
              <Input placeholder="如 HT-2026-001" />
            </Form.Item>
            <Form.Item
              name="name"
              label="合同名称"
              style={{ marginBottom: 0, flex: 1 }}
              rules={[{ required: true, message: '请输入合同名称' }]}
            >
              <Input />
            </Form.Item>
          </Space>
          <div style={{ height: 16 }} />
          <Form.Item
            name="type"
            label="类型"
            style={{ width: 160 }}
            rules={[{ required: true, message: '请选择类型' }]}
          >
            <Select placeholder="选择合同或采购" options={TYPE_OPTIONS} />
          </Form.Item>
          <Space size="large" style={{ width: '100%' }}>
            <Form.Item name="partyA" label="甲方" style={{ marginBottom: 0, width: 240 }}>
              <Input placeholder="甲方（业主）" />
            </Form.Item>
            <Form.Item name="partyB" label="乙方" style={{ marginBottom: 0, width: 240 }}>
              <Input placeholder="乙方（外协）" />
            </Form.Item>
          </Space>
          <div style={{ height: 16 }} />
          <Form.Item name="amount" label="合同金额（元）">
            <InputNumber min={0} precision={2} style={{ width: '100%' }} placeholder="请输入合同金额" />
          </Form.Item>
          <Space size="large" style={{ width: '100%' }}>
            <Form.Item name="signDate" label="签订日期" style={{ marginBottom: 0 }}>
              <DatePicker format={DATE_FORMAT} />
            </Form.Item>
            <Form.Item name="startDate" label="开始日期" style={{ marginBottom: 0 }}>
              <DatePicker format={DATE_FORMAT} />
            </Form.Item>
            <Form.Item name="endDate" label="结束日期" style={{ marginBottom: 0 }}>
              <DatePicker format={DATE_FORMAT} />
            </Form.Item>
          </Space>
          <div style={{ height: 16 }} />
          <Form.Item name="description" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      {attachmentFor && (
        <ContractAttachmentsModal
          contract={attachmentFor}
          onClose={() => setAttachmentFor(null)}
          onChanged={handleAttachmentCountChanged}
        />
      )}
    </div>
  );
}
