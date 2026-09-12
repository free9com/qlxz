import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  DatePicker,
  Descriptions,
  Empty,
  Input,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { ArrowLeftOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { listGroupMembers, listGroupMessages, listGroups, searchMessages } from '../api/admin';
import type { ChatMessage, GroupMember } from '../api/types';
import { roleLabel } from '../constants';

const PAGE_SIZE = 100;

const MESSAGE_TYPE_LABELS: Record<string, string> = {
  TEXT: '文本',
  IMAGE: '图片',
  VIDEO: '视频',
  FILE: '文件',
  ORDER_CARD: '工单卡片',
};

export default function GroupChat() {
  const { groupId: groupIdParam } = useParams();
  const navigate = useNavigate();
  const groupId = Number(groupIdParam);

  const [groupName, setGroupName] = useState('');
  const [projectName, setProjectName] = useState<string | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** 当前列表是否为检索结果（检索结果不支持"加载更早"）。 */
  const [searched, setSearched] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  const loadGroup = useCallback(async () => {
    try {
      const groups = await listGroups();
      const hit = groups.find((g) => g.groupId === groupId);
      setGroupName(hit?.name || `群 #${groupId}`);
      setProjectName(hit ? `项目 #${hit.projectId}` : null);
    } catch {
      setGroupName(`群 #${groupId}`);
    }
  }, [groupId]);

  const loadMembers = useCallback(async () => {
    try {
      setMembers(await listGroupMembers(groupId));
    } catch {
      setMembers([]);
    }
  }, [groupId]);

  /** 拉取最近一页消息（服务端倒序返回）。 */
  const loadLatest = useCallback(async () => {
    setLoading(true);
    try {
      setMessages(await listGroupMessages(groupId, { limit: PAGE_SIZE }));
      setSearched(false);
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    if (!groupId) return;
    void loadGroup();
    void loadMembers();
    void loadLatest();
  }, [groupId, loadGroup, loadMembers, loadLatest]);

  const nameOf = useMemo(() => {
    const map = new Map<number, string>();
    members.forEach((m) => map.set(m.userId, m.name));
    return (userId: number) => map.get(userId) ?? `#${userId}`;
  }, [members]);

  /** 关键字/时间范围检索（覆盖列表，不追加）。 */
  const handleSearch = async () => {
    const kw = keyword.trim();
    if (!kw && !range) {
      await loadLatest();
      return;
    }
    setLoading(true);
    try {
      const params: Record<string, unknown> = { limit: 200 };
      if (kw) params.keyword = kw;
      if (range) {
        params.from = range[0].startOf('day').toISOString();
        params.to = range[1].endOf('day').toISOString();
      }
      setMessages(await searchMessages(groupId, params));
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  /** 向上翻页：加载更早的消息并追加。 */
  const handleLoadMore = async () => {
    const oldest = messages[messages.length - 1];
    if (!oldest) return;
    setLoadingMore(true);
    try {
      const older = await listGroupMessages(groupId, { before: oldest.id, limit: PAGE_SIZE });
      setMessages((prev) => [...prev, ...older]);
    } finally {
      setLoadingMore(false);
    }
  };

  const messageColumns = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '发送者', dataIndex: 'senderId', width: 140, render: (v: number) => nameOf(v) },
    {
      title: '类型',
      dataIndex: 'type',
      width: 100,
      render: (v: string) => <Tag>{MESSAGE_TYPE_LABELS[v] ?? v}</Tag>,
    },
    {
      title: '内容',
      dataIndex: 'content',
      render: (v: string | null, record: ChatMessage) =>
        record.type === 'ORDER_CARD' && record.refTaskId ? (
          <a onClick={() => navigate(`/tasks/${record.refTaskId}`)}>
            {v ?? `工单 #${record.refTaskId}`}
          </a>
        ) : (
          (v ?? '-')
        ),
    },
    {
      title: '时间',
      dataIndex: 'createdAt',
      width: 180,
      render: (v: string) => new Date(v).toLocaleString('zh-CN'),
    },
  ];

  const memberColumns = [
    { title: '成员ID', dataIndex: 'userId', width: 80 },
    { title: '姓名', dataIndex: 'name' },
    { title: '手机', dataIndex: 'phone' },
    {
      title: '角色',
      dataIndex: 'roles',
      render: (v: string[]) => (v?.length ? v.map((r) => <Tag key={r}>{roleLabel(r)}</Tag>) : '-'),
    },
  ];

  if (!groupId) {
    return <Empty description="缺少群标识" />;
  }

  const canLoadMore = !searched && messages.length > 0 && messages.length % PAGE_SIZE === 0;

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/projects')}>
          返回项目
        </Button>
        <Button icon={<ReloadOutlined />} onClick={() => void loadLatest()}>
          刷新
        </Button>
      </Space>

      <Descriptions
        bordered
        size="small"
        column={3}
        style={{ marginBottom: 16 }}
        items={[
          { key: 'name', label: '群名称', children: groupName },
          { key: 'id', label: '群 ID', children: groupId },
          { key: 'project', label: '所属项目', children: projectName ?? '-' },
        ]}
      />

      <Tabs
        items={[
          {
            key: 'messages',
            label: '聊天记录',
            children: (
              <div>
                <Space style={{ marginBottom: 16 }}>
                  <Input
                    placeholder="关键字"
                    allowClear
                    style={{ width: 200 }}
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    onPressEnter={handleSearch}
                  />
                  <DatePicker.RangePicker
                    value={range}
                    onChange={(v) => setRange(v as [dayjs.Dayjs, dayjs.Dayjs] | null)}
                  />
                  <Button type="primary" icon={<SearchOutlined />} onClick={handleSearch}>
                    检索
                  </Button>
                </Space>
                <Table
                  rowKey="id"
                  columns={messageColumns}
                  dataSource={messages}
                  loading={loading || loadingMore}
                  pagination={false}
                  scroll={{ x: 900 }}
                />
                <div style={{ marginTop: 12, textAlign: 'center' }}>
                  {canLoadMore ? (
                    <Button onClick={handleLoadMore} loading={loadingMore}>
                      加载更早消息
                    </Button>
                  ) : (
                    <Typography.Text type="secondary">
                      {messages.length === 0 ? '暂无消息' : searched ? '检索结果' : '已到最早消息'}
                    </Typography.Text>
                  )}
                </div>
              </div>
            ),
          },
          {
            key: 'members',
            label: `群成员 (${members.length})`,
            children: (
              <Table
                rowKey="userId"
                columns={memberColumns}
                dataSource={members}
                pagination={{ pageSize: 20 }}
              />
            ),
          },
        ]}
      />
    </div>
  );
}
