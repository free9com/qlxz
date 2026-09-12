const api = require('../../utils/api');
const { ensureLogin, getUserId } = require('../../utils/auth');
const { roleLabel, taskTypeLabel, statusLabel } = require('../../utils/roles');

const POLL_INTERVAL = 3000; // 轮询间隔（毫秒）

Page({
  data: {
    groupId: null,
    groupName: '',
    myId: null, // 当前用户 id，用于气泡左右对齐
    messages: [],
    inputValue: '',
    lastId: 0, // 已拉取的最大消息 id（游标）
    sending: false,
    panelVisible: false, // @面板是否可见
    panel: { roles: [], actions: [], todos: [] }, // @面板数据
    panelLoading: false,
  },

  onLoad(options) {
    const groupId = Number(options.groupId);
    this.setData({
      groupId,
      groupName: decodeURIComponent(options.name || ''),
      myId: getUserId(),
    });
    wx.setNavigationBarTitle({ title: decodeURIComponent(options.name || '聊天') });
  },

  onShow() {
    this.startPolling();
    this.loadInitial();
  },

  onHide() {
    this.stopPolling();
  },

  onUnload() {
    this.stopPolling();
  },

  // ---------------------------------------------------------------- 拉取

  async loadInitial() {
    try {
      await ensureLogin();
      const list = await api.listMessages(this.data.groupId, { limit: 50 });
      // listMessages 无游标时返回倒序，翻转为正序展示。
      const messages = [...list].reverse().map((m) => this.normalize(m));
      const lastId = messages.length ? messages[messages.length - 1].id : 0;
      this.setData({ messages, lastId });
      this.scrollToBottom();
      this.markRead();
    } catch (err) {
      console.error('加载消息失败', err);
    }
  },

  async poll() {
    if (this.data.lastId === 0) return;
    try {
      const list = await api.listMessages(this.data.groupId, { after: this.data.lastId });
      if (list.length) {
        const messages = this.data.messages.concat(list.map((m) => this.normalize(m)));
        const lastId = list[list.length - 1].id;
        this.setData({ messages, lastId });
        this.scrollToBottom();
        this.markRead();
      }
    } catch (err) {
      // 轮询失败静默，下轮重试。
    }
  },

  // 归一化消息：卡片消息解析出标题/状态便于 wxml 展示。
  normalize(m) {
    if (m.type === 'ORDER_CARD') {
      try {
        const meta = JSON.parse(m.content || '{}');
        m.cardTitle = `[${taskTypeLabel(meta.taskType)}] ${meta.taskName || ''}`;
        m.cardStatus = statusLabel(meta.status);
      } catch (e) {
        m.cardTitle = '[工单]';
      }
    }
    return m;
  },

  async markRead() {
    try {
      await api.markRead(this.data.groupId);
    } catch (err) {
      // 忽略。
    }
  },

  startPolling() {
    this.stopPolling();
    this._timer = setInterval(() => this.poll(), POLL_INTERVAL);
  },

  stopPolling() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  },

  scrollToBottom() {
    // 延迟到渲染后滚动。
    wx.nextTick(() => {
      wx.pageScrollTo({ scrollTop: 999999, duration: 150 });
    });
  },

  // ---------------------------------------------------------------- 发送

  async sendText() {
    const content = this.data.inputValue.trim();
    if (!content || this.data.sending) return;
    this.setData({ sending: true });
    try {
      await ensureLogin();
      await api.sendText(this.data.groupId, content);
      this.setData({ inputValue: '' });
      // 立即轮询拉取自己刚发的消息。
      await this.poll();
    } catch (err) {
      wx.showToast({ title: err.message || '发送失败', icon: 'none' });
    } finally {
      this.setData({ sending: false });
    }
  },

  chooseImage() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      success: async (res) => {
        const filePath = res.tempFilePaths[0];
        wx.showLoading({ title: '发送中' });
        try {
          await ensureLogin();
          // 上传图片并发送媒体消息。
          await api.sendImage(this.data.groupId, filePath);
          wx.hideLoading();
          await this.poll();
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: err.message || '发送失败', icon: 'none' });
        }
      },
    });
  },

  previewImage(e) {
    const { url } = e.currentTarget.dataset;
    if (url) {
      wx.previewImage({ urls: [url] });
    }
  },

  // ---------------------------------------------------------------- @面板

  // 输入框内容变化：检测键入 @ 时弹出面板。
  onInput(e) {
    const value = e.detail.value;
    this.setData({ inputValue: value });
    // 仅当刚键入 @（以 @ 结尾且长度较上次+1）时弹出面板。
    if (value.endsWith('@')) {
      this.openPanel();
    }
  },

  // 点击 @ 按钮。
  tapAt() {
    this.openPanel();
  },

  async openPanel() {
    if (this.data.panelVisible) return;
    this.setData({ panelVisible: true, panelLoading: true });
    try {
      await ensureLogin();
      const panel = await api.getPanel(this.data.groupId);
      // WXML 表达式不支持函数调用，展示文案在这里预拼（与 task-detail 的 _typeLabel 同一套做法）。
      panel._todos = (panel.todos || []).map((t) => ({
        ...t,
        title: `[${taskTypeLabel(t.taskType)}] ${t.taskName || ''}`,
        subLabel:
          t.kind === 'FILL_SEGMENT'
            ? '待填写工程量'
            : t.kind === 'SIGN'
              ? `待签署 · ${roleLabel(t.role)}`
              : `待审批 · ${roleLabel(t.role)}`,
      }));
      this.setData({ panel, panelLoading: false });
    } catch (err) {
      this.setData({ panelLoading: false });
      wx.showToast({ title: err.message || '加载面板失败', icon: 'none' });
    }
  },

  closePanel() {
    this.setData({ panelVisible: false });
  },

  noop() {},

  // 处理待办（点击进入详情）。
  tapTodo(e) {
    const { taskId } = e.currentTarget.dataset;
    this.closePanel();
    wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${taskId}` });
  },

  // 发起单据（点击进入表单页）。
  tapAction(e) {
    const { type, kind } = e.currentTarget.dataset;
    this.closePanel();
    // 项目管理员「派发免费工单」：走 B 线手动生成，直接落 PENDING_CONFIRM 待班长确认，
    // 与班长的「发起任务单」（草稿后自行提交）区分开。
    const nameParam = `&name=${encodeURIComponent(this.data.groupName || '')}`;
    if (kind === 'ADMIN_GENERATE') {
      wx.navigateTo({
        url: `/pages/task-form/task-form?groupId=${this.data.groupId}&admin=1${nameParam}`,
      });
      return;
    }
    wx.navigateTo({
      url: `/pages/task-form/task-form?groupId=${this.data.groupId}&type=${type}${nameParam}`,
    });
  },

  // 点击工单卡片。
  tapCard(e) {
    const { refTaskId } = e.currentTarget.dataset;
    if (refTaskId) {
      wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${refTaskId}` });
    }
  },

});
