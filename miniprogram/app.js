const { ensureLogin, getToken, getUser } = require('./utils/auth');

App({
  globalData: {
    userInfo: null,
    token: null,
  },

  onLaunch() {
    // 先恢复本地会话，让页面启动即可用；用户主动退出后不再自动登录。
    this.syncSession();

    ensureLogin()
      .then(() => this.syncSession())
      .catch((err) => {
        console.error('登录失败', err);
        this.syncSession();
      });
  },

  syncSession() {
    this.globalData.token = getToken() || null;
    this.globalData.userInfo = getUser();
  },
});
