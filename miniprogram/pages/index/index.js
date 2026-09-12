const api = require('../../utils/api');
const { ensureLogin, login, getToken } = require('../../utils/auth');

Page({
  data: {
    groups: [],
    loading: false,
    error: '',
    loggedIn: false,
    loggingIn: false,
  },

  onShow() {
    this.refreshAccount();
    this.loadGroups();
  },

  onPullDownRefresh() {
    this.loadGroups().finally(() => wx.stopPullDownRefresh());
  },

  /** 同步本地登录态到页面数据（账号详情见「我的」页）。 */
  refreshAccount() {
    const loggedIn = !!getToken();
    this.setData({ loggedIn });
  },

  async loadGroups() {
    this.setData({ loading: true, error: '' });
    try {
      const session = await ensureLogin();
      this.refreshAccount();
      // 用户主动退出：停在登录引导，不发请求。
      if (!session.token && session.status === 'LOGGED_OUT') {
        this.setData({ groups: [], loading: false });
        this.syncUnreadBadge([]);
        return;
      }
      // PENDING / DISABLED：无 token，不再继续请求群列表（否则会 401 重试循环）。
      if (!session.token) {
        this.setData({
          error: '账号待激活，请联系管理员在 PC 后台开通',
          groups: [],
          loading: false,
        });
        return;
      }
      const groups = await api.listGroups();
      // 补充显示用字段：最后消息摘要。
      const normalized = groups.map((g) => ({
        ...g,
        preview: this.previewOf(g.lastMessage),
      }));
      this.setData({ groups: normalized, loading: false });
      this.syncUnreadBadge(normalized);
    } catch (err) {
      this.setData({ error: err.message || '加载失败', loading: false });
    }
  },

  /** 手动登录：wx.login 取 code → 后端换 token。 */
  async handleLogin() {
    if (this.data.loggingIn) return;
    this.setData({ loggingIn: true, error: '' });
    try {
      const session = await login();
      this.refreshAccount();
      if (!session.token) {
        this.setData({ groups: [], error: '账号待激活，请联系管理员在 PC 后台开通' });
        return;
      }
      wx.showToast({ title: '登录成功', icon: 'success' });
      await this.loadGroups();
    } catch (err) {
      this.setData({ error: err.message || '登录失败' });
    } finally {
      this.setData({ loggingIn: false });
    }
  },

  /** 把未读总数同步到「消息」tab（超过 99 显示 99+）。 */
  syncUnreadBadge(groups) {
    const total = (groups || []).reduce((sum, g) => sum + (Number(g.unread) || 0), 0);
    try {
      if (total > 0) {
        wx.setTabBarBadge({ index: 0, text: total > 99 ? '99+' : String(total) });
      } else {
        wx.removeTabBarBadge({ index: 0 });
      }
    } catch (err) {
      // 非 tabBar 页面或低版本基础库：忽略。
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
    if (!getToken()) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: `/pages/chat/chat?groupId=${id}&name=${encodeURIComponent(name)}`,
    });
  },
});
