const { BASE_URL } = require('./config');
const { getToken, login, clearSession } = require('./auth');

/**
 * wx.request 封装：
 * - 自动注入 Authorization: Bearer <token>
 * - 401 时自动重登一次并重试
 * - 统一返回 data，非 2xx 抛 Error(message)
 */
function request(options) {
  const { url, method = 'GET', data, header = {} } = options;
  const token = getToken();
  // 401 重登只允许一次，避免 token 永远拿不到时无限递归。
  const retried = options._retried === true;

  return new Promise((resolve, reject) => {
    wx.request({
      url: /^https?:\/\//.test(url) ? url : `${BASE_URL}${url}`,
      method,
      data,
      header: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...header,
      },
      success: async (resp) => {
        if (resp.statusCode === 401) {
          if (retried) {
            clearSession();
            return reject(new Error('登录已过期，请重新进入小程序'));
          }
          // 尝试重登后重试一次。
          try {
            await login();
            return resolve(request({ ...options, _retried: true }));
          } catch (err) {
            clearSession();
            return reject(err);
          }
        }
        if (resp.statusCode >= 200 && resp.statusCode < 300) {
          return resolve(resp.data);
        }
        const msg = (resp.data && resp.data.message) || `请求失败(${resp.statusCode})`;
        return reject(new Error(msg));
      },
      fail: (err) => reject(new Error(err.errMsg || '网络错误')),
    });
  });
}

function get(url, data) {
  return request({ url, method: 'GET', data });
}

function post(url, data) {
  return request({ url, method: 'POST', data });
}

module.exports = { request, get, post };
