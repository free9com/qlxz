import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  BellOutlined,
  PlusOutlined,
  ReloadOutlined,
  ScheduleOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import {
  createTemplate,
  deleteTemplate,
  generateManualTask,
  generateTemplateRange,
  listCompanies,
  listProjects,
  listScheduledTasks,
  listTemplates,
  runGenerateNow,
  runUpcomingReminders,
  updateTemplate,
} from '../api/admin';
import type { Company, Project, ScheduledTaskItem, ScheduledTemplate } from '../api/types';
import {
  CYCLE_DAYS,
  CYCLE_LABELS,
  ROLE_LABELS,
  TASK_STATUS_COLORS,
  TASK_STATUS_LABELS,
  UPCOMING_NOTIFY_ROLE_CODES,
} from '../constants';
import ExcelActions from '../components/ExcelActions';

/** 开工前提醒的默认提前天数（与后端 DEFAULT_NOTIFY_LEAD_DAYS 一致）。 */
const DEFAULT_NOTIFY_LEAD_DAYS = 7;
/** 开工前提醒的接收角色展示文案。 */
const NOTIFY_ROLE_TEXT = UPCOMING_NOTIFY_ROLE_CODES.map((c) => ROLE_LABELS[c]).join('、');

/** 按周期估算 [from, until] 区间内的期次数（含首尾）。 */
function estimateOccurrences(cycle: string, from?: Dayjs | null, until?: Dayjs | null): number {
  if (!from || !until) return 0;
  const days = CYCLE_DAYS[cycle] ?? CYCLE_DAYS.WEEKLY;
  const span = until.valueOf() - from.valueOf();
  if (span < 0) return 0;
  return Math.floor(span / (days * 24 * 60 * 60 * 1000)) + 1;
}

/** 'all' 表示默认"全选所有项目"视图；其他则为具体 projectId。 */
const ALL_PROJECTS_KEY = 'all';
/** 根据当前选择得到用于后端 API 的 projectId：'all' → undefined（不传筛选），否则为数字 id。 */
function projectIdForApi(key: number | typeof ALL_PROJECTS_KEY): number | undefined {
  return key === ALL_PROJECTS_KEY ? undefined : key;
}

