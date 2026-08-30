import { useCallback, useEffect, useState } from 'react';
import { Button, Form, Input, Select, Space, Table, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { listTasks, listProjects } from '../api/admin';
import type { Project, Task, TaskStatus, TaskType } from '../api/types';
import {
  TASK_STATUS_COLORS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
} from '../constants';
import ExcelActions from '../components/ExcelActions';

export default function Tasks() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<{
    projectId?: number;
    type?: TaskType;
    status?: TaskStatus;
    orderNo?: string;
  }>({});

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
      <Form layout="inline" style={{ marginBottom: 16 }} onFinish={(v) => setFilters({ ...v } as typeof filters)}>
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
        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit">
              查询
            </Button>
            <Button icon={<ReloadOutlined />} onClick={() => setFilters({})}>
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
