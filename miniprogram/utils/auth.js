const { BASE_URL } = require('./config');

const TOKEN_KEY = 'qlxz_token';
const USER_KEY = 'qlxz_user';

function getToken() {
  return wx.getStorageSync(TOKEN_KEY) || '';
}

function getUserId() {
  const user = wx.getStorageSync(USER_KEY) || {};
  return user.userId || null;
}

function getRoles() {
  const user = wx.getStorageSync(USER_KEY) || {};
  return user.roles || [];
}

function setSession(token, user) {
  if (token) wx.setStorageSync(TOKEN_KEY, token);
  if (user) wx.setStorageSync(USER_KEY, user);
}

function clearSession() {
  wx.removeStorageSync(TOKEN_KEY);
  wx.removeStorageSync(USER_KEY);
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
            if (resp.statusCode === 200 && body.token) {
              setSession(body.token, {
                userId: body.userId,
                roles: body.roles,
                status: body.status,
              });
              resolve(body);
            } else if (body.status === 'PENDING') {
              // 待激活：无 token，交由用户联系管理员。
              resolve({ token: null, status: 'PENDING', roles: [], userId: body.userId });
            } else {
              reject(new Error(body.message || '登录失败'));
            }
          },
          fail: (err) => reject(err),
        });
      },
      fail: (err) => reject(err),
    });
  });
}

/**
 * 确保已登录：有 token 直接返回，否则走完整登录流程。
 */
function ensureLogin() {
  const token = getToken();
  if (token) {
    return Promise.resolve({ token });
  }
  return login();
}

module.exports = { getToken, getUserId, getRoles, setSession, clearSession, login, ensureLogin };