export default function ScheduledTemplates() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [templates, setTemplates] = useState<ScheduledTemplate[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [reminding, setReminding] = useState(false);
  /**
   * 默认'全选所有项目'视图：进入页面即展示所有项目的定时模板。
   * 若想只管理某个项目，从下拉框切换即可。
   */
  const [selectedProjectId, setSelectedProjectId] = useState<number | typeof ALL_PROJECTS_KEY>(
    ALL_PROJECTS_KEY,
  );
  const isAllProjects = selectedProjectId === ALL_PROJECTS_KEY;
  const [templateModal, setTemplateModal] = useState(false);
  /** 模板弹窗的初值：Modal 用 destroyOnClose，每次打开都会重新挂载 Form 并应用该初值。 */
  const [templateInitial, setTemplateInitial] = useState<Record<string, unknown>>({});
  const [manualModal, setManualModal] = useState(false);
  const [editing, setEditing] = useState<ScheduledTemplate | null>(null);
  const [generateModal, setGenerateModal] = useState(false);
  const [generateTarget, setGenerateTarget] = useState<ScheduledTemplate | null>(null);
  const [taskListModal, setTaskListModal] = useState(false);
  const [scheduledTasks, setScheduledTasks] = useState<ScheduledTaskItem[]>([]);
  const [taskListLoading, setTaskListLoading] = useState(false);
  const [taskKindFilter, setTaskKindFilter] = useState<'ALL' | ScheduledTaskItem['kind']>('ALL');
  const [templateForm] = Form.useForm();
  const [manualForm] = Form.useForm();
  const [generateForm] = Form.useForm();

  /**
   * 生成弹窗内的起止时间（用 React state 而非 Form.useWatch 跟踪）：
   * Modal 用 destroyOnClose，Form 每次打开都是新挂载，用 state 跟踪最稳。
   */
  const [rangeFrom, setRangeFrom] = useState<Dayjs | null>(null);
  const [rangeUntil, setRangeUntil] = useState<Dayjs | null>(null);
  const estimatedCount = generateTarget
    ? estimateOccurrences(generateTarget.cycle, rangeFrom, rangeUntil)
    : 0;

  const loadProjects = useCallback(async () => {
    setProjects(await listProjects());
  }, []);

  const loadCompanies = useCallback(async () => {
    setCompanies(await listCompanies());
  }, []);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      setTemplates(await listTemplates(projectIdForApi(selectedProjectId)));
    } finally {
      setLoading(false);
    }
  }, [selectedProjectId]);

  /** 加载"定时工单"列表：已生成的②任务单 + 按模板周期推算的计划生成。 */
  const loadScheduledTasks = useCallback(async () => {
    setTaskListLoading(true);
    try {
      setScheduledTasks(await listScheduledTasks(projectIdForApi(selectedProjectId)));
    } finally {
      setTaskListLoading(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    void loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    if (taskListModal) void loadScheduledTasks();
  }, [taskListModal, loadScheduledTasks]);

  /**
   * 项目的既有属性：外协单位（乙方公司）与关联合同编号。
   * 模板建在项目下，这两项默认带出项目值，允许逐模板覆盖；结算方式不在此配置，
   * 由维修班长在工单确认页填写。
   */
  const projectDefaultsOf = (projectId: number | undefined | null) => {
    const p = projects.find((x) => x.id === projectId);
    return {
      companyId: p?.contractedCompanyId ?? undefined,
      contractNo: p?.contractNo ?? undefined,
    };
  };

  /** 新建模板：默认（全选所有项目）视图下项目留空由用户在弹窗内选择，否则预填当前项目。 */
  const openCreateTemplate = () => {
    setEditing(null);
    const projectId = isAllProjects ? undefined : (selectedProjectId as number);
    setTemplateInitial({
      enabled: true,
      notifyLeadDays: DEFAULT_NOTIFY_LEAD_DAYS,
      projectId,
      ...projectDefaultsOf(projectId),
    });
    setTemplateModal(true);
  };

  const openEditTemplate = (t: ScheduledTemplate) => {
    setEditing(t);
    setTemplateInitial({
      projectId: t.projectId,
      name: t.name,
      cycle: t.cycle,
      startAt: t.startAt ? dayjs(t.startAt) : undefined,
      completedAt: t.completedAt ? dayjs(t.completedAt) : undefined,
      notifyLeadDays: t.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS,
      taskName: t.payload?.taskName as string | undefined,
      taskCategory: t.payload?.taskCategory as string | undefined,
      taskContent: t.payload?.taskContent as string | undefined,
      // 已保存的模板值优先，缺失时回落到项目属性（与新建一致）。
      companyId:
        (t.payload?.companyId as number | undefined) ?? projectDefaultsOf(t.projectId).companyId,
      contractNo:
        (t.payload?.contractNo as string | undefined) ?? projectDefaultsOf(t.projectId).contractNo,
      // 金额估算：单选语义（≥5万元 / <5万元），旧模板若仍存数字 amountEstimate 也兼容展示。
      amountAboveThreshold:
        typeof t.payload?.amountAboveThreshold === 'boolean'
          ? (t.payload.amountAboveThreshold as boolean)
          : typeof t.payload?.amountEstimate === 'number'
          ? Number(t.payload.amountEstimate) >= 50000
          : undefined,
      enabled: t.enabled,
    });
    setTemplateModal(true);
  };

  /** 弹窗内切换项目：外协单位/合同编号随之带出项目值（可再手工覆盖）。 */
  const handleProjectChange = (projectId: number | undefined) => {
    if (!projectId) return;
    templateForm.setFieldsValue(projectDefaultsOf(projectId));
  };

  const handleSubmitTemplate = async () => {
    const values = await templateForm.validateFields();
    try {
      const payload = {
        name: values.name,
        cycle: values.cycle,
        // 未填写即清空（null）：开始时间留空表示下次定时扫描即生成。
        startAt: values.startAt ? values.startAt.format('YYYY-MM-DDTHH:mm:ss') : null,
        completedAt: values.completedAt
          ? values.completedAt.format('YYYY-MM-DDTHH:mm:ss')
          : null,
        notifyLeadDays: values.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS,
        enabled: values.enabled ?? true,
        payload: {
          taskName: values.taskName,
          taskCategory: values.taskCategory ?? '',
          taskContent: values.taskContent ?? '',
          companyId: values.companyId ?? null,
          contractNo: values.contractNo ?? '',
          amountAboveThreshold: values.amountAboveThreshold ?? false,
        },
      };
      if (editing) {
        await updateTemplate(editing.id, payload);
        message.success('已修改模板');
        void loadTemplates();
      } else {
        const projectId = values.projectId as number;
        await createTemplate({ projectId, ...payload });
        message.success('已创建模板');
        // 建在其他项目下时切到该项目视图，否则就地刷新。
        if (projectId !== selectedProjectId) setSelectedProjectId(projectId);
        else void loadTemplates();
      }
      setTemplateModal(false);
      setEditing(null);
      templateForm.resetFields();
      void loadTemplates();
    } catch {
      // 拦截器已提示。
    }
  };

  const handleManualGenerate = async () => {
    const values = await manualForm.validateFields();
    if (isAllProjects) return;
    try {
      await generateManualTask({
        projectId: selectedProjectId as number,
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

  /**
   * 立即触发定时器：扫描所有启用模板，按周期到期生成②任务单。
   * 用于模板新建后的首次验证（不必等每日 cron）。
   */
  const handleRunGenerate = async () => {
    setGenerating(true);
    try {
      const created = await runGenerateNow();
      if (created.length === 0) {
        message.info('本次未生成任何工单（无到期模板或周期未到）');
      } else {
        message.success(`本次已生成 ${created.length} 个工单，待维修班长确认`);
      }
      void loadTemplates();
      void loadScheduledTasks();
    } catch {
      // 拦截器已提示。
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteTemplate = async (id: number) => {
    await deleteTemplate(id);
    message.success('已删除模板');
    void loadTemplates();
  };

  /**
   * 打开"生成定时工单"弹窗：默认带出模板的开始/完成时间作为生成区间，
   * 并预填模板的提醒提前天数。弹窗内可临时调整，调整结果不写回模板。
   */
  const openGenerate = (t: ScheduledTemplate) => {
    setGenerateTarget(t);
    generateForm.setFieldsValue({
      from: t.startAt ? dayjs(t.startAt) : dayjs(),
      until: t.completedAt ? dayjs(t.completedAt) : undefined,
      notifyLeadDays: t.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS,
    });
    setGenerateModal(true);
  };

  const handleGenerate = async () => {
    if (!generateTarget) return;
    const values = await generateForm.validateFields();
    try {
      const result = await generateTemplateRange(generateTarget.id, {
        from: (values.from as Dayjs).format('YYYY-MM-DDTHH:mm:ss'),
        until: (values.until as Dayjs).format('YYYY-MM-DDTHH:mm:ss'),
        notifyLeadDays: values.notifyLeadDays ?? DEFAULT_NOTIFY_LEAD_DAYS,
      });
      const skippedText = result.skipped > 0 ? `，跳过已存在 ${result.skipped} 期` : '';
      message.success(
        `已生成 ${result.created.length} 个工单${skippedText}，写入开工前提醒 ${result.reminders} 条`,
      );
      setGenerateModal(false);
      generateForm.resetFields();
      setRangeFrom(null);
      setRangeUntil(null);
      void loadTemplates();
      void loadScheduledTasks();
    } catch {
      // 拦截器已提示。
    }
  };

  const handleCancelGenerate = () => {
    setGenerateModal(false);
    generateForm.resetFields();
    setRangeFrom(null);
    setRangeUntil(null);
  };

  /** 手动发送已到期的开工前提醒（正式环境由每天 09:00 的 cron 自动执行）。 */
  const handleRunUpcomingReminders = async () => {
    setReminding(true);
    try {
      const results = await runUpcomingReminders();
      if (results.length === 0) {
        message.info('当前没有到期的开工前提醒');
      } else {
        const people = results.reduce((sum, r) => sum + r.sent, 0);
        message.success(`已推送 ${results.length} 条工单提醒，共 ${people} 人`);
      }
      void loadScheduledTasks();
    } catch {
      // 拦截器已提示。
    } finally {
      setReminding(false);
    }
  };

  /** 根据 projectId 反查项目名（表格按 projects 外键展示所属项目）。 */
  const projectNameOf = (projectId: number | null | undefined): string => {
    if (projectId == null) return '-';
    return projects.find((p) => p.id === projectId)?.name ?? `#${projectId}`;
  };

  /** 时间列渲染：无值显示 '-'。 */
  const formatTime = (v: string | null): string =>
    v ? new Date(v).toLocaleString('zh-CN') : '-';

  const columns = [
    {
      title: '项目',
      dataIndex: 'projectId',
      width: 180,
      render: (v: number | null) => projectNameOf(v),
    },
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
      title: '开始时间',
      dataIndex: 'startAt',
      width: 180,
      render: formatTime,
    },
    {
      title: '完成时间',
      dataIndex: 'completedAt',
      width: 180,
      render: formatTime,
    },
    {
      title: '操作',
      key: 'action',
      width: 220,
      render: (_: unknown, record: ScheduledTemplate) => (
        <Space>
          <a onClick={() => openEditTemplate(record)}>修改</a>
          <Popconfirm title="确认删除该定时模板？" onConfirm={() => handleDeleteTemplate(record.id)}>
            <a style={{ color: 'red' }}>删除</a>
          </Popconfirm>
          <a onClick={() => openGenerate(record)}>生成定时工单</a>
        </Space>
      ),
    },
  ];

  const taskColumns = [
    // 全选视图下加一列"项目"，便于区分不同项目的定时工单。
    ...(isAllProjects
      ? ([
          {
            title: '项目',
            dataIndex: 'projectId',
            width: 180,
            render: (v: number | null) => projectNameOf(v),
          },
        ] as const)
      : ([] as const)),
    {
      title: '状态',
      dataIndex: 'kind',
      width: 100,
      render: (v: ScheduledTaskItem['kind']) =>
        v === 'GENERATED' ? <Tag color="green">已生成</Tag> : <Tag color="blue">计划生成</Tag>,
    },
    { title: '工单名称', dataIndex: 'name' },
    {
      title: '模板',
      dataIndex: 'templateName',
      render: (v: string | null) => v ?? '-',
    },
    {
      title: '周期',
      dataIndex: 'cycle',
      width: 100,
      render: (v: string | null) =>
        v ? <Tag color="purple">{CYCLE_LABELS[v] ?? v}</Tag> : '-',
    },
    {
      title: '工单编号',
      dataIndex: 'orderNo',
      width: 160,
      render: (v: string | null) => v ?? '-',
    },
    {
      title: '工单状态',
      dataIndex: 'status',
      width: 120,
      render: (v: string | null) =>
        v ? <Tag color={TASK_STATUS_COLORS[v]}>{TASK_STATUS_LABELS[v]}</Tag> : '-',
    },
    {
      title: '计划生成时间',
      dataIndex: 'plannedAt',
      width: 180,
      render: (v: string | null) => (v ? new Date(v).toLocaleString('zh-CN') : '-'),
    },
    {
      title: '生成时间',
      dataIndex: 'generatedAt',
      width: 180,
      render: (v: string | null) => (v ? new Date(v).toLocaleString('zh-CN') : '-'),
    },
    {
      title: '开工前提醒',
      dataIndex: 'reminderAt',
      width: 200,
      render: (v: string | null, record: ScheduledTaskItem) => {
        if (!v) return '-';
        return (
          <Space direction="vertical" size={0}>
            <span>{new Date(v).toLocaleString('zh-CN')}</span>
            {record.reminderSentAt ? (
              <Tag color="green">已推送</Tag>
            ) : (
              <Tag color="orange">待推送</Tag>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Select
          style={{ width: 240 }}
          placeholder="选择项目"
          value={selectedProjectId}
          onChange={(v) => setSelectedProjectId(v)}
          options={[
            { value: ALL_PROJECTS_KEY, label: '全选所有项目' },
            ...projects.map((p) => ({ value: p.id, label: p.name })),
          ]}
        />
        <Button icon={<ReloadOutlined />} onClick={loadTemplates}>
          刷新
        </Button>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreateTemplate}>
          新建模板
        </Button>
        <Button
          onClick={() => setManualModal(true)}
          disabled={isAllProjects}
          title={isAllProjects ? '全选视图下请先选择具体项目再生成工单' : undefined}
        >
          手动生成免费工单
        </Button>
        <Button icon={<ScheduleOutlined />} onClick={() => setTaskListModal(true)}>
          定时工单
        </Button>
        <ExcelActions
          exportUrl={`/admin/templates/export${
            isAllProjects ? '' : `?projectId=${selectedProjectId}`
          }`}
          importUrl="/admin/templates/import"
          onImported={loadTemplates}
        />
      </Space>

      <Table rowKey="id" columns={columns} dataSource={templates} loading={loading} pagination={false} />

      <Modal
        title={editing ? '修改定时模板' : '新建定时模板'}
        open={templateModal}
        onOk={handleSubmitTemplate}
        onCancel={() => setTemplateModal(false)}
        destroyOnClose
      >
        <Form form={templateForm} layout="vertical" initialValues={templateInitial}>
          <Form.Item
            name="projectId"
            label="所属项目"
            rules={[{ required: true, message: '请选择项目' }]}
            extra={editing ? '模板所属项目不可修改' : undefined}
          >
            <Select
              showSearch
              optionFilterProp="label"
              disabled={!!editing}
              placeholder="选择项目"
              onChange={handleProjectChange}
              options={projects.map((p) => ({ value: p.id, label: p.name }))}
            />
          </Form.Item>
          <Form.Item name="name" label="模板名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="cycle" label="周期" rules={[{ required: true, message: '请选择周期' }]}>
            <Select
              options={Object.entries(CYCLE_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </Form.Item>
          <Space size="large" style={{ width: '100%' }} wrap>
            <Form.Item
              name="startAt"
              label="开始时间"
              style={{ marginBottom: 0, minWidth: 260 }}
              extra="周期计时起点；留空表示下次定时扫描即生成，生成工单时自动写入"
            >
              <DatePicker showTime style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="completedAt"
              label="完成时间"
              style={{ marginBottom: 0, minWidth: 260 }}
              extra="本轮定时工单的完成时间，未完成留空"
            >
              <DatePicker showTime style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <div style={{ height: 12 }} />
          <Form.Item
            name="notifyLeadDays"
            label="开工前提醒（提前天数）"
            extra={`生成工单后，每期开工前 N 天向该工作群内的${NOTIFY_ROLE_TEXT}推送订阅消息`}
          >
            <InputNumber min={0} max={365} precision={0} addonAfter="天" style={{ width: 160 }} />
          </Form.Item>
          <div style={{ height: 12 }} />
          <Form.Item name="taskName" label="任务名称" rules={[{ required: true, message: '请输入任务名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="taskCategory" label="任务类别">
            <Input placeholder="维修/保养/改造" />
          </Form.Item>
          <Form.Item name="taskContent" label="任务内容">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Space size="large" style={{ width: '100%' }} wrap>
            <Form.Item
              name="companyId"
              label="外协单位"
              style={{ marginBottom: 0, minWidth: 240 }}
              extra="默认取所属项目的乙方单位，可覆盖"
            >
              <Select
                showSearch
                allowClear
                optionFilterProp="label"
                placeholder="选择外协单位"
                options={companies.map((c) => ({
                  value: c.id,
                  label: `[${c.side === 'PARTY_A' ? '甲方' : '乙方'}] ${c.name}${c.contractNo ? `（${c.contractNo}）` : ''}`,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="contractNo"
              label="合同编号"
              style={{ marginBottom: 0, minWidth: 200 }}
              extra="默认取所属项目的关联合同编号，可覆盖"
            >
              <Input placeholder="如 HT-2026-001" />
            </Form.Item>
          </Space>
          <div style={{ height: 12 }} />
          <Space size="large" style={{ width: '100%' }} wrap>
            <Form.Item
              name="amountAboveThreshold"
              label="金额估算（5万元及以上需总经理审批）"
              valuePropName="checked"
              style={{ marginBottom: 0, minWidth: 320 }}
              extra="未选择视为 5 万元以下；选择视为 5 万元及以上（按当前审批阈值配置判断走总经理审批链）"
            >
              <Switch checkedChildren="≥5万元" unCheckedChildren="<5万元" />
            </Form.Item>
          </Space>
          <div style={{ height: 16 }} />
          <Form.Item name="enabled" label="启用" valuePropName="checked">
            <Switch />
          </Form.Item>
          <div style={{ color: '#999', fontSize: 12, marginTop: -8 }}>
            上述字段会在自动/手动生成时回填到对应工单；结算方式由维修班长在工单确认页填写
          </div>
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

      <Modal
        title={`生成定时工单（${generateTarget?.name ?? ''}）`}
        open={generateModal}
        onOk={handleGenerate}
        onCancel={handleCancelGenerate}
        okText="生成"
        destroyOnClose
      >
        <Form form={generateForm} layout="vertical">
          <Space size="large" style={{ width: '100%' }} wrap>
            <Form.Item
              name="from"
              label="开始时间"
              rules={[{ required: true, message: '请选择开始时间' }]}
              style={{ marginBottom: 0, minWidth: 260 }}
            >
              <DatePicker
                showTime
                style={{ width: '100%' }}
                onChange={(v) => setRangeFrom(v)}
              />
            </Form.Item>
            <Form.Item
              name="until"
              label="结束时间"
              rules={[{ required: true, message: '请选择结束时间' }]}
              style={{ marginBottom: 0, minWidth: 260 }}
              extra="区间内按周期推出的每一期各生成一个工单"
            >
              <DatePicker
                showTime
                style={{ width: '100%' }}
                onChange={(v) => setRangeUntil(v)}
              />
            </Form.Item>
          </Space>
          <div style={{ height: 12 }} />
          <Form.Item
            name="notifyLeadDays"
            label="开工前提醒（提前天数）"
            extra={`每期工单开工前 N 天，向该工作群内的${NOTIFY_ROLE_TEXT}推送订阅消息`}
          >
            <InputNumber min={0} max={365} precision={0} addonAfter="天" style={{ width: 160 }} />
          </Form.Item>
          <Typography.Text type="secondary">
            将按「{CYCLE_LABELS[generateTarget?.cycle ?? ''] ?? generateTarget?.cycle}」周期
            在开始时间 → 结束时间内预估生成{' '}
            <Typography.Text strong>{estimatedCount}</Typography.Text> 个工单（重复生成自动跳过），
            每期状态为待维修班长确认；已过提醒窗口的期次不补发提醒。
          </Typography.Text>
        </Form>
      </Modal>

      <Modal
        title="定时工单"
        open={taskListModal}
        onCancel={() => setTaskListModal(false)}
        width={1100}
        footer={null}
        destroyOnClose
      >
        <Space style={{ marginBottom: 12 }}>
          <Segmented
            value={taskKindFilter}
            onChange={(v) => setTaskKindFilter(v as typeof taskKindFilter)}
            options={[
              { value: 'ALL', label: '全部' },
              { value: 'GENERATED', label: '已生成' },
              { value: 'PLANNED', label: '计划生成' },
            ]}
          />
          <Button icon={<ReloadOutlined />} onClick={loadScheduledTasks}>
            刷新
          </Button>
          <Button icon={<ThunderboltOutlined />} onClick={handleRunGenerate} loading={generating}>
            立即生成到期工单
          </Button>
          <Button
            icon={<BellOutlined />}
            onClick={handleRunUpcomingReminders}
            loading={reminding}
            title="向已到期的工单提醒接收人推送订阅消息（每天 09:00 自动执行）"
          >
            立即发送开工提醒
          </Button>
        </Space>

        <Table
          rowKey={(r) => `${r.kind}-${r.taskId ?? r.templateId}`}
          size="small"
          columns={taskColumns}
          dataSource={
            taskKindFilter === 'ALL'
              ? scheduledTasks
              : scheduledTasks.filter((t) => t.kind === taskKindFilter)
          }
          loading={taskListLoading}
          pagination={false}
          scroll={{ x: 900 }}
        />
      </Modal>
    </div>
  );
}
