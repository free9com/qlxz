const api = require('../../utils/api');
const { ensureLogin, getUserId, getRoles } = require('../../utils/auth');
const { taskTypeLabel, statusLabel, roleLabel } = require('../../utils/roles');

const TASK_TYPE = {
  APPROVAL: 1,
  TASK: 2,
  QUANTITY: 3,
  ACCEPTANCE: 4,
};

/** 单据②③④签署角色（与后端 SIGN_ROLES_* 对齐）。 */
const SIGN_ROLES = {
  2: ['CONTRACTOR_LEADER', 'OWNER_SITE_REP', 'SITE_LEADER'],
  3: ['CONTRACTOR_LEADER', 'OWNER_SITE_REP', 'SITE_LEADER'],
  4: ['CONTRACTOR_WORKER', 'CONTRACTOR_LEADER', 'OWNER_SITE_REP', 'SITE_LEADER', 'DEPT_MANAGER_SUPERVISING'],
};

/** 下游单据类型：①→②→③→④ 逐级承接（B 线从 ② 起步，同一条链）。 */
const NEXT_TYPE = {
  [TASK_TYPE.APPROVAL]: TASK_TYPE.TASK,
  [TASK_TYPE.TASK]: TASK_TYPE.QUANTITY,
  [TASK_TYPE.QUANTITY]: TASK_TYPE.ACCEPTANCE,
};

