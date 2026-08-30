const api = require('../../utils/api');
const { ensureLogin } = require('../../utils/auth');

Page({
  data: {
    groups: [],
    loading: false,
    error: '',
  },

  onShow() {
    this.loadGroups();
  },

  onPullDownRefresh() {
    this.loadGroups().finally(() => wx.stopPullDownRefresh());
  },

  async loadGroups() {
    this.setData({ loading: true, error: '' });
    try {
      await ensureLogin();
      const groups = await api.listGroups();
      // 补充显示用字段：最后消息摘要。
      const normalized = groups.map((g) => ({
        ...g,
        preview: this.previewOf(g.lastMessage),
      }));
      this.setData({ groups: normalized, loading: false });
    } catch (err) {
      this.setData({ error: err.message || '加载失败', loading: false });
    }
  },

  previewOf(msg) {
    if (!msg) return '暂无消息';
    if (msg.type === 'TEXT') return msg.content || '';
    if (msg.type === 'IMAGE') return '[图片]';
    if (msg.type === 'VIDEO') return '[视频]';
    if (msg.type === 'FILE') return '[文件]';
    if (msg.type === 'ORDER_CARD') return '[工单]';
    return '';
  },

  openChat(e) {
    const { id, name } = e.currentTarget.dataset;
    wx.navigateTo({
      url: `/pages/chat/chat?groupId=${id}&name=${encodeURIComponent(name)}`,
    });
  },
});
