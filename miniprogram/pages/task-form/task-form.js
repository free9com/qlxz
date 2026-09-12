const api = require('../../utils/api');
const { ensureLogin } = require('../../utils/auth');
const { taskTypeLabel } = require('../../utils/roles');

// 四类单据字段定义（与 form-templates.md 对齐）。
// type: text | number | textarea | picker；picker 提供 options。
const FIELD_DEFS = {
  1: [
    { key: 'taskName', label: '任务名称', type: 'text', required: true },
    { key: 'taskCategory', label: '任务类别', type: 'picker', options: ['维修', '保养', '改造'] },
    { key: 'handlingDept', label: '经办部门', type: 'text' },
    { key: 'handlerName', label: '经办人', type: 'text' },
    { key: 'plannedStartAt', label: '计划实施时间', type: 'date' },
    { key: 'siteLocation', label: '实施地点', type: 'text' },
    { key: 'contractNo', label: '外协单位名称及合同编号', type: 'text' },
    { key: 'settlementMethod', label: '结算方式', type: 'picker', options: ['综合计价法', '固定单价法'] },
    { key: 'taskContent', label: '任务理由/内容/费用估算', type: 'textarea' },
    { key: 'amountEstimate', label: '费用估算金额（元）', type: 'number' },
  ],
  2: [
    { key: 'taskName', label: '任务名称', type: 'text', required: true },
    { key: 'taskCategory', label: '任务类别', type: 'picker', options: ['维修', '保养', '改造'] },
    { key: 'plannedStartAt', label: '计划实施时间', type: 'date' },
    { key: 'settlementMethod', label: '结算方式', type: 'picker', options: ['综合计价法', '固定单价法'] },
    { key: 'taskContent', label: '任务内容/要求', type: 'textarea' },
  ],
  3: [
    { key: 'taskName', label: '任务名称', type: 'text', required: true },
    { key: 'taskCategory', label: '任务类别', type: 'picker', options: ['维修', '保养', '改造'] },
    { key: 'plannedStartAt', label: '实际实施时间', type: 'date' },
    { key: 'siteLocation', label: '实施地点', type: 'text' },
  ],
  4: [
    { key: 'taskName', label: '任务名称', type: 'text', required: true },
    { key: 'acceptanceAt', label: '验收时间', type: 'date' },
    { key: 'constructionDuration', label: '施工工期', type: 'text' },
    { key: 'acceptanceContent', label: '验收内容', type: 'textarea' },
    { key: 'defectRecord', label: '不良记录情况', type: 'textarea' },
    { key: 'acceptanceOpinion', label: '验收情况及意见', type: 'textarea' },
    { key: 'acceptanceConclusion', label: '验收结论', type: 'textarea' },
  ],
};

// 项目管理员「派发免费工单」字段（B 线：跳过单据①，仅需任务名称/类别/内容）。
const ADMIN_FIELDS = [
  { key: 'taskName', label: '任务名称', type: 'text', required: true },
  { key: 'taskCategory', label: '任务类别', type: 'picker', options: ['维修', '保养', '改造'] },
  { key: 'taskContent', label: '任务内容/要求', type: 'textarea' },
];

