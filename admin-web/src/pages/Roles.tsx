import { useCallback, useEffect, useState } from 'react';
import { Space, Table, Tag } from 'antd';
import { listRoles } from '../api/admin';
import type { Role } from '../api/types';
import ExcelActions from '../components/ExcelActions';

export default function Roles() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(false);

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

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '角色名称', dataIndex: 'name' },
    {
      title: '角色编码',
      dataIndex: 'code',
      render: (v: string) => <Tag>{v}</Tag>,
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16, justifyContent: 'space-between', width: '100%' }}>
        <span>系统角色（预置，不可增删）</span>
        <ExcelActions exportUrl="/admin/roles/export" disableImport />
      </Space>
      <Table rowKey="id" columns={columns} dataSource={roles} loading={loading} pagination={false} />
    </div>
  );
}
