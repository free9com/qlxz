import { useCallback, useEffect, useState } from 'react';
import { AutoComplete, Button, DatePicker, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Table, Tag, message } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  createContract,
  createProject,
  deleteProject,
  listContractors,
  listContracts,
  listProjects,
  listUsers,
  updateProject,
} from '../api/admin';
import type { AdminUser, Contract, Contractor, Project, ProjectStatus } from '../api/types';
import ExcelActions from '../components/ExcelActions';

const STATUS_LABELS: Record<ProjectStatus, string> = {
  planning: '规划',
  ongoing: '进行中',
  completed: '已完成',
  suspended: '已暂停',
};

const STATUS_COLORS: Record<ProjectStatus, string> = {
  planning: 'default',
  ongoing: 'processing',
  completed: 'success',
  suspended: 'warning',
};

const DATE_FORMAT = 'YYYY-MM-DD';

/** dayjs → 'YYYY-MM-DD' 或 null。 */
function fmtDate(v: string | null): string {
  return v ?? '-';
}

export default function Projects() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Project[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [contractForm] = Form.useForm();
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [projectList, userList, contractorList, contractList] = await Promise.all([
        listProjects(),
        listUsers(),
        listContractors(),
        listContracts(),
      ]);
      setItems(projectList);
      setUsers(userList);
      setContractors(contractorList);
      setContracts(contractList);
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
    setModalOpen(true);
  };

  const openEdit = (p: Project) => {
    setEditing(p);
    form.setFieldsValue({
      name: p.name,
      description: p.description,
      startDate: p.startDate ? dayjs(p.startDate) : null,
      endDate: p.endDate ? dayjs(p.endDate) : null,
      status: p.status,
      managerId: p.managerId ?? undefined,
      contractedCompanyId: p.contractedCompanyId ?? undefined,
      clientCompanyId: p.clientCompanyId ?? undefined,
      contractId: p.contractId ?? undefined,
      contractAmount: p.contractAmount != null ? Number(p.contractAmount) : null,
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        name: values.name,
        description: values.description,
        startDate: values.startDate ? values.startDate.format(DATE_FORMAT) : undefined,
        endDate: values.endDate ? values.endDate.format(DATE_FORMAT) : undefined,
        status: values.status,
        managerId: values.managerId,
        contractedCompanyId: values.contractedCompanyId,
        clientCompanyId: values.clientCompanyId,
        contractId: values.contractId,
        contractAmount: values.contractAmount != null ? String(values.contractAmount) : undefined,
      };
      if (editing) {
        await updateProject(editing.id, payload);
      } else {
        await createProject(payload);
      }
      message.success('已保存');
      setModalOpen(false);
      void load();
    } catch (error) {
      // 非表单校验错误（如后端 5xx/4xx）给出明确提示，避免点击确定后"没反应".
      if (error instanceof Error && !error.message?.includes('validateFields')) {
        message.error(error.message || '保存失败，请稍后重试');
      }
    }
  };

  const handleCreateContract = async () => {
    const values = await contractForm.validateFields();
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
    const created = await createContract(payload);
    message.success('合同已创建');
    setContractModalOpen(false);
    contractForm.resetFields();
    // 刷新合同列表并让新合同成为当前项目的关联合同。
    const contractList = await listContracts();
    setContracts(contractList);
    form.setFieldsValue({ contractId: created.id });
  };

  const handleDelete = async (id: number) => {
    await deleteProject(id);
    message.success('已删除');
    void load();
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '项目名称', dataIndex: 'name' },
    { title: '描述', dataIndex: 'description' },
    { title: '开始日期', dataIndex: 'startDate', width: 120, render: fmtDate },
    { title: '结束日期', dataIndex: 'endDate', width: 120, render: fmtDate },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (v: ProjectStatus) => <Tag color={STATUS_COLORS[v]}>{STATUS_LABELS[v]}</Tag>,
    },
    { title: '经办人', dataIndex: 'managerName', width: 100, render: (v: string | null) => v ?? '-' },
    { title: '乙方公司', dataIndex: 'contractedCompanyName', width: 140, render: (v: string | null) => v ?? '-' },
    { title: '甲方公司', dataIndex: 'clientCompanyName', width: 140, render: (v: string | null) => v ?? '-' },
    { title: '合同', dataIndex: 'contractName', width: 160, render: (v: string | null) => v ?? '-' },
    {
      title: '项目金额',
      dataIndex: 'contractAmount',
      width: 120,
      render: (v: string | null) => (v != null ? Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2 }) : '-'),
    },
    {
      title: '群',
      dataIndex: 'groupId',
      width: 80,
      render: (v: number | null) => (v ? <Tag color="blue">群 #{v}</Tag> : '-'),
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: Project) => (
        <Space>
          <a onClick={() => navigate(`/group-members?groupId=${record.groupId}`)}>群成员</a>
          <a onClick={() => openEdit(record)}>编辑</a>
          <Popconfirm title="确认删除？将连带删除项目群" onConfirm={() => handleDelete(record.id)}>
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
          新增项目
        </Button>
        <ExcelActions
          exportUrl="/admin/projects/export"
          importUrl="/admin/projects/import"
          onImported={load}
        />
      </Space>
      <Table rowKey="id" columns={columns} dataSource={items} loading={loading} pagination={{ pageSize: 20 }} />

      <Modal
        title={editing ? '编辑项目' : '新增项目'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="项目名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Space size="large" style={{ width: '100%' }}>
            <Form.Item name="startDate" label="开始日期" style={{ marginBottom: 0 }}>
              <DatePicker format={DATE_FORMAT} />
            </Form.Item>
            <Form.Item name="endDate" label="结束日期" style={{ marginBottom: 0 }}>
              <DatePicker format={DATE_FORMAT} />
            </Form.Item>
            <Form.Item name="status" label="状态" style={{ marginBottom: 0 }} initialValue="planning">
              <Select
                options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
                style={{ width: 120 }}
              />
            </Form.Item>
          </Space>
          <div style={{ height: 16 }} />
          <Form.Item name="managerId" label="经办人">
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder="选择经办人"
              options={users.map((u) => ({ value: u.id, label: `${u.name}${u.phone ? ` (${u.phone})` : ''}` }))}
            />
          </Form.Item>
          <Form.Item name="contractedCompanyId" label="乙方公司（外协）">
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder="选择乙方公司"
              options={contractors.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
          <Form.Item name="clientCompanyId" label="甲方公司（业主）">
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              placeholder="选择甲方公司"
              options={contractors.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
          <Form.Item name="contractId" label="关联合同（一个合同可挂多个项目）">
            <Space.Compact style={{ width: '100%' }}>
              <Select
                showSearch
                allowClear
                optionFilterProp="label"
                placeholder="选择关联合同"
                style={{ flex: 1 }}
                options={contracts.map((c) => ({
                  value: c.id,
                  label: `[${c.type === 'PURCHASE' ? '采购' : '合同'}] ${c.contractNo} ${c.name}`,
                }))}
              />
              <Button onClick={() => setContractModalOpen(true)}>新建合同</Button>
            </Space.Compact>
          </Form.Item>
          <Form.Item name="contractAmount" label="项目金额（元）">
            <InputNumber
              min={0}
              precision={2}
              style={{ width: '100%' }}
              placeholder="请输入项目金额"
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="新建合同"
        open={contractModalOpen}
        onOk={handleCreateContract}
        onCancel={() => setContractModalOpen(false)}
        destroyOnClose
      >
        <Form form={contractForm} layout="vertical">
          <Form.Item name="contractNo" label="合同编号" rules={[{ required: true, message: '请输入合同编号' }]}>
            <Input placeholder="如 HT-2026-001" />
          </Form.Item>
          <Form.Item name="name" label="合同名称" rules={[{ required: true, message: '请输入合同名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="type"
            label="类型"
            style={{ width: 160 }}
            initialValue="CONTRACT"
            rules={[{ required: true, message: '请选择类型' }]}
          >
            <Select
              placeholder="选择合同或采购"
              options={[
                { value: 'CONTRACT', label: '合同' },
                { value: 'PURCHASE', label: '采购' },
              ]}
            />
          </Form.Item>
          <Space size="large" style={{ width: '100%' }}>
            <Form.Item name="partyA" label="甲方" style={{ marginBottom: 0, width: 220 }}>
              <AutoComplete
                placeholder="甲方（业主）"
                options={contractors.filter((c) => c.side === 'PARTY_A').map((c) => ({ value: c.name }))}
                filterOption={(input, option) => option?.value?.toLowerCase().includes(input.toLowerCase()) ?? false}
                allowClear
              />
            </Form.Item>
            <Form.Item name="partyB" label="乙方" style={{ marginBottom: 0, width: 220 }}>
              <AutoComplete
                placeholder="乙方（外协）"
                options={contractors.filter((c) => c.side === 'PARTY_B').map((c) => ({ value: c.name }))}
                filterOption={(input, option) => option?.value?.toLowerCase().includes(input.toLowerCase()) ?? false}
                allowClear
              />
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
    </div>
  );
}
