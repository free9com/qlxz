import { useCallback, useEffect, useState } from 'react';
import { Button, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag, message } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import {
  createCompany,
  deleteCompany,
  listCompanies,
  updateCompany,
} from '../api/admin';
import type { Company, CompanySide } from '../api/types';
import ExcelActions from '../components/ExcelActions';

export default function Companies() {
  const [items, setItems] = useState<Company[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listCompanies());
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

  const openEdit = (c: Company) => {
    setEditing(c);
    form.setFieldsValue(c);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editing) {
      await updateCompany(editing.id, values);
    } else {
      await createCompany(values);
    }
    message.success('已保存');
    setModalOpen(false);
    void load();
  };

  const handleDelete = async (id: number) => {
    await deleteCompany(id);
    message.success('已删除');
    void load();
  };

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    { title: '单位名称', dataIndex: 'name' },
    {
      title: '公司性质',
      dataIndex: 'side',
      width: 100,
      render: (side: CompanySide) =>
        side === 'PARTY_A' ? <Tag color="blue">甲方</Tag> : <Tag color="green">乙方</Tag>,
    },
    { title: '合同编号', dataIndex: 'contractNo' },
    {
      title: '联系人及联系方式',
      dataIndex: 'contactPerson',
      render: (v: string | null) => v ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: Company) => (
        <Space>
          <a onClick={() => openEdit(record)}>编辑</a>
          <Popconfirm title="确认删除？" onConfirm={() => handleDelete(record.id)}>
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
          新增单位
        </Button>
        <ExcelActions
          exportUrl="/admin/companies/export"
          importUrl="/admin/companies/import"
          onImported={load}
        />
      </Space>
      <Table rowKey="id" columns={columns} dataSource={items} loading={loading} pagination={{ pageSize: 20 }} />

      <Modal
        title={editing ? '编辑单位' : '新增单位'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="单位名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="side"
            label="公司性质"
            initialValue="PARTY_B"
            rules={[{ required: true, message: '请选择公司性质' }]}
          >
            <Select
              options={[
                { value: 'PARTY_A', label: '甲方' },
                { value: 'PARTY_B', label: '乙方（外协）' },
              ]}
            />
          </Form.Item>
          <Form.Item name="contractNo" label="合同编号">
            <Input />
          </Form.Item>
          <Form.Item name="contactPerson" label="联系人及联系方式">
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
