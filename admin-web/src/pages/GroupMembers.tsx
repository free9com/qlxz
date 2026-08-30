import { useCallback, useEffect, useState } from 'react';
import { Button, Popconfirm, Select, Space, Table, Tag, message } from 'antd';
import { ReloadOutlined, UserAddOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import {
  addGroupMember,
  listGroupMembers,
  listProjects,
  listUsers,
  removeGroupMember,
} from '../api/admin';
import type { GroupMember, Project } from '../api/types';
import { roleLabel } from '../constants';
import ExcelActions from '../components/ExcelActions';

export default function GroupMembers() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [allUsers, setAllUsers] = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  const groupId = searchParams.get('groupId') ? Number(searchParams.get('groupId')) : null;

  const loadProjects = useCallback(async () => {
    const list = await listProjects();
    setProjects(list);
    if (!groupId && list.length > 0) {
      setSearchParams({ groupId: String(list[0].groupId) });
    }
  }, [groupId, setSearchParams]);

  const loadMembers = useCallback(async () => {
    if (!groupId) return;
    setLoading(true);
    try {
      const [m, users] = await Promise.all([listGroupMembers(groupId), listUsers('ACTIVE')]);
      setMembers(m);
      setAllUsers(users.map((u) => ({ id: u.id, name: u.name })));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleAdd = async () => {
    if (!groupId || !selectedUserId) {
      message.warning('请选择要添加的用户');
      return;
    }
    try {
      await addGroupMember(groupId, selectedUserId);
      message.success('已添加');
      setSelectedUserId(null);
      void loadMembers();
    } catch {
      // 拦截器已提示。
    }
  };

  const handleRemove = async (userId: number) => {
    if (!groupId) return;
    await removeGroupMember(groupId, userId);
    message.success('已移除');
    void loadMembers();
  };

  const columns = [
    { title: '成员ID', dataIndex: 'userId', width: 80 },
    { title: '姓名', dataIndex: 'name' },
    { title: '手机', dataIndex: 'phone' },
    {
      title: '角色',
      dataIndex: 'roles',
      render: (v: string[]) => v.map((r) => <Tag key={r}>{roleLabel(r)}</Tag>),
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: GroupMember) => (
        <Popconfirm title="确认移除该成员？" onConfirm={() => handleRemove(record.userId)}>
          <a style={{ color: 'red' }}>移除</a>
        </Popconfirm>
      ),
    },
  ];

  const memberIds = new Set(members.map((m) => m.userId));
  const addableUsers = allUsers.filter((u) => !memberIds.has(u.id));

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Select
          style={{ width: 260 }}
          placeholder="选择项目群"
          value={groupId ?? undefined}
          onChange={(v) => setSearchParams({ groupId: String(v) })}
          options={projects
            .filter((p) => p.groupId)
            .map((p) => ({ value: p.groupId!, label: p.name }))}
        />
        <Button icon={<ReloadOutlined />} onClick={loadMembers}>
          刷新
        </Button>
        <ExcelActions
          exportUrl={`/admin/group-members/export${groupId ? `?groupId=${groupId}` : ''}`}
          importUrl="/admin/group-members/import"
          onImported={loadMembers}
        />
      </Space>

      <Space style={{ marginBottom: 16 }}>
        <Select
          style={{ width: 220 }}
          placeholder="选择要添加的用户"
          value={selectedUserId ?? undefined}
          onChange={setSelectedUserId}
          options={addableUsers.map((u) => ({ value: u.id, label: `${u.name} (#${u.id})` }))}
          showSearch
          optionFilterProp="label"
        />
        <Button type="primary" icon={<UserAddOutlined />} onClick={handleAdd}>
          添加成员
        </Button>
      </Space>

      <Table rowKey="id" columns={columns} dataSource={members} loading={loading} pagination={{ pageSize: 20 }} />
    </div>
  );
}
