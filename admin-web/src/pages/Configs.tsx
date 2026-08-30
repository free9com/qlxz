import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Form, Input, InputNumber, Space, Table, message } from 'antd';
import { ReloadOutlined, SaveOutlined } from '@ant-design/icons';
import { listConfigs, upsertConfig } from '../api/admin';
import type { ConfigItem } from '../api/types';
import ExcelActions from '../components/ExcelActions';

/** 阈值 key（金额阈值，默认 5 万）。 */
const FEE_THRESHOLD_KEY = 'fee_threshold';

export default function Configs() {
  const [configs, setConfigs] = useState<ConfigItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [threshold, setThreshold] = useState<number | null>(50000);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listConfigs();
      setConfigs(list);
      const t = list.find((c) => c.key === FEE_THRESHOLD_KEY);
      setThreshold(t ? Number(t.value) : 50000);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveThreshold = async () => {
    if (threshold == null) {
      message.warning('请输入阈值');
      return;
    }
    setSaving(true);
    try {
      await upsertConfig(FEE_THRESHOLD_KEY, String(threshold));
      message.success('已保存金额阈值');
      void load();
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '配置键', dataIndex: 'key' },
    { title: '值', dataIndex: 'value' },
    { title: '说明', dataIndex: 'description' },
  ];

  return (
    <div>
      <Card title="审批金额阈值" style={{ marginBottom: 16 }}>
        <Space>
          <span>金额阈值（元）：</span>
          <InputNumber
            min={0}
            step={10000}
            style={{ width: 200 }}
            value={threshold}
            onChange={(v) => setThreshold(v)}
          />
          <Button type="primary" icon={<SaveOutlined />} onClick={saveThreshold} loading={saving}>
            保存
          </Button>
          <span style={{ color: '#999' }}>低于阈值为普通审批链，达到阈值走分管领导/总经理审批链</span>
        </Space>
      </Card>

      <Space style={{ marginBottom: 16, justifyContent: 'space-between', width: '100%' }}>
        <Button icon={<ReloadOutlined />} onClick={load}>
          刷新
        </Button>
        <ExcelActions
          exportUrl="/admin/configs/export"
          importUrl="/admin/configs/import"
          onImported={load}
        />
      </Space>
      <Table rowKey="id" columns={columns} dataSource={configs} loading={loading} pagination={false} />
    </div>
  );
}
