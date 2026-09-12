import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Form, Input, Select, Space, Table, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { listTasks, listProjects } from '../api/admin';
import type { Project, Task, TaskStatus, TaskType } from '../api/types';
import {
  TASK_STATUS_COLORS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
} from '../constants';
import ExcelActions from '../components/ExcelActions';

interface TaskFilters {
  projectId?: number;
  type?: TaskType;
  status?: TaskStatus;
  isFree?: boolean;
  orderNo?: string;
}

export default function Tasks() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm();

  // 筛选条件以 URL 为准（如 /tasks?projectId=3 从项目页"工单"进入）。
  const query = searchParams.toString();
  const filters = useMemo<TaskFilters>(() => {
    const p = new URLSearchParams(query);
    const projectId = p.get('projectId');
    const type = p.get('type');
    const status = p.get('status');
    const isFree = p.get('isFree');
    return {
      projectId: projectId ? Number(projectId) : undefined,
      type: type ? (Number(type) as TaskType) : undefined,
      status: (status as TaskStatus | null) ?? undefined,
      isFree: isFree == null ? undefined : isFree === 'true',
      orderNo: p.get('orderNo') || undefined,
    };
  }, [query]);

  const applyFilters = (values: Record<string, unknown>) => {
    const next: Record<string, string> = {};
    if (values.orderNo) next.orderNo = String(values.orderNo);
    if (values.projectId != null) next.projectId = String(values.projectId);
    if (values.type != null) next.type = String(values.type);
    if (values.status) next.status = String(values.status);
    if (values.isFree != null) next.isFree = String(values.isFree);
    setSearchParams(next, { replace: true });
  };

  const resetFilters = () => {
    form.resetFields();
    setSearchParams({}, { replace: true });
  };

  // URL 变化时同步回表单（同路由切换 query 不会重挂载组件）。
  useEffect(() => {
    form.setFieldsValue(filters);
  }, [filters, form]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [taskList, projectList] = await Promise.all([listTasks(filters), listProjects()]);
      setTasks(taskList);
      setProjects(projectList);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns = [
    { title: '编号', dataIndex: 'orderNo', render: (v: string) => v || '-' },
    {
      title: '类型',
      dataIndex: 'type',
      width: 120,
      render: (v: number) => <Tag color="blue">{TASK_TYPE_LABELS[v]}</Tag>,
    },
    { title: '任务名称', dataIndex: 'taskName', render: (v: string) => v || '-' },
    { title: '项目', dataIndex: 'projectId', render: (v: number) => projects.find((p) => p.id === v)?.name ?? `#${v}` },
    {
      title: '状态',
      dataIndex: 'status',
      width: 120,
      render: (v: string) => <Tag color={TASK_STATUS_COLORS[v]}>{TASK_STATUS_LABELS[v]}</Tag>,
    },
    {
      title: '金额估算',
      dataIndex: 'amountEstimate',
      width: 120,
      render: (v: string | null) => (v ? `¥${v}` : '-'),
    },
    {
      title: '是否免费工单',
      dataIndex: 'isFree',
      width: 120,
      render: (v: boolean) =>
        v ? <Tag color="green">免费</Tag> : <Tag color="orange">付费</Tag>,
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      width: 180,
      render: (v: string) => new Date(v).toLocaleString('zh-CN'),
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: Task) => (
        <a onClick={() => navigate(`/tasks/${record.id}`)}>详情</a>
      ),
    },
  ];

  return (
    <div>
      <Form form={form} layout="inline" style={{ marginBottom: 16 }} initialValues={filters} onFinish={applyFilters}>
        <Form.Item name="orderNo">
          <Input placeholder="单据编号" allowClear style={{ width: 160 }} />
        </Form.Item>
        <Form.Item name="projectId">
          <Select
            placeholder="项目"
            allowClear
            style={{ width: 180 }}
            options={projects.map((p) => ({ value: p.id, label: p.name }))}
          />
        </Form.Item>
        <Form.Item name="type">
          <Select
            placeholder="类型"
            allowClear
            style={{ width: 140 }}
            options={Object.entries(TASK_TYPE_LABELS).map(([v, l]) => ({ value: Number(v), label: l }))}
          />
        </Form.Item>
        <Form.Item name="status">
          <Select
            placeholder="状态"
            allowClear
            style={{ width: 140 }}
            options={Object.entries(TASK_STATUS_LABELS).map(([v, l]) => ({ value: v, label: l }))}
          />
        </Form.Item>
        <Form.Item name="isFree">
          <Select
            placeholder="是否免费"
            allowClear
            style={{ width: 130 }}
            options={[
              { value: true, label: '免费工单' },
              { value: false, label: '付费工单' },
            ]}
          />
        </Form.Item>
        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit">
              查询
            </Button>
            <Button icon={<ReloadOutlined />} onClick={resetFilters}>
              重置
            </Button>
            <ExcelActions
              exportUrl={`/admin/tasks/export?${new URLSearchParams(
                Object.entries(filters).filter(([, v]) => v !== undefined && v !== '') as [string, string][],
              ).toString()}`}
              disableImport
            />
          </Space>
        </Form.Item>
      </Form>

      <Table rowKey="id" columns={columns} dataSource={tasks} loading={loading} pagination={{ pageSize: 20 }} />
    </div>
  );
}
