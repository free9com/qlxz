import { TaskType } from '../domain/task.entity';

/**
 * 签名渲染数据（含签名人姓名与图片 Buffer）。
 */
export interface SignatureRender {
  /** 签署角色编码 */
  role: string;
  /** 签名人姓名 */
  name: string;
  /** 签名图（PNG）Buffer，可能为空（缺图时降级为姓名） */
  image: Buffer | null;
  /** 签署时间 */
  signedAt: Date;
}

/**
 * 审批节点渲染数据（单据①审批链）。
 */
export interface ApprovalRender {
  /** 节点角色编码 */
  role: string;
  /** 处理人姓名（空=未处理） */
  name: string;
  /** 审批意见 */
  comment: string | null;
  /** 处理时间 */
  actedAt: Date | null;
}

/**
 * 附件渲染数据（图片/盖章件，用于附件页）。
 */
export interface AttachmentRender {
  kind: 'IMAGE' | 'VIDEO' | 'SEAL';
  key: string;
  /** 图片 Buffer（仅 IMAGE/SEAL 可嵌入 PDF；VIDEO 仅列说明） */
  data: Buffer | null;
  createdAt: Date;
}

/**
 * PDF 渲染聚合视图。由 ArchiveService 组装（含签名图/附件 Buffer），
 * 渲染器纯函数式，便于单测。
 */
export interface ArchiveData {
  task: {
    type: TaskType;
    orderNo: string;
    taskName: string;
    taskCategory: string;
    plannedStartAt: Date | null;
    siteLocation: string;
    contractNo: string;
    contractorName: string;
    settlementMethod: string;
    taskContent: string | null;
    amountEstimate: string | null;
    handlingDept: string;
    handlerName: string;
    acceptanceAt: Date | null;
    constructionDuration: string;
    acceptanceContent: string | null;
    defectRecord: string | null;
    acceptanceOpinion: string | null;
    acceptanceConclusion: string | null;
    /** 创建/提交时间，用于"时间"栏 */
    createdAt: Date;
  };
  /** 单据①审批链（其余单据为空数组） */
  approvals: ApprovalRender[];
  /** 签署记录 */
  signatures: SignatureRender[];
  /** 单据③段落（按 seq 排序，含作者姓名） */
  segments: { authorName: string; content: string | null }[];
  /** 附件（图片/盖章件） */
  attachments: AttachmentRender[];
  /** 是否 <5万（影响审批单"分管领导/总经理"栏位） */
  belowThreshold: boolean;
}
