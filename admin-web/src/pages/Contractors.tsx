import { useCallback, useEffect, useState } from 'react';
import { Button, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag, message } from 'antd';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import {
  createContractor,
  deleteContractor,
  listContractors,
  updateContractor,
} from '../api/admin';
import type { Contractor, ContractorSide } from '../api/types';
import ExcelActions from '../components/ExcelActions';

export default function Contractors() {
  const [items, setItems] = useState<Contractor[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Contractor | null>(null);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listContractors());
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

  const openEdit = (c: Contractor) => {
    setEditing(c);
    form.setFieldsValue(c);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editing) {
      await updateContractor(editing.id, values);
    } else {
      await createContractor(values);
    }
    message.success('已保存');
    setModalOpen(false);
    void load();
  };

  const handleDelete = async (id: number) => {
    await deleteContractor(id);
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
      render: (side: ContractorSide) =>
        side === 'PARTY_A' ? <Tag color="blue">甲方</Tag> : <Tag color="green">乙方</Tag>,
    },
    { title: '合同编号', dataIndex: 'contractNo' },
    { title: '联系方式', dataIndex: 'contact' },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: Contractor) => (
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
          新增外协单位
        </Button>
        <ExcelActions
          exportUrl="/admin/contractors/export"
          importUrl="/admin/contractors/import"
          onImported={load}
        />
      </Space>
      <Table rowKey="id" columns={columns} dataSource={items} loading={loading} pagination={{ pageSize: 20 }} />

      <Modal
        title={editing ? '编辑外协单位' : '新增外协单位'}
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
          <Form.Item name="contact" label="联系方式">
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
