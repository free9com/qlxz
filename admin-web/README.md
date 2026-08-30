# 轻联协作 · PC 管理后台（T09）

React + Vite + TypeScript + Ant Design。

## 启动

```bash
npm install
npm run dev      # 开发（http://localhost:5173，代理后端 127.0.0.1:3000）
npm run build    # 生产构建（dist/）
```

## 后端前置

1. 启动 MySQL/Redis（`docker-compose up -d`）。
2. 后端执行迁移（含角色 seed + 初始管理员）：
   ```bash
   cd ../server
   npm run migration:run
   npm run start:dev
   ```

## 初始账号

- 账号：`admin`
- 密码：`admin123`

> 首次登录后请在「用户管理」中为 admin 或其他管理员改密，并录入真实用户。

## 功能

- 登录（账号密码）
- 用户管理（创建/激活绑定/角色分配/停用）
- 角色管理（只读）
- 外协单位管理
- 项目管理（自动建群）
- 群成员管理
- 工单台账（列表/筛选/详情/审批/PDF 下载）
- 定时工单模板配置 + 手动生成免费工单
- 聊天记录检索
- 系统配置（审批金额阈值）

## 权限

- 管理类接口：仅 `PROJECT_ADMIN`（项目管理员）。
- 台账/审批：经理级及以上角色。
