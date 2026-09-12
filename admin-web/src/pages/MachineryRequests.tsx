import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  message,
} from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import {
  createMachineryRequest,
  deleteMachineryRequest,
  listMachineryRequests,
  listProjects,
  updateMachineryRequest,
} from '../api/admin';
import type { MachineryRequest, Project } from '../api/types';

const VEHICLE_TYPES = ['吊机', '运输车辆', '挖机', '高空作业车', '其他'];

/** 机械使用申请台账：施工车辆/机械租赁项目下的用车申请。 */
export default function MachineryRequests() {
  const [items, setItems] = useState<MachineryRequest[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<number | undefined>();
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MachineryRequest | null>(null);
  const [form] = Form.useForm();

  const load = useCallback(async (pid?: number) => {
    setLoading(true);
    try {
      setItems(await listMachineryRequests(pid));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void listProjects().then(setProjects);
  }, []);

  useEffect(() => {
    void load(projectId);
  }, [projectId, load]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    if (projectId) form.setFieldsValue({ projectId });
    setModalOpen(true);
  };

  const openEdit = (r: MachineryRequest) => {
    setEditing(r);
    form.setFieldsValue(r);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    const { projectId: pid, ...rest } = values;
    if (editing) {
      await updateMachineryRequest(editing.id, { projectId: pid, ...rest });
    } else {
      await createMachineryRequest({ projectId: pid, ...rest });
    }
    message.success('已保存');
    setModalOpen(false);
    void load(projectId);
  };

  const handleDelete = async (id: number) => {
    await deleteMachineryRequest(id);
    message.success('已删除');
    void load(projectId);
  };

  const projectOptions = useMemo(
    () => projects.map((p) => ({ value: p.id, label: p.name })),
    [projects],
  );

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '申请项目', dataIndex: 'itemName', ellipsis: true },
    { title: '计划使用时间', dataIndex: 'plannedDate', width: 120 },
    { title: '计划使用时长', dataIndex: 'plannedDuration', width: 110 },
    { title: '车辆型号', dataIndex: 'vehicleModel', width: 110 },
    {
      title: '车辆类型',
      dataIndex: 'vehicleType',
      width: 100,
      render: (v: string) => (v ? <Tag color="blue">{v}</Tag> : '-'),
    },
    { title: '使用用途', dataIndex: 'purpose', ellipsis: true },
    { title: '时长', dataIndex: 'hours', width: 80, align: 'right' as const },
    {
      title: '备注',
      dataIndex: 'remark',
      ellipsis: true,
      render: (v: string | null) => v ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 120,
      render: (_: unknown, record: MachineryRequest) => (
        <Space>
          <a onClick={() => openEdit(record)}>编辑</a>
          <Popconfirm title="确认删除？" onConfirm={() => handleDelete(record.id)}>
            <a style={{ color: 'red' }}>删除</a>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16 }} wrap>
        <Button icon={<ReloadOutlined />} onClick={() => load(projectId)}>
          刷新
        </Button>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          新增申请
        </Button>
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="按项目筛选"
          style={{ width: 280 }}
          options={projectOptions}
          value={projectId}
          onChange={(v) => setProjectId(v)}
        />
      </Space>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={items}
        loading={loading}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title={editing ? '编辑机械使用申请' : '新增机械使用申请'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
        width={640}
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="projectId"
            label="所属项目"
            rules={[{ required: true, message: '请选择项目' }]}
          >
            <Select showSearch optionFilterProp="label" options={projectOptions} />
          </Form.Item>
          <Form.Item
            name="itemName"
            label="申请项目（具体施工事项）"
            rules={[{ required: true, message: '请输入申请项目' }]}
          >
            <Input />
          </Form.Item>
          <Space size="large" wrap>
            <Form.Item
              name="plannedDate"
              label="计划使用时间"
              rules={[
                { required: true, message: '请选择日期' },
                { pattern: /^\d{4}-\d{2}-\d{2}$/, message: '格式 YYYY-MM-DD' },
              ]}
            >
              <Input placeholder="YYYY-MM-DD" style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="plannedDuration" label="计划使用时长">
              <Select
                allowClear
                style={{ width: 140 }}
                options={['半天', '一天', '两天', '三天', '四天', '一周'].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="hours"
              label="时长"
              rules={[{ required: true, message: '请输入时长' }]}
            >
              <InputNumber min={0} step={0.5} style={{ width: 120 }} />
            </Form.Item>
          </Space>
          <Space size="large" wrap>
            <Form.Item
              name="vehicleModel"
              label="车辆型号"
              rules={[{ required: true, message: '请输入车辆型号' }]}
            >
              <Input placeholder="如 25T吊机" style={{ width: 180 }} />
            </Form.Item>
            <Form.Item name="vehicleType" label="车辆类型" initialValue="吊机">
              <Select style={{ width: 160 }} options={VEHICLE_TYPES.map((v) => ({ value: v, label: v }))} />
            </Form.Item>
          </Space>
          <Form.Item name="purpose" label="使用用途">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="remark" label="备注">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
