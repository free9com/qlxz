import axios, { AxiosError } from 'axios';
import { message } from 'antd';

const TOKEN_KEY = 'qlxz_admin_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

const client = axios.create({
  baseURL: '/',
  timeout: 20000,
});

client.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(
  (resp) => resp,
  (error: AxiosError<{ message?: string | string[] }>) => {
    const status = error.response?.status;
    if (status === 401) {
      setToken(null);
      // 跳转登录。
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    const msg = extractMessage(error);
    if (msg && status !== 401) {
      message.error(msg);
    }
    return Promise.reject(error);
  },
);

function extractMessage(error: AxiosError<{ message?: string | string[] }>): string | null {
  const data = error.response?.data;
  if (!data?.message) return null;
  if (Array.isArray(data.message)) return data.message.join('；');
  return data.message;
}

export default client;
