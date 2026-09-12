import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// PC 管理后台 dev 配置。生产由静态服务器托管（同域反向代理 /api 到后端）。
// 不使用 mock 数据：全部请求走 proxy 到真实后端（MySQL 真实数据）。
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // 后端 NestJS（默认 3000 端口）。
      '/auth': 'http://127.0.0.1:3000',
      '/admin': 'http://127.0.0.1:3000',
      '/tasks': 'http://127.0.0.1:3000',
      '/schedule': 'http://127.0.0.1:3000',
      '/archive': 'http://127.0.0.1:3000',
      '/chat': 'http://127.0.0.1:3000',
    },
  },
});
