import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Divider,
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
import { DeleteOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import type {
  FlowDefinition,
  FlowDefinitionDetail,
  FlowNode,
  Role,
} from '../api/types';
import type { FlowNodePayload, FlowSkipPayload } from '../api/admin';
import {
  createFlowDefinition,
  deleteFlowDefinition,
  getFlowDefinition,
  listFlowDefinitions,
  listRoles,
  publishFlowDefinition,
  updateFlowDefinition,
} from '../api/admin';

/** 节点类型：0 开始 / 1 中间 / 2 结束 / 3 互斥网关 / 4 并行网关。 */
const NODE_TYPE_OPTIONS = [
  { value: 0, label: '开始' },
  { value: 1, label: '中间' },
  { value: 2, label: '结束' },
  { value: 3, label: '互斥网关' },
  { value: 4, label: '并行网关' },
];

const SKIP_TYPE_OPTIONS = [
  { value: 'PASS', label: '通过' },
  { value: 'REJECT', label: '驳回' },
];

const BOOL_OPTIONS = [
  { value: true, label: '是' },
  { value: false, label: '否' },
];

/** 流程定义维护（T10-03）：定义 + 节点 + 跳转。 */
export default function FlowDefinitions() {
  const [items, setItems] = useState<FlowDefinition[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FlowDefinitionDetail | null>(null);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listFlowDefinitions());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    listRoles()
      .then(setRoles)
      .catch(() => undefined);
  }, [load]);

  // 跳转的起终点下拉：跟随弹窗里当前录入的节点（边只能连已录入的节点）。
  const watchedNodes = (Form.useWatch('nodes', form) ?? []) as Array<Partial<FlowNode> | undefined>;
  const nodeOptions = watchedNodes
    .map((n) => n?.nodeCode)
    .filter((code): code is string => !!code)
    .map((code) => {
      const name = watchedNodes.find((n) => n?.nodeCode === code)?.nodeName;
      return { value: code, label: name ? `${code}（${name}）` : code };
    });
  const roleOptions = roles.map((r) => ({ value: r.code, label: `${r.name}（${r.code}）` }));

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ version: '1', nodes: [], skips: [] });
    setModalOpen(true);
  };

  const openEdit = async (row: FlowDefinition) => {
    const detail = await getFlowDefinition(row.id);
    setEditing(detail);
    form.resetFields();
    form.setFieldsValue({
      flowCode: detail.flowCode,
      flowName: detail.flowName,
      version: detail.version,
      isPublished: detail.isPublished,
      activityStatus: detail.activityStatus,
      nodes: detail.nodes.map((n) => ({
        nodeCode: n.nodeCode,
        nodeName: n.nodeName,
        nodeType: n.nodeType,
        permissionFlag: n.permissionFlag,
        seq: n.seq,
      })),
      skips: detail.skips.map((s) => ({
        nowNodeCode: s.nowNodeCode,
        nextNodeCode: s.nextNodeCode,
        skipType: s.skipType,
        skipCondition: s.skipCondition,
      })),
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editing) {
      await updateFlowDefinition(editing.id, {
        flowName: values.flowName,
        version: values.version,
        isPublished: values.isPublished,
        activityStatus: values.activityStatus,
        nodes: (values.nodes ?? []) as FlowNodePayload[],
        skips: (values.skips ?? []) as FlowSkipPayload[],
      });
    } else {
      await createFlowDefinition({
        flowCode: values.flowCode,
        flowName: values.flowName,
        version: values.version,
      });
    }
    message.success('已保存');
    setModalOpen(false);
    void load();
  };

  const handlePublish = async (id: number) => {
    await publishFlowDefinition(id);
    message.success('已发布');
    void load();
  };

  const handleDelete = async (id: number) => {
    await deleteFlowDefinition(id);
    message.success('已删除');
    void load();
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '流程名称', dataIndex: 'flowName' },
    { title: '流程编码', dataIndex: 'flowCode' },
    { title: '版本', dataIndex: 'version', width: 80 },
    {
      title: '发布状态',
      dataIndex: 'isPublished',
      width: 100,
      render: (v: boolean) => (v ? <Tag color="green">已发布</Tag> : <Tag>未发布</Tag>),
    },
    {
      title: '激活状态',
      dataIndex: 'activityStatus',
      width: 100,
      render: (v: boolean) => (v ? <Tag color="blue">激活</Tag> : <Tag color="orange">挂起</Tag>),
    },
    {
      title: '节点数',
      dataIndex: 'nodeCount',
      width: 80,
      render: (v: number | undefined) => v ?? 0,
    },
    {
      title: '操作',
      key: 'action',
      width: 180,
      render: (_: unknown, record: FlowDefinition) => (
        <Space>
          <a onClick={() => void openEdit(record)}>编辑</a>
          {!record.isPublished && <a onClick={() => void handlePublish(record.id)}>发布</a>}
          <Popconfirm
            title="确认删除该流程定义？节点与跳转会一并删除"
            onConfirm={() => handleDelete(record.id)}
          >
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
          新增流程定义
        </Button>
      </Space>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={items}
        loading={loading}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title={editing ? `编辑流程定义（${editing.flowCode}）` : '新增流程定义'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        width={960}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="flowCode"
            label="流程编码"
            rules={[{ required: true, message: '请输入流程编码' }]}
          >
            <Input disabled={!!editing} placeholder="如 TASK_APPROVAL_BELOW" />
          </Form.Item>
          <Form.Item
            name="flowName"
            label="流程名称"
            rules={[{ required: true, message: '请输入流程名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="version" label="版本号">
            <Input placeholder="1" />
          </Form.Item>
          {editing && (
            <Space size="large">
              <Form.Item name="isPublished" label="已发布">
                <Select options={BOOL_OPTIONS} style={{ width: 120 }} />
              </Form.Item>
              <Form.Item name="activityStatus" label="激活">
                <Select options={BOOL_OPTIONS} style={{ width: 120 }} />
              </Form.Item>
            </Space>
          )}

          <Divider orientation="left">节点</Divider>
          <Form.List name="nodes">
            {(fields, { add, remove }) => (
              <div>
                {fields.map((field) => (
                  <Space
                    key={field.key}
                    align="baseline"
                    wrap
                    style={{ display: 'flex', marginBottom: 8 }}
                  >
                    <Form.Item
                      name={[field.name, 'nodeCode']}
                      rules={[{ required: true, message: '请输入节点编码' }]}
                    >
                      <Input placeholder="节点编码" style={{ width: 140 }} />
                    </Form.Item>
                    <Form.Item name={[field.name, 'nodeName']}>
                      <Input placeholder="节点名称" style={{ width: 140 }} />
                    </Form.Item>
                    <Form.Item name={[field.name, 'nodeType']} initialValue={1}>
                      <Select
                        options={NODE_TYPE_OPTIONS}
                        style={{ width: 120 }}
                        placeholder="节点类型"
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, 'permissionFlag']}>
                      <Select
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder="办理角色"
                        style={{ width: 220 }}
                        options={roleOptions}
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, 'seq']}>
                      <InputNumber placeholder="顺序" min={0} style={{ width: 90 }} />
                    </Form.Item>
                    <Button
                      danger
                      type="text"
                      icon={<DeleteOutlined />}
                      onClick={() => remove(field.name)}
                    />
                  </Space>
                ))}
                <Button
                  type="dashed"
                  block
                  icon={<PlusOutlined />}
                  onClick={() => add({ nodeType: 1, seq: fields.length + 1 })}
                >
                  添加节点
                </Button>
              </div>
            )}
          </Form.List>

          <Divider orientation="left">跳转</Divider>
          <Form.List name="skips">
            {(fields, { add, remove }) => (
              <div>
                {fields.map((field) => (
                  <Space
                    key={field.key}
                    align="baseline"
                    wrap
                    style={{ display: 'flex', marginBottom: 8 }}
                  >
                    <Form.Item
                      name={[field.name, 'nowNodeCode']}
                      rules={[{ required: true, message: '请选择起点节点' }]}
                    >
                      <Select
                        showSearch
                        optionFilterProp="label"
                        placeholder="起点节点"
                        style={{ width: 200 }}
                        options={nodeOptions}
                      />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'nextNodeCode']}
                      rules={[{ required: true, message: '请选择终点节点' }]}
                    >
                      <Select
                        showSearch
                        optionFilterProp="label"
                        placeholder="终点节点"
                        style={{ width: 200 }}
                        options={nodeOptions}
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, 'skipType']} initialValue="PASS">
                      <Select options={SKIP_TYPE_OPTIONS} style={{ width: 110 }} />
                    </Form.Item>
                    <Form.Item name={[field.name, 'skipCondition']}>
                      <Input
                        placeholder="条件表达式，如 amount >= feeThreshold"
                        style={{ width: 280 }}
                      />
                    </Form.Item>
                    <Button
                      danger
                      type="text"
                      icon={<DeleteOutlined />}
                      onClick={() => remove(field.name)}
                    />
                  </Space>
                ))}
                <Button
                  type="dashed"
                  block
                  icon={<PlusOutlined />}
                  onClick={() => add({ skipType: 'PASS' })}
                >
                  添加跳转
                </Button>
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>
    </div>
  );
}
