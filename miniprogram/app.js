const { ensureLogin } = require('./utils/auth');

App({
  globalData: {
    userInfo: null,
    token: null,
  },

  onLaunch() {
    // 静默登录：换取 token 并缓存（不阻塞页面渲染）。
    ensureLogin().catch((err) => {
      console.error('登录失败', err);
    });
  },
});
