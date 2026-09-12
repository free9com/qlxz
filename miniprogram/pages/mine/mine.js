const api = require('../../utils/api');
const { login, logout, getToken, getUser } = require('../../utils/auth');
const { roleLabel, taskTypeLabel, statusLabel } = require('../../utils/roles');

const STATUS_TEXT = {
  ACTIVE: '已激活',
  PENDING: '待激活',
  DISABLED: '已停用',
};

const TABS = [
  { key: 'task', label: '任务' },
  { key: 'history', label: '历史' },
  { key: 'org', label: '组织' },
];

/** 取日期部分（YYYY-MM-DD），避开时区换算导致差一天。 */
function dateText(value) {
  return value ? String(value).slice(0, 10) : '';
}

Page({
  data: {
    loggedIn: false,
    loggingIn: false,
    error: '',
    avatarText: '未',
    nameText: '未登录',
    subText: '登录后即可使用',
    userIdText: '-',
    statusText: '-',
    roles: [],
    devMode: false,

    // ---- 任务 / 历史 / 组织 三个分页 ----
    tabs: TABS,
    tab: 'task',
    taskList: [],
    historyList: [],
    taskLoaded: false,
    historyLoaded: false,
    orgLoaded: false,
    loadingTask: false,
    loadingHistory: false,
    loadingOrg: false,
    org: null, // { company, departments, unassigned, memberCount }
    orgRows: [], // 展开状态渲染用的扁平行
    collapsedIds: [],
  },

  onLoad() {
    // 仅开发版/体验版暴露「模拟登录」入口，正式版隐藏。
    const info = wx.getAccountInfoSync();
    const env = (info && info.miniProgram && info.miniProgram.envVersion) || 'release';
    this.setData({ devMode: env !== 'release' });
  },

  onShow() {
    this.refresh();
    this.loadTab(this.data.tab);
  },

  onPullDownRefresh() {
    const done = () => wx.stopPullDownRefresh();
    const tab = this.data.tab;
    if (tab === 'org') {
      this.loadOrg().then(done, done);
    } else {
      this.loadTasks(tab, true).then(done, done);
    }
  },

  /** 把本地会话（登录态、用户ID、角色）同步到页面数据。 */
  refresh() {
    const user = getUser() || {};
    const loggedIn = !!getToken();
    const roles = (user.roles || []).map(roleLabel);
    const name = user.name || (user.userId ? `用户${user.userId}` : '');
    let sub = loggedIn ? '点击「退出登录」可切换账号' : '登录后即可查看消息与工单';
    // 模拟身份：显式标注，避免把自己当成对方。
    if (loggedIn && user.devAs) sub = '模拟身份，仅开发/体验版可用';

    this.setData({
      loggedIn,
      roles,
      avatarText: loggedIn ? (name ? name[0] : '已') : '未',
      nameText: loggedIn ? name || '已登录' : '未登录',
      subText: sub,
      userIdText: user.userId ? `#${user.userId}` : '-',
      statusText: STATUS_TEXT[user.status] || (loggedIn ? '已激活' : '-'),
    });
  },

  // ---------------------------------------------------------------- 分页切换

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.tab) return;
    this.setData({ tab });
    this.loadTab(tab);
  },

  loadTab(tab) {
    if (tab === 'org') return this.loadOrg();
    return this.loadTasks(tab);
  },

  /** 未登录时清空列表并停在占位提示（不发请求，避免 401 重试）。 */
  clearForGuest(scopeKey) {
    if (scopeKey === 'task') {
      this.setData({ taskList: [], taskLoaded: false, loadingTask: false });
    } else {
      this.setData({ historyList: [], historyLoaded: false, loadingHistory: false });
    }
  },

  // ---------------------------------------------------------------- 任务 / 历史

  /**
   * 拉取工单列表。
   * @param {'task'|'history'} tab 任务=活跃工单；历史=已完成工单
   * @param {boolean} force 下拉刷新时强制重拉
   */
  async loadTasks(tab, force) {
    const scope = tab === 'history' ? 'HISTORY' : 'ACTIVE';
    if (!getToken()) {
      this.clearForGuest(tab);
      return;
    }
    if (!force) {
      if (tab === 'task' && this.data.taskLoaded) return;
      if (tab === 'history' && this.data.historyLoaded) return;
    }
    if (tab === 'task') {
      this.setData({ loadingTask: true });
    } else {
      this.setData({ loadingHistory: true });
    }

    try {
      const list = await api.listMyTasks(scope);
      const items = (list || []).map((t) => ({
        id: t.id,
        title: t.taskName || taskTypeLabel(t.type),
        typeText: taskTypeLabel(t.type),
        statusText: statusLabel(t.status),
        orderNo: t.orderNo || '',
        groupName: t.groupName || '',
        projectName: t.projectName || '',
        companyName: t.companyName || '',
        dateText: dateText(t.updatedAt || t.createdAt),
        waiting: t.waiting,
        waitingText: t.waitingRole ? `${roleLabel(t.waitingRole)}待处理` : '',
      }));
      if (tab === 'task') {
        // 待我处理的置顶，其余按更新时间倒序（后端已排好）。
        items.sort((a, b) => Number(b.waiting) - Number(a.waiting));
        this.setData({ taskList: items, taskLoaded: true, loadingTask: false });
      } else {
        this.setData({ historyList: items, historyLoaded: true, loadingHistory: false });
      }
    } catch (err) {
      const message = err.message || '加载失败';
      if (tab === 'task') {
        this.setData({ taskList: [], taskLoaded: false, loadingTask: false, error: message });
      } else {
        this.setData({ historyList: [], historyLoaded: false, loadingHistory: false, error: message });
      }
    }
  },

  openTask(e) {
    const { id } = e.currentTarget.dataset;
    if (!getToken()) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: `/pages/task-detail/task-detail?id=${id}` });
  },

  // ---------------------------------------------------------------- 组织

  async loadOrg() {
    if (!getToken()) {
      this.setData({ org: null, orgRows: [], orgLoaded: false, loadingOrg: false });
      return;
    }
    if (this.data.orgLoaded) return;
    this.setData({ loadingOrg: true });
    try {
      const org = await api.getOrgTree();
      this.setData({ org, orgLoaded: true, loadingOrg: false, collapsedIds: [] });
      this.renderOrg();
    } catch (err) {
      this.setData({
        org: null,
        orgRows: [],
        orgLoaded: false,
        loadingOrg: false,
        error: err.message || '加载组织架构失败',
      });
    }
  },

  /** 把部门树摊平成可渲染的行（WXML 不支持递归，层级用 level 缩进表达）。 */
  renderOrg() {
    const org = this.data.org;
    if (!org) return;
    const collapsed = this.data.collapsedIds || [];
    const rows = [];

    const pushMember = (m, level) => {
      rows.push({
        kind: 'member',
        id: `m${m.id}`,
        userId: m.id,
        name: m.name,
        initial: (m.name || '?').slice(0, 1),
        position: m.positionName || '',
        phone: m.phone || '',
        roles: (m.roles || []).map(roleLabel),
        isMe: !!m.isMe,
        level,
      });
    };

    const walk = (nodes, level) => {
      (nodes || []).forEach((n) => {
        const isCollapsed = collapsed.indexOf(n.id) >= 0;
        rows.push({
          kind: 'dept',
          id: `d${n.id}`,
          deptId: n.id,
          name: n.name,
          level,
          count: this.countMembers(n),
          collapsed: isCollapsed,
        });
        if (isCollapsed) return;
        (n.members || []).forEach((m) => pushMember(m, level + 1));
        walk(n.children, level + 1);
      });
    };
    walk(org.departments, 0);

    const unassigned = org.unassigned || [];
    if (unassigned.length > 0) {
      rows.push({ kind: 'dept', id: 'd0', deptId: 0, name: '未分配部门', level: 0, count: unassigned.length, collapsed: false });
      unassigned.forEach((m) => pushMember(m, 1));
    }

    this.setData({ orgRows: rows });
  },

  /** 统计部门（含子部门）下的成员数。 */
  countMembers(node) {
    let total = (node.members || []).length;
    (node.children || []).forEach((c) => {
      total += this.countMembers(c);
    });
    return total;
  },

  toggleDept(e) {
    const deptId = Number(e.currentTarget.dataset.id);
    if (!deptId) return; // 「未分配部门」不可折叠
    const collapsed = this.data.collapsedIds || [];
    const next = collapsed.indexOf(deptId) >= 0
      ? collapsed.filter((id) => id !== deptId)
      : collapsed.concat([deptId]);
    this.setData({ collapsedIds: next });
    this.renderOrg();
  },

  // ---------------------------------------------------------------- 账号

  /** 手动登录：wx.login 取 code → 后端换 token。 */
  async handleLogin() {
    if (this.data.loggingIn) return;
    this.setData({ loggingIn: true, error: '' });
    try {
      const session = await login();
      this.refresh();
      if (!session.token) {
        this.setData({ error: '账号待激活，请联系管理员在 PC 后台开通' });
        return;
      }
      wx.showToast({ title: '登录成功', icon: 'success' });
      await this.loadTab(this.data.tab);
    } catch (err) {
      this.setData({ error: err.message || '登录失败' });
    } finally {
      this.setData({ loggingIn: false });
    }
  },

  handleLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后需要重新登录才能查看消息，确定继续吗？',
      confirmText: '退出',
      confirmColor: '#ef4444',
      success: (res) => {
        if (res.confirm) this.doLogout();
      },
    });
  },

  async doLogout() {
    try {
      await logout();
    } catch (err) {
      console.error('退出登录失败', err);
    }
    this.setData({
      error: '',
      taskList: [],
      historyList: [],
      org: null,
      orgRows: [],
      collapsedIds: [],
      taskLoaded: false,
      historyLoaded: false,
      orgLoaded: false,
    });
    this.refresh();
    wx.showToast({ title: '已退出登录', icon: 'success' });
  },

  /** 调试入口：打开「模拟登录」身份列表。 */
  openDevAccounts() {
    wx.navigateTo({
      url: '/pages/dev-accounts/dev-accounts',
      fail: (err) => {
        console.error('[dev] navigateTo 失败', err);
        wx.showModal({
          title: '打开失败',
          content: `${err.errMsg || '未知错误'}。请在开发者工具点「编译」（Ctrl+B）重新编译后再试。`,
          showCancel: false,
        });
      },
    });
  },
});
