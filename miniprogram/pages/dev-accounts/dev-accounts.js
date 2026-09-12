const { devListUsers, devLogin } = require('../../utils/auth');
const { roleLabel } = require('../../utils/roles');

const STATUS_TEXT = {
  ACTIVE: '已激活',
  PENDING: '待激活',
  DISABLED: '已停用',
};

Page({
  data: {
    keyword: '',
    users: [],
    loading: false,
    error: '',
    switching: false,
  },

  onLoad() {
    this.loadUsers();
  },

  onSearchInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  doSearch() {
    this.loadUsers(this.data.keyword);
  },

  async loadUsers(keyword = '') {
    this.setData({ loading: true, error: '' });
    try {
      const list = await devListUsers(keyword);
      const users = list.map((u) => ({
        ...u,
        statusText: STATUS_TEXT[u.status] || u.status,
        roleText: (u.roles || []).map(roleLabel).join('、'),
      }));
      this.setData({ users, loading: false });
    } catch (err) {
      this.setData({ error: err.message || '加载失败', users: [], loading: false });
    }
  },

  /** 点选身份：换取该用户的 token 并存到本地会话，返回后首页自动刷新。 */
  async switchTo(e) {
    if (this.data.switching) return;
    const { id } = e.currentTarget.dataset;
    this.setData({ switching: true });
    try {
      const session = await devLogin({ userId: Number(id) });
      if (!session.token) {
        wx.showToast({
          title: `该账号${STATUS_TEXT[session.status] || '不可用'}，无法模拟`,
          icon: 'none',
        });
        return;
      }
      wx.showToast({ title: '已切换身份', icon: 'success' });
      wx.navigateBack();
    } catch (err) {
      wx.showToast({ title: err.message || '切换失败', icon: 'none' });
    } finally {
      this.setData({ switching: false });
    }
  },
});
