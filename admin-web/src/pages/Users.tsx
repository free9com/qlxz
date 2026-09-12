import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tabs,
  message,
} from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import {
  createUser,
  listPendingUsers,
  listRoles,
  listUsers,
  updateUser,
} from '../api/admin';
import type { AdminUser, Role, UserStatus } from '../api/types';
import { roleLabel, USER_STATUS_LABELS } from '../constants';
import ExcelActions from '../components/ExcelActions';

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'orange',
  ACTIVE: 'green',
  DISABLED: 'red',
};

const SEX_LABELS: Record<string, string> = {
  male: '男',
  female: '女',
  other: '其他',
};

function fmtDate(v: string | null | undefined): string {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function Users() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [form] = Form.useForm();
  // 0 表示“全部”，antd 的 pageSize 只接受数字，因此自行受控。
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(1);

  const load = useCallback(async (target: 'all' | 'pending') => {
    setLoading(true);
    try {
      const [roleList, userList] = await Promise.all([
        listRoles(),
        target === 'all' ? listUsers() : listPendingUsers(),
      ]);
      setRoles(roleList);
      setUsers(userList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPage(1);
    void load(tab === 'all' ? 'all' : 'pending');
  }, [tab, load]);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEdit = (u: AdminUser) => {
    setEditing(u);
    form.setFieldsValue({
      name: u.name,
      phone: u.phone,
      roles: u.roles,
      status: u.status,
      username: u.username,
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    try {
      if (editing) {
        await updateUser(editing.id, {
          name: values.name,
          phone: values.phone,
          roles: values.roles,
          status: values.status,
          // 空串表示清空账号；undefined/null 表示不改动。
          ...(values.username != null ? { username: values.username } : {}),
          ...(values.password ? { password: values.password } : {}),
        });
        message.success('已更新');
      } else {
        await createUser({
          name: values.name,
          phone: values.phone,
          roles: values.roles ?? [],
          ...(values.username ? { username: values.username } : {}),
          ...(values.password ? { password: values.password } : {}),
          ...(values.openid ? { openid: values.openid } : {}),
        });
        message.success('已创建');
      }
      setModalOpen(false);
      void load(tab === 'all' ? 'all' : 'pending');
    } catch {
      // 拦截器已提示。
    }
  };

  const toggleStatus = async (u: AdminUser) => {
    const next: UserStatus = u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    await updateUser(u.id, { status: next });
    message.success('状态已更新');
    void load(tab === 'all' ? 'all' : 'pending');
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '姓名', dataIndex: 'name' },
    { title: '手机', dataIndex: 'phone' },
    { title: '登录账号', dataIndex: 'username', render: (v: string | null) => v ?? '-' },
    { title: '昵称', dataIndex: 'nickname', render: (v: string) => v || '-' },
    { title: '邮箱', dataIndex: 'email', render: (v: string | null) => v ?? '-' },
    {
      title: '性别',
      dataIndex: 'sex',
      render: (v: 'male' | 'female' | 'other' | null) => (v ? SEX_LABELS[v] : '-'),
    },
    { title: '生日', dataIndex: 'birthday', render: (v: string | null) => v ?? '-' },
    { title: '职位', dataIndex: 'positionName', render: (v: string | null) => v ?? '-' },
    { title: '部门', dataIndex: 'departmentName', render: (v: string | null) => v ?? '-' },
    {
      title: '角色',
      dataIndex: 'roles',
      render: (v: string[]) => v.map((r) => <Tag key={r}>{roleLabel(r)}</Tag>),
    },
    {
      title: '状态',
      dataIndex: 'status',
      render: (v: UserStatus) => <Tag color={STATUS_COLORS[v]}>{USER_STATUS_LABELS[v]}</Tag>,
    },
    { title: '创建时间', dataIndex: 'createdAt', render: (v: string) => fmtDate(v) },
    { title: '更新时间', dataIndex: 'updatedAt', render: (v: string) => fmtDate(v) },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: AdminUser) => (
        <Space>
          <a onClick={() => openEdit(record)}>编辑</a>
          {record.status !== 'PENDING' && (
            <a onClick={() => toggleStatus(record)}>
              {record.status === 'ACTIVE' ? '停用' : '启用'}
            </a>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16, justifyContent: 'space-between', width: '100%' }}>
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: 'all', label: '全部用户' },
            { key: 'pending', label: '待激活' },
          ]}
        />
        <Space>
          <Select
            value={pageSize}
            onChange={(v) => {
              setPageSize(v);
              setPage(1);
            }}
            style={{ width: 120 }}
            options={[
              { value: 10, label: '10 条/页' },
              { value: 20, label: '20 条/页' },
              { value: 50, label: '50 条/页' },
              { value: 100, label: '100 条/页' },
              { value: 0, label: '全部' },
            ]}
          />
          <Button icon={<ReloadOutlined />} onClick={() => load(tab === 'all' ? 'all' : 'pending')}>
            刷新
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新增用户
          </Button>
          <ExcelActions
            exportUrl="/admin/users/export"
            importUrl="/admin/users/import"
            onImported={() => load(tab === 'all' ? 'all' : 'pending')}
          />
        </Space>
      </Space>

      <Table
        rowKey="id"
        columns={columns}
        dataSource={users}
        loading={loading}
        pagination={{
          current: page,
          pageSize: pageSize === 0 ? Math.max(users.length, 1) : pageSize,
          showSizeChanger: false,
          showTotal: (t) => `共 ${t} 条`,
          hideOnSinglePage: false,
          onChange: setPage,
        }}
      />

      <Modal
        title={editing ? '编辑用户' : '新增用户'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          {!editing && (
            <Form.Item name="openid" label="微信 openid（可选，绑定已有微信用户）">
              <Input placeholder="留空则新建纯后台用户" />
            </Form.Item>
          )}
          <Form.Item name="name" label="姓名" rules={[{ required: true, message: '请输入姓名' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="手机号">
            <Input />
          </Form.Item>
          <Form.Item name="username" label="登录账号（PC 登录用）">
            <Input placeholder="留空则不能登录 PC" />
          </Form.Item>
          <Form.Item name="password" label="登录密码">
            <Input.Password placeholder={editing ? '留空则不修改' : '留空则无密码'} />
          </Form.Item>
          <Form.Item name="roles" label="角色（可多选）" rules={[{ required: true, message: '请选择角色' }]}>
            <Select
              mode="multiple"
              options={roles.map((r) => ({ value: r.code, label: r.name }))}
              placeholder="选择角色"
            />
          </Form.Item>
          {editing && (
            <Form.Item name="status" label="状态">
              <Select
                options={[
                  { value: 'ACTIVE', label: '已激活' },
                  { value: 'DISABLED', label: '已停用' },
                  { value: 'PENDING', label: '待激活' },
                ]}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </div>
  );
}
