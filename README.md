# WTU 工程财务管理系统

React 19 + Vite + antd 6 前端，Express 5 + MySQL 8 (`wtu_v3`) 后端。

## 目录结构

```
frontend/                 Vite 前端工程（原 Umi Max 前端已迁移到此）
  src/
    api/                  Axios 封装与接口模块（request/auth/users/files/bankAccounts）
    constants/            枚举中文标签与 Tag 颜色（enums.ts）、module_key（permissions.ts）、菜单（menu.ts）
    components/           CrudPage（唯一使用 ProTable + PageContainer 的组件）、资料面板、账号抽屉等
    layouts/              MainLayout（antd 6 原生 Layout + Menu）
    router/               React Router 路由表（URL 保持旧短路径）
    stores/               AuthProvider（用户/角色/预留 permissions）
    pages/                13 个业务模块 + 登录 + 404
server/                   现有 Express API 服务（.mjs + mysql2 + express-session，连接本地 MySQL wtu_v3）
scripts/                  数据库辅助脚本（如 seed-upload-settings.mjs、sql/ 设置项脚本）
docs/                     方案文档（plans/vite-frontend-migration-plan.md 等）
deploy/                   生产部署模板（docker-compose.yml、nginx.conf、backend.Dockerfile）
uploads/                  本地上传文件目录（已 gitignore，由后端 upload_root 设置决定）
```

## 本地启动

1. 复制 `.env.example` 为 `.env`，填写本地 MySQL `wtu_v3` 连接信息（仓库中已有本地 `.env` 则直接使用）。
2. 安装依赖：
   - 后端与根目录工具：`npm install`（根目录）
   - 前端：`npm --prefix frontend install`
3. 启动：
   - 两个终端分别执行：`npm run server`（API，端口 3050）与 `npm run dev`（前端，端口 8051）
   - 或一条命令：`npm run dev:all`
4. 访问 `http://localhost:8051`（`/api` 由 Vite 代理到 `http://localhost:3050`）。

## 常用检查

```bash
npm run tsc        # frontend: npx tsc --noEmit
npm run lint       # frontend tsc + antd lint frontend/src
npm run test       # frontend: vitest run
npm run build      # frontend: tsc --noEmit && vite build
```

写 antd 代码前必须使用 `antd info <Component> --lang zh` 查询官方 API，改完执行 `antd lint ./src`；详细规范见 `CLAUDE.md` 与 `.qoder/rules/project.md`。

## 权限模型（简述）

- `/api/currentUser` 返回 `permissions: [{ moduleKey, canView, canEdit }]`（管理员全量 true，普通用户取自 `user_permissions` 13 个模块）
- 后端通过 `server/utils/permissions.mjs` 统一校验：业务 CRUD 按 `user_permissions` 区分查看/编辑，按 `users.data_scope`（`self_org` / `all_orgs`）限制组织数据；`user`、`system`、`log` 模块仅管理员可访问
- 前端 `authStore` 消费权限，`MainLayout` 菜单与 `ModuleGuard` 路由守卫同步过滤，无权限访问返回 403

## 生产部署（模板）

1. 构建前端：`npm --prefix frontend run build`（生成 `frontend/dist`）
2. 准备 MySQL 初始化 SQL（放到 `deploy/sql/` 并取消 compose 中对应挂载注释，初始化数据来自 `wtu_v3`）
3. 传入 `DB_USER` / `DB_PASSWORD` / `SESSION_SECRET` / `MYSQL_ROOT_PASSWORD` 等环境变量后执行：
   `docker compose -f deploy/docker-compose.yml up -d --build`
4. Nginx 静态托管 `frontend/dist`、`/api` 反代到 `backend:3050`，上传附件走 `/app/uploads` 卷且不对外静态暴露