Page({
  data: {
    id: null,
    myId: null,
    myRoles: [],
    detail: null, // { task, steps, signatures, segments, attachments, company, upstream, downstream }
    loading: true,
    // 生成下游单据（带 parentId 跳表单页，下游自动承接本单数据）
    nextType: null,
    nextTypeLabel: '',
    canCreateNext: false,
    // 签名弹层
    signVisible: false,
    signRole: '', // 当前签名角色
    // 审批弹层
    approveVisible: false,
    approveRole: '',
    pendingRole: '',
    approveComment: '',
    // 分段编辑
    segDraft: '', // 自己段落草稿
    // 可执行动作标记
    canSubmit: false,
    canWithdraw: false,
    canApprove: false, // 当前 pending 节点角色在我的角色里
    canSign: [], // 我可签的角色列表（未签）
    canComplete: false,
    canEditSegment: false, // 单据③且我是可编辑角色
    canConfirm: false, // B 线：班长确认管理员/定时派发的工单
  },

  onLoad(options) {
    this.setData({ id: Number(options.id), myId: getUserId(), myRoles: getRoles() });
  },

  onShow() {
    this.loadDetail();
  },

  /** 跳转到上游/下游单据详情。 */
  tapLineage(e) {
    const id = Number(e.currentTarget.dataset.id);
    if (!id) return;
    wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${id}` });
  },

  /** 由本单生成下游单据（带 parentId，下游自动承接本单数据）。 */
  createDownstream() {
    const { id, nextType, detail } = this.data;
    if (!id || !nextType || !detail) return;
    wx.navigateTo({
      url: `/pages/task-form/task-form?groupId=${detail.task.groupId}&type=${nextType}&parentId=${id}`,
    });
  },

  async loadDetail() {
    this.setData({ loading: true });
    try {
      await ensureLogin();
      const detail = await api.getTask(this.data.id);
      const task = detail.task;
      const myRoles = this.data.myRoles;
      const myId = this.data.myId;

      // 为展示补齐中文标签。
      detail._typeLabel = taskTypeLabel(task.type);
      detail._statusLabel = statusLabel(task.status);
      detail._steps = (detail.steps || []).map((s) => ({
        ...s,
        roleLabel: roleLabel(s.stepRole),
        actionLabel: s.action === 'APPROVED' ? '已通过' : s.action === 'REJECTED' ? '已驳回' : '待处理',
      }));
      detail._signatures = (detail.signatures || []).map((s) => ({ ...s, roleLabel: roleLabel(s.role) }));
      detail._segments = (detail.segments || []).map((s) => ({
        ...s,
        isMine: s.authorId === myId,
      }));
      // 单据链路：上游为承接来源（①→②→③→④ / B 线 ②→③→④），下游为由本单承接产生的单据。
      detail._upstream = detail.upstream
        ? {
            ...detail.upstream,
            typeLabel: taskTypeLabel(detail.upstream.type),
            statusLabel: statusLabel(detail.upstream.status),
          }
        : null;
      detail._downstream = (detail.downstream || []).map((d) => ({
        ...d,
        typeLabel: taskTypeLabel(d.type),
        statusLabel: statusLabel(d.status),
      }));

      // 动作判断。
      const canSubmit = task.status === 'DRAFT' && task.creatorId === myId;
      const canWithdraw = task.status === 'IN_PROGRESS' && task.creatorId === myId;

      // 审批：当前 pending 节点角色在我的角色里。
      let canApprove = false;
      let pendingRole = '';
      if (task.type === TASK_TYPE.APPROVAL && task.status === 'IN_PROGRESS') {
        const pending = detail._steps.find((s) => s.action === 'PENDING');
        if (pending && myRoles.includes(pending.stepRole)) {
          canApprove = true;
          pendingRole = pending.stepRole;
        }
      }

      // 签名：我可签的未签角色。
      const signRoles = SIGN_ROLES[task.type] || [];
      const signedRoles = new Set((detail.signatures || []).map((s) => s.role));
      const canSign = signRoles.filter((r) => myRoles.includes(r) && !signedRoles.has(r));

      // 完成签署：发起人（班长）可触发。
      const canComplete = task.status === 'IN_PROGRESS' && task.type !== TASK_TYPE.APPROVAL && task.creatorId === myId;

      // 分段编辑：单据③且我是可编辑角色。
      const editRoles = ['REPAIR_LEADER', 'CONTRACTOR_LEADER', 'CONTRACTOR_WORKER', 'OWNER_SITE_REP', 'SITE_LEADER'];
      const canEditSegment = task.type === TASK_TYPE.QUANTITY && myRoles.some((r) => editRoles.includes(r));

      // B 线：管理员/定时生成的工单停留在 PENDING_CONFIRM，由维修班长确认后正式派发。
      const canConfirm =
        task.status === 'PENDING_CONFIRM' && myRoles.includes('REPAIR_LEADER');

      // 生成下游单据：本单已完成（含已归档）→ 班长可发起下一环，下游承接本单数据。
      const nextType = NEXT_TYPE[task.type] || null;
      const settled = task.status === 'COMPLETED' || task.status === 'ARCHIVED';
      const canCreateNext = !!nextType && settled && myRoles.includes('REPAIR_LEADER');

      const mine = detail._segments.find((s) => s.isMine);
      this.setData({
        detail,
        segDraft: mine ? mine.content || '' : '',
        canSubmit,
        canWithdraw,
        canApprove,
        pendingRole,
        canSign,
        canComplete,
        canEditSegment,
        canConfirm,
        nextType,
        nextTypeLabel: nextType ? taskTypeLabel(nextType) : '',
        canCreateNext,
        loading: false,
      });
    } catch (err) {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    }
  },

  // ---------------------------------------------------------------- 操作按钮

  // 提交（草稿 → 审批/签署中）
  async submit() {
    try {
      await ensureLogin();
      await api.submitTask(this.data.id);
      wx.showToast({ title: '已提交', icon: 'success' });
      this.loadDetail();
    } catch (err) {
      wx.showToast({ title: err.message || '提交失败', icon: 'none' });
    }
  },

  // B 线：维修班长确认派发（PENDING_CONFIRM → IN_PROGRESS）
  async confirm() {
    try {
      await ensureLogin();
      await api.confirmTask(this.data.id);
      wx.showToast({ title: '已确认派发', icon: 'success' });
      this.loadDetail();
    } catch (err) {
      wx.showToast({ title: err.message || '确认失败', icon: 'none' });
    }
  },

  // 撤回
  async withdraw() {
    try {
      await ensureLogin();
      await api.withdrawTask(this.data.id);
      wx.showToast({ title: '已撤回', icon: 'success' });
      this.loadDetail();
    } catch (err) {
      wx.showToast({ title: err.message || '撤回失败', icon: 'none' });
    }
  },

  // 打开审批弹层
  openApprove() {
    this.setData({ approveVisible: true, approveRole: this.data.pendingRole, approveComment: '' });
  },
  onApproveComment(e) {
    this.setData({ approveComment: e.detail.value });
  },
  noop() {},
  closeApprove() {
    this.setData({ approveVisible: false });
  },
  async doApprove(e) {
    const approve = e.currentTarget.dataset.approve === 'true';
    try {
      await ensureLogin();
      await api.approveTask(this.data.id, this.data.approveRole, approve, this.data.approveComment);
      wx.showToast({ title: approve ? '已通过' : '已驳回', icon: 'success' });
      this.setData({ approveVisible: false });
      this.loadDetail();
    } catch (err) {
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    }
  },

  // 打开签名弹层
  openSign(e) {
    const role = e.currentTarget.dataset.role;
    this.setData({ signVisible: true, signRole: role });
  },
  closeSign() {
    this.setData({ signVisible: false });
  },
  // canvas 签名回调（由 sign-canvas 组件触发）
  async onSignSubmit(e) {
    const filePath = e.detail.filePath;
    try {
      await ensureLogin();
      const res = await api.uploadSignature(filePath);
      await api.signTask(this.data.id, this.data.signRole, res.key);
      wx.showToast({ title: '已签名', icon: 'success' });
      this.setData({ signVisible: false });
      this.loadDetail();
    } catch (err) {
      wx.showToast({ title: err.message || '签名失败', icon: 'none' });
    }
  },

  // 完成签署
  async complete() {
    try {
      await ensureLogin();
      await api.completeTask(this.data.id);
      wx.showToast({ title: '已完成后', icon: 'success' });
      this.loadDetail();
    } catch (err) {
      wx.showToast({ title: err.message || '完成失败', icon: 'none' });
    }
  },

  // ---------------------------------------------------------------- 分段编辑

  onSegInput(e) {
    this.setData({ segDraft: e.detail.value });
  },
  async saveSegment() {
    try {
      await ensureLogin();
      await api.upsertSegment(this.data.id, this.data.segDraft);
      wx.showToast({ title: '已保存', icon: 'success' });
      this.loadDetail();
    } catch (err) {
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  },

  // ---------------------------------------------------------------- 附件上传

  async chooseAttachment() {
    const task = this.data.detail.task;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image', 'video'],
      success: async (res) => {
        const f = res.tempFiles[0];
        const kind = f.fileType === 'video' ? 'VIDEO' : 'IMAGE';
        wx.showLoading({ title: '上传中' });
        try {
          await ensureLogin();
          await api.uploadAttachment(this.data.id, kind, f.tempFilePath);
          wx.hideLoading();
          wx.showToast({ title: '已上传', icon: 'success' });
          this.loadDetail();
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: err.message || '上传失败', icon: 'none' });
        }
      },
    });
  },

  // 判断当前用户是否有可执行动作（供 wxml 显示按钮）。
  // 由 wxml 直接依据 detail 数据 + myId 判断，此处提供辅助。
});
