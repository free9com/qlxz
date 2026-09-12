import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Descriptions,
  Modal,
  Row,
  Space,
  Table,
  Tag,
  Timeline,
  Input,
  message,
} from 'antd';
import { ArrowLeftOutlined, DownloadOutlined } from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import { approveTask, downloadPdfUrl, getTaskDetail } from '../api/admin';
import type { ApprovalStep, TaskDetail } from '../api/types';
import {
  TASK_STATUS_COLORS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  roleLabel,
} from '../constants';

export default function TaskDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [approveModal, setApproveModal] = useState(false);
  const [comment, setComment] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      setDetail(await getTaskDetail(Number(id)));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!detail) {
    return null;
  }

  // upstream/downstream 给默认值：后端老版本或异常响应时不至于白屏。
  const {
    task,
    steps,
    signatures,
    segments,
    attachments,
    company,
    upstream = null,
    downstream = [],
  } = detail;

  // 当前待审批节点（审批单的 PENDING 第一步）。
  const pendingStep = steps.find((s) => s.action === 'PENDING');

  const handleApprove = async (approve: boolean) => {
    if (!pendingStep) return;
    try {
      await approveTask(task.id, {
        role: pendingStep.stepRole,
        approve,
        comment: comment || undefined,
      });
      message.success(approve ? '已通过' : '已驳回');
      setApproveModal(false);
      setComment('');
      void load();
    } catch {
      // 拦截器已提示。
    }
  };

  const handleDownload = async () => {
    try {
      const url = await downloadPdfUrl(task.id);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${task.orderNo || task.id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      message.error('下载失败，可能尚未归档');
    }
  };

  const stepColumns = [
    { title: '顺序', dataIndex: 'seq', width: 60 },
    { title: '节点角色', dataIndex: 'stepRole', render: (v: string) => roleLabel(v) },
    {
      title: '状态',
      dataIndex: 'action',
      render: (v: string) => {
        const map: Record<string, { c: string; t: string }> = {
          PENDING: { c: 'processing', t: '待处理' },
          APPROVED: { c: 'success', t: '已通过' },
          REJECTED: { c: 'error', t: '已驳回' },
        };
        return <Tag color={map[v]?.c}>{map[v]?.t}</Tag>;
      },
    },
    { title: '意见', dataIndex: 'comment', render: (v: string | null) => v ?? '-' },
    {
      title: '处理时间',
      dataIndex: 'actedAt',
      render: (v: string | null) => (v ? new Date(v).toLocaleString('zh-CN') : '-'),
    },
  ];

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/tasks')}>
          返回
        </Button>
        <Button icon={<DownloadOutlined />} onClick={handleDownload}>
          下载 PDF
        </Button>
        {pendingStep && (
          <Space>
            <Button type="primary" onClick={() => setApproveModal(true)}>
              审批通过/驳回
            </Button>
          </Space>
        )}
      </Space>

      <Card title="工单信息" style={{ marginBottom: 16 }}>
        <Descriptions bordered column={3} size="small">
          <Descriptions.Item label="编号">{task.orderNo || '-'}</Descriptions.Item>
          <Descriptions.Item label="类型">
            <Tag color="blue">{TASK_TYPE_LABELS[task.type]}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="状态">
            <Tag color={TASK_STATUS_COLORS[task.status]}>{TASK_STATUS_LABELS[task.status]}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="任务名称">{task.taskName || '-'}</Descriptions.Item>
          <Descriptions.Item label="任务类别">{task.taskCategory || '-'}</Descriptions.Item>
          <Descriptions.Item label="金额估算">{task.amountEstimate ? `¥${task.amountEstimate}` : '-'}</Descriptions.Item>
          <Descriptions.Item label="是否免费工单">
            {task.isFree ? <Tag color="green">免费（免审批）</Tag> : <Tag color="orange">付费</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="外协单位">{company?.name ?? '-'}</Descriptions.Item>
          <Descriptions.Item label="合同编号">{task.contractNo || company?.contractNo || '-'}</Descriptions.Item>
          <Descriptions.Item label="结算方式">{task.settlementMethod || '-'}</Descriptions.Item>
          <Descriptions.Item label="经办部门">{task.handlingDept || '-'}</Descriptions.Item>
          <Descriptions.Item label="经办人">{task.handlerName || '-'}</Descriptions.Item>
          <Descriptions.Item label="计划开始">{task.plannedStartAt ? new Date(task.plannedStartAt).toLocaleDateString('zh-CN') : '-'}</Descriptions.Item>
          <Descriptions.Item label="现场位置" span={3}>{task.siteLocation || '-'}</Descriptions.Item>
          <Descriptions.Item label="任务内容" span={3}>{task.taskContent || '-'}</Descriptions.Item>
        </Descriptions>
      </Card>

      {(upstream || downstream.length > 0) && (
        <Card title="单据链路" size="small" style={{ marginBottom: 16 }}>
          {upstream && (
            <div style={{ padding: '4px 0' }}>
              <Tag>上游</Tag>
              <Button type="link" size="small" onClick={() => navigate(`/tasks/${upstream.id}`)}>
                {TASK_TYPE_LABELS[upstream.type]} {upstream.orderNo || '未编号'}
              </Button>
              <span style={{ color: '#999' }}>{TASK_STATUS_LABELS[upstream.status]}</span>
            </div>
          )}
          {downstream.map((d) => (
            <div key={d.id} style={{ padding: '4px 0' }}>
              <Tag>下游</Tag>
              <Button type="link" size="small" onClick={() => navigate(`/tasks/${d.id}`)}>
                {TASK_TYPE_LABELS[d.type]} {d.orderNo || '未编号'}
              </Button>
              <span style={{ color: '#999' }}>{TASK_STATUS_LABELS[d.status]}</span>
            </div>
          ))}
        </Card>
      )}

      <Row gutter={16}>
        <Col span={12}>
          <Card title="审批链" size="small" style={{ marginBottom: 16 }}>
            {steps.length > 0 ? (
              <Table rowKey="id" columns={stepColumns} dataSource={steps} pagination={false} size="small" />
            ) : (
              <Timeline
                items={
                  signatures.length > 0
                    ? signatures.map((s) => ({
                        children: `${roleLabel(s.role)} · ${new Date(s.signedAt).toLocaleString('zh-CN')}`,
                      }))
                    : [{ children: '暂无审批/签署记录' }]
                }
              />
            )}
          </Card>
        </Col>
        <Col span={12}>
          <Card title="签名记录" size="small" style={{ marginBottom: 16 }}>
            {signatures.length > 0 ? (
              <Timeline
                items={signatures.map((s) => ({
                  children: `${roleLabel(s.role)} · ${new Date(s.signedAt).toLocaleString('zh-CN')}`,
                }))}
              />
            ) : (
              <span style={{ color: '#999' }}>暂无签名</span>
            )}
          </Card>
        </Col>
      </Row>

      {segments.length > 0 && (
        <Card title="工程量填写段落" size="small" style={{ marginBottom: 16 }}>
          {segments.map((s) => (
            <div key={s.id} style={{ padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}>
              <Tag>段落 #{s.seq}</Tag>
              <span>{s.content}</span>
            </div>
          ))}
        </Card>
      )}

      {attachments.length > 0 && (
        <Card title="附件" size="small">
          <Space wrap>
            {attachments.map((a) => (
              <Tag key={a.id} color={a.kind === 'SEAL' ? 'gold' : 'blue'}>
                {a.kind === 'IMAGE' ? '图片' : a.kind === 'VIDEO' ? '录像' : '盖章件'}
                {a.watermarked ? '（已水印）' : ''}
              </Tag>
            ))}
          </Space>
        </Card>
      )}

      <Modal
        title="审批操作"
        open={approveModal}
        onCancel={() => setApproveModal(false)}
        footer={
          <Space>
            <Button danger onClick={() => handleApprove(false)}>
              驳回
            </Button>
            <Button type="primary" onClick={() => handleApprove(true)}>
              通过
            </Button>
          </Space>
        }
      >
        <p>
          当前节点角色：<Tag color="blue">{pendingStep ? roleLabel(pendingStep.stepRole) : '-'}</Tag>
        </p>
        <Input.TextArea
          rows={3}
          placeholder="审批意见（可选）"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </Modal>
    </div>
  );
}
