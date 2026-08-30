import { useCallback, useEffect, useState } from 'react';
import { Button, DatePicker, Form, Input, Select, Space, Table, Tag } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { listGroups, searchMessages } from '../api/admin';
import type { ChatMessage } from '../api/types';

interface Group {
  groupId: number;
  name: string;
  projectId: number;
  unread: number;
  lastMessage: ChatMessage | null;
}

const MESSAGE_TYPE_LABELS: Record<string, string> = {
  TEXT: '文本',
  IMAGE: '图片',
  VIDEO: '视频',
  FILE: '文件',
  ORDER_CARD: '工单卡片',
};

export default function ChatSearch() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [groupId, setGroupId] = useState<number | null>(null);
  const [form] = Form.useForm();

  const loadGroups = useCallback(async () => {
    const list = await listGroups();
    setGroups(list);
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const handleSearch = async (values: { keyword?: string; range?: [dayjs.Dayjs, dayjs.Dayjs] }) => {
    if (!groupId) return;
    setLoading(true);
    try {
      const params: Record<string, unknown> = { limit: 200 };
      if (values.keyword) params.keyword = values.keyword;
      if (values.range) {
        params.from = values.range[0].toISOString();
        params.to = values.range[1].toISOString();
      }
      setMessages(await searchMessages(groupId, params));
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '发送者', dataIndex: 'senderId', width: 100, render: (v: number) => `#${v}` },
    {
      title: '类型',
      dataIndex: 'type',
      width: 100,
      render: (v: string) => <Tag>{MESSAGE_TYPE_LABELS[v] ?? v}</Tag>,
    },
    { title: '内容', dataIndex: 'content', render: (v: string | null) => v ?? '-' },
    {
      title: '时间',
      dataIndex: 'createdAt',
      width: 180,
      render: (v: string) => new Date(v).toLocaleString('zh-CN'),
    },
  ];

  return (
    <div>
      <Form layout="inline" style={{ marginBottom: 16 }} onFinish={handleSearch} form={form}>
        <Form.Item>
          <Select
            style={{ width: 220 }}
            placeholder="选择群"
            value={groupId ?? undefined}
            onChange={setGroupId}
            options={groups.map((g) => ({ value: g.groupId, label: g.name }))}
          />
        </Form.Item>
        <Form.Item name="keyword">
          <Input placeholder="关键字" allowClear style={{ width: 200 }} />
        </Form.Item>
        <Form.Item name="range">
          <DatePicker.RangePicker />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" icon={<SearchOutlined />}>
            检索
          </Button>
        </Form.Item>
      </Form>

      <Table rowKey="id" columns={columns} dataSource={messages} loading={loading} pagination={{ pageSize: 20 }} />
    </div>
  );
}