Page({
  data: {
    groupId: null,
    groupName: '',
    type: null,
    typeLabel: '',
    fields: [],
    form: {}, // 字段值
    submitting: false,
    // 父单据（②③④可携带 parentId）
    parentId: null,
    // 项目管理员派发免费工单模式（区别于班长发起单据）
    isAdmin: false,
  },

  onLoad(options) {
    // 导航栏标题展示群名称（缺省时回退到单据类型）。
    const groupName = decodeURIComponent(options.name || '');
    const isAdmin = options.admin === '1';
    const groupId = Number(options.groupId);
    if (isAdmin) {
      const form = {};
      for (const f of ADMIN_FIELDS) form[f.key] = '';
      this.setData({ isAdmin, groupId, groupName, fields: ADMIN_FIELDS, form, typeLabel: '派发免费工单' });
      wx.setNavigationBarTitle({ title: groupName || '派发免费工单' });
      return;
    }

    const type = Number(options.type);
    const parentId = options.parentId ? Number(options.parentId) : null;
    const fields = FIELD_DEFS[type] || [];
    const form = {};
    for (const f of fields) {
      form[f.key] = '';
    }
    this.setData({ isAdmin, groupId, groupName, type, typeLabel: taskTypeLabel(type), fields, form, parentId });
    wx.setNavigationBarTitle({ title: groupName || taskTypeLabel(type) });
    // 下游单据：把上游可继承的字段预先带出（后端也会继承，这里让用户看得见、可改）。
    if (parentId) {
      this.prefillFromParent(parentId);
    }
  },

  /**
   * 从上游单据带出可继承字段（任务名称/类别/内容/实施地点/计划实施时间）。
   * 失败不阻断手填——后端仍会按 parentId 补齐空值。
   */
  async prefillFromParent(parentId) {
    try {
      await ensureLogin();
      const detail = await api.getTask(parentId);
      const parent = (detail && detail.task) || {};
      const patch = {};
      for (const f of this.data.fields) {
        const v = parent[f.key];
        if (v == null || v === '') continue;
        // 日期字段取 YYYY-MM-DD（picker 需要）。
        patch[`form.${f.key}`] = f.type === 'date' ? String(v).slice(0, 10) : String(v);
      }
      if (Object.keys(patch).length > 0) {
        this.setData(patch);
      }
    } catch {
      // 带出失败忽略，用户手填即可。
    }
  },

  onInput(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [`form.${key}`]: e.detail.value });
  },

  onPickerChange(e) {
    const key = e.currentTarget.dataset.key;
    const field = this.data.fields.find((f) => f.key === key);
    const idx = Number(e.detail.value);
    this.setData({ [`form.${key}`]: field.options[idx] });
  },

  onDateChange(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [`form.${key}`]: e.detail.value });
  },

  async submit() {
    const { groupId, type, form, fields, parentId, submitting, isAdmin } = this.data;
    if (submitting) return;

    // 必填校验。
    for (const f of fields) {
      if (f.required && !form[f.key]) {
        wx.showToast({ title: `请填写${f.label}`, icon: 'none' });
        return;
      }
    }

    // 管理员派发免费工单：直接生成待班长确认的②任务单，无草稿态。
    if (isAdmin) {
      this.setData({ submitting: true });
      try {
        await ensureLogin();
        const task = await api.generateManualTask({
          groupId,
          taskName: form.taskName,
          taskCategory: form.taskCategory,
          taskContent: form.taskContent,
        });
        wx.showToast({ title: '已派发，待班长确认', icon: 'success' });
        setTimeout(() => {
          wx.redirectTo({ url: `/pages/task-detail/task-detail?id=${task.id}` });
        }, 600);
      } catch (err) {
        wx.showToast({ title: err.message || '派发失败', icon: 'none' });
      } finally {
        this.setData({ submitting: false });
      }
      return;
    }

    const payload = {
      type,
      groupId,
      ...form,
    };
    if (parentId) payload.parentId = parentId;
    // 金额转为数字。
    if (payload.amountEstimate != null && payload.amountEstimate !== '') {
      payload.amountEstimate = Number(payload.amountEstimate);
    }

    this.setData({ submitting: true });
    try {
      await ensureLogin();
      const task = await api.createTask(payload);
      wx.showToast({ title: '已创建草稿', icon: 'success' });
      // 进入详情页继续提交/签署。
      setTimeout(() => {
        wx.redirectTo({ url: `/pages/task-detail/task-detail?id=${task.id}` });
      }, 600);
    } catch (err) {
      wx.showToast({ title: err.message || '创建失败', icon: 'none' });
    } finally {
      this.setData({ submitting: false });
    }
  },
});
