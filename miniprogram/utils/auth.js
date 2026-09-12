const { BASE_URL } = require('./config');

const TOKEN_KEY = 'qlxz_token';
const USER_KEY = 'qlxz_user';
/**
 * 用户主动退出登录后置位。
 * 后端是 JWT 无状态（没有会话表），退出只能清本地；
 * 若无此标记，app.onLaunch 的静默登录会在下次启动把用户「重新登录回去」。
 */
const LOGGED_OUT_KEY = 'qlxz_logged_out';

function getAppSafe() {
  try {
    return typeof getApp === 'function' ? getApp() : null;
  } catch (err) {
    return null;
  }
}

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || '';
}

function getUser() {
  return wx.getStorageSync(USER_KEY) || null;
}

function getUserId() {
  const user = getUser() || {};
  return user.userId || null;
}

function getRoles() {
  const user = getUser() || {};
  return user.roles || [];
}

function isLoggedIn() {
  return !!getToken();
}

function isLoggedOut() {
  return wx.getStorageSync(LOGGED_OUT_KEY) === true;
}

function setSession(token, user) {
  if (token) wx.setStorageSync(TOKEN_KEY, token);
  if (user) wx.setStorageSync(USER_KEY, user);
  syncGlobalData();
}

function clearSession() {
  wx.removeStorageSync(TOKEN_KEY);
  wx.removeStorageSync(USER_KEY);
  syncGlobalData();
}

/** 把最新会话同步到 app.globalData，方便非页面模块读取。 */
function syncGlobalData() {
  const app = getAppSafe();
  if (!app || !app.globalData) return;
  app.globalData.token = getToken() || null;
  app.globalData.userInfo = getUser();
}

/**
 * 微信登录：wx.login 取 code → 后端 /auth/login 换 token。
 * 返回 { token, status, roles }；status 为 PENDING 时无 token（待激活）。
 */
function login() {
  return new Promise((resolve, reject) => {
    wx.login({
      success: (res) => {
        if (!res.code) {
          reject(new Error('wx.login 未返回 code'));
          return;
        }
        wx.request({
          url: `${BASE_URL}/auth/login`,
          method: 'POST',
          data: { code: res.code },
          success: (resp) => {
            const body = resp.data || {};
            // Nest 的 @Post() 默认返回 201 Created，不能用 === 200 判断。
            if (resp.statusCode >= 200 && resp.statusCode < 300 && body.token) {
              setSession(body.token, {
                userId: body.userId,
                roles: body.roles,
                status: body.status,
              });
              // 登录成功后解除「已退出」标记，恢复自动续期能力。
              wx.removeStorageSync(LOGGED_OUT_KEY);
              resolve(body);
            } else if (body.status === 'PENDING' || body.status === 'DISABLED') {
              // 待激活/已停用：无 token，交由用户联系管理员。
              resolve({
                token: null,
                status: body.status,
                roles: [],
                userId: body.userId,
              });
            } else {
              reject(new Error(body.message || `登录失败(${resp.statusCode})`));
            }
          },
          fail: (err) => reject(new Error(err.errMsg || '网络错误')),
        });
      },
      fail: (err) => reject(new Error(err.errMsg || '网络错误')),
    });
  });
}

/**
 * 调试用：搜索可模拟登录的用户（keyword 匹配姓名/手机号/openid/用户ID）。
 * 后端该接口仅非生产环境开放。
 */
function devListUsers(keyword) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${BASE_URL}/auth/dev/users`,
      data: keyword ? { keyword } : {},
      success: (resp) => {
        const body = resp.data;
        if (resp.statusCode >= 200 && resp.statusCode < 300) {
          resolve(Array.isArray(body) ? body : []);
          return;
        }
        reject(new Error((body && body.message) || `获取用户列表失败(${resp.statusCode})`));
      },
      fail: (err) => reject(new Error(err.errMsg || '网络错误')),
    });
  });
}

/**
 * 调试用：模拟他人登录。按 userId / openid / phone 直接换 token，
 * 绕过 wx.login —— 开发者工具里 wx.login 永远只有一个 openid，
 * 想在一台机器上切多个身份时用它。
 * params: { userId } | { openid } | { phone }
 * 返回 { token, status, roles, userId, name }；用户未激活时 token 为 null。
 */
function devLogin(params) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${BASE_URL}/auth/dev-login`,
      method: 'POST',
      data: params,
      success: (resp) => {
        const body = resp.data || {};
        if (resp.statusCode >= 200 && resp.statusCode < 300 && body.token) {
          setSession(body.token, {
            userId: body.userId,
            roles: body.roles,
            status: body.status,
            name: body.name,
            // 标记当前是「模拟身份」，页面据此提示，避免误以为是本人账号。
            devAs: true,
          });
          wx.removeStorageSync(LOGGED_OUT_KEY);
          resolve(body);
          return;
        }
        if (body.status === 'PENDING' || body.status === 'DISABLED') {
          resolve({
            token: null,
            status: body.status,
            roles: [],
            userId: body.userId,
            name: body.name,
          });
          return;
        }
        reject(new Error(body.message || `模拟登录失败(${resp.statusCode})`));
      },
      fail: (err) => reject(new Error(err.errMsg || '网络错误')),
    });
  });
}

/**
 * 退出登录。
 * 后端 JWT 无状态，无需调用接口，清理本地会话即可。
 * 同时置位 LOGGED_OUT_KEY，确保下次启动不会被静默登录「拉回」。
 */
function logout() {
  clearSession();
  wx.setStorageSync(LOGGED_OUT_KEY, true);
  syncGlobalData();
  return Promise.resolve();
}

/**
 * 确保已登录：有 token 直接返回，否则走完整登录流程。
 * 用户主动退出过（isLoggedOut）时返回 status: 'LOGGED_OUT'，
 * 交由页面展示登录入口，不再自动登录。
 */
function ensureLogin() {
  const token = getToken();
  if (token) {
    return Promise.resolve(Object.assign({ token }, getUser() || {}));
  }
  if (isLoggedOut()) {
    return Promise.resolve({ token: null, status: 'LOGGED_OUT', roles: [], userId: null });
  }
  return login();
}

module.exports = {
  getToken,
  getUser,
  getUserId,
  getRoles,
  isLoggedIn,
  isLoggedOut,
  setSession,
  clearSession,
  login,
  logout,
  ensureLogin,
  devListUsers,
  devLogin,
};
