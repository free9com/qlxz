import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  message,
} from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import {
  createTemplate,
  generateManualTask,
  listProjects,
  listTemplates,
} from '../api/admin';
import type { Project, ScheduledTemplate } from '../api/types';
import { CYCLE_LABELS } from '../constants';
import ExcelActions from '../components/ExcelActions';

export default function ScheduledTemplates() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [templates, setTemplates] = useState<ScheduledTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [templateModal, setTemplateModal] = useState(false);
  const [manualModal, setManualModal] = useState(false);
  const [templateForm] = Form.useForm();
  const [manualForm] = Form.useForm();

  const loadProjects = useCallback(async () => {
    const list = await listProjects();
    setProjects(list);
    if (!selectedProjectId && list.length > 0) {
      setSelectedProjectId(list[0].id);
    }
  }, [selectedProjectId]);

  const loadTemplates = useCallback(async () => {
    if (!selectedProjectId) return;
    setLoading(true);
    try {
      setTemplates(await listTemplates(selectedProjectId));
    } finally {
      setLoading(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const handleCreateTemplate = async () => {
    const values = await templateForm.validateFields();
    if (!selectedProjectId) return;
    try {
      await createTemplate({
        projectId: selectedProjectId,
        name: values.name,
        cycle: values.cycle,
        enabled: values.enabled ?? true,
        payload: {
          taskName: values.taskName,
          taskCategory: values.taskCategory ?? '',
          taskContent: values.taskContent ?? '',
        },
      });
      message.success('已创建模板');
      setTemplateModal(false);
      templateForm.resetFields();
      void loadTemplates();
    } catch {
      // 拦截器已提示。
    }
  };

  const handleManualGenerate = async () => {
    const values = await manualForm.validateFields();
    if (!selectedProjectId) return;
    try {
      await generateManualTask({
        projectId: selectedProjectId,
        taskName: values.taskName,
        taskCategory: values.taskCategory ?? '',
        taskContent: values.taskContent ?? '',
      });
      message.success('已生成免费工单（待维修班长确认）');
      setManualModal(false);
      manualForm.resetFields();
    } catch {
      // 拦截器已提示。
    }
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '模板名称', dataIndex: 'name' },
    {
      title: '周期',
      dataIndex: 'cycle',
      width: 100,
      render: (v: string) => <Tag color="purple">{CYCLE_LABELS[v] ?? v}</Tag>,
    },
    {
      title: '启用',
      dataIndex: 'enabled',
      width: 80,
      render: (v: boolean) => (v ? <Tag color="green">启用</Tag> : <Tag>停用</Tag>),
    },
    {
      title: '上次生成',
      dataIndex: 'lastGeneratedAt',
      render: (v: string | null) => (v ? new Date(v).toLocaleString('zh-CN') : '尚未生成'),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Select
          style={{ width: 240 }}
          placeholder="选择项目"
          value={selectedProjectId ?? undefined}
          onChange={setSelectedProjectId}
          options={projects.map((p) => ({ value: p.id, label: p.name }))}
        />
        <Button icon={<ReloadOutlined />} onClick={loadTemplates}>
          刷新
        </Button>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setTemplateModal(true)}>
          新建模板
        </Button>
        <Button onClick={() => setManualModal(true)}>手动生成免费工单</Button>
        <ExcelActions
          exportUrl={`/admin/templates/export${selectedProjectId ? `?projectId=${selectedProjectId}` : ''}`}
          importUrl="/admin/templates/import"
          onImported={loadTemplates}
        />
      </Space>

      <Table rowKey="id" columns={columns} dataSource={templates} loading={loading} pagination={false} />

      <Modal
        title="新建定时模板"
        open={templateModal}
        onOk={handleCreateTemplate}
        onCancel={() => setTemplateModal(false)}
        destroyOnClose
      >
        <Form form={templateForm} layout="vertical">
          <Form.Item name="name" label="模板名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="cycle" label="周期" rules={[{ required: true, message: '请选择周期' }]}>
            <Select
              options={[
                { value: 'WEEKLY', label: '每周' },
                { value: 'MONTHLY', label: '每月' },
                { value: 'QUARTERLY', label: '每季度' },
              ]}
            />
          </Form.Item>
          <Form.Item name="taskName" label="任务名称" rules={[{ required: true, message: '请输入任务名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="taskCategory" label="任务类别">
            <Input placeholder="维修/保养/改造" />
          </Form.Item>
          <Form.Item name="taskContent" label="任务内容">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="enabled" label="启用" valuePropName="checked" initialValue={true}>
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="手动生成免费工单"
        open={manualModal}
        onOk={handleManualGenerate}
        onCancel={() => setManualModal(false)}
        destroyOnClose
      >
        <Form form={manualForm} layout="vertical">
          <Form.Item name="taskName" label="任务名称" rules={[{ required: true, message: '请输入任务名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="taskCategory" label="任务类别">
            <Input placeholder="维修/保养/改造" />
          </Form.Item>
          <Form.Item name="taskContent" label="任务内容">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
