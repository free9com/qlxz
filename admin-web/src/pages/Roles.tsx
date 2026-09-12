import { useCallback, useEffect, useState } from 'react';
import { Button, Form, Input, Modal, Popconfirm, Space, Table, Tag, message } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { createRole, deleteRole, listRoles, updateRole } from '../api/admin';
import type { Role } from '../api/types';
import ExcelActions from '../components/ExcelActions';

/** 审批流按编码判定的预置角色，删除/改编码会影响流程，故在界面上标记提示。 */
const BUILTIN_ROLE_CODES = new Set([
  'REPAIR_LEADER',
  'DEPT_MANAGER_SUPERVISING',
  'DEPT_MANAGER_CONTRACT',
  'VP_SUPERVISING',
  'VP_CONTRACT',
  'DIVISION_LEADER',
  'GENERAL_MANAGER',
  'CONTRACTOR_WORKER',
  'CONTRACTOR_LEADER',
  'OWNER_SITE_REP',
  'SITE_LEADER',
  'PROJECT_ADMIN',
]);

export default function Roles() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Role | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRoles(await listRoles());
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

  const openEdit = (role: Role) => {
    setEditing(role);
    form.setFieldsValue(role);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      if (editing) {
        await updateRole(editing.id, values);
      } else {
        await createRole(values);
      }
      message.success('已保存');
      setModalOpen(false);
      void load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    await deleteRole(id);
    message.success('已删除');
    void load();
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '角色名称', dataIndex: 'name' },
    {
      title: '角色编码',
      dataIndex: 'code',
      render: (v: string) => <Tag>{v}</Tag>,
    },
    {
      title: '来源',
      key: 'builtin',
      width: 100,
      render: (_: unknown, record: Role) =>
        BUILTIN_ROLE_CODES.has(record.code) ? <Tag color="blue">预置</Tag> : <Tag>自定义</Tag>,
    },
    {
      title: '操作',
      key: 'action',
      width: 140,
      render: (_: unknown, record: Role) => (
        <Space>
          <a onClick={() => openEdit(record)}>编辑</a>
          <Popconfirm
            title="确认删除该角色？"
            description="删除后拥有该角色的人员授权将一并解除。"
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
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
          新增角色
        </Button>
        <ExcelActions exportUrl="/admin/roles/export" disableImport />
      </Space>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={roles}
        loading={loading}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title={editing ? '编辑角色' : '新增角色'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        confirmLoading={submitting}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="name"
            label="角色名称"
            rules={[{ required: true, message: '请输入角色名称' }]}
          >
            <Input placeholder="如：维修班长" maxLength={64} />
          </Form.Item>
          <Form.Item
            name="code"
            label="角色编码"
            extra="仅限字母、数字、下划线，保存后自动转大写；审批流按编码判定，修改请谨慎。"
            rules={[
              { required: true, message: '请输入角色编码' },
              { pattern: /^[A-Za-z0-9_]+$/, message: '只能包含字母、数字和下划线' },
            ]}
          >
            <Input placeholder="如：REPAIR_LEADER" maxLength={64} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
