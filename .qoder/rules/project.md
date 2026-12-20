# WTU 工程财务管理系统 — AI 开发规范

## 1. 项目结构与常用命令

- `frontend/`：Vite + React 19 + TypeScript + React Router + Axios + antd 6 前端工程（原 Umi Max 前端已完整迁移至此）
- `server/`：现有 Express 5 + mysql2 + express-session 后端（`.mjs`），连接本地 MySQL `wtu_v3`；**保留 `server/` 目录名，不改名为 `backend/`**
- `scripts/`：数据库辅助脚本（如 `seed-upload-settings.mjs`）
- `docs/plans/vite-frontend-migration-plan.md`：本次前端迁移方案与决策记录
- 根 `package.json` 仅保留后端运行依赖、工具链（Biome / commitlint / husky / lint-staged / concurrently）与转发脚本

常用命令（根目录执行）：

```bash
npm run server     # 启动后端 API（端口 3050）
npm run dev        # 启动前端 Vite dev server（端口 8051，代理 /api -> 3050）
npm run dev:all    # 同时启动后端与前端
npm run tsc        # frontend: npx tsc --noEmit
npm run test       # frontend: vitest run
npm run lint       # frontend tsc + antd lint frontend/src
npm run build      # frontend: tsc --noEmit && vite build
```

## 2. Ant Design 开发规范（强制）

写任何 antd 相关代码前，必须用官方 `@ant-design/cli` 查询，不要凭记忆写 API/组件用法。已作为根项目 devDependency 安装（`@ant-design/cli` `^6.7.3`，`npm install` 后可直接使用 `npx antd` / `antd`）：

- 写组件前查询：`antd info <Component> --lang zh`（Props/类型/默认值/废弃状态）
- 取可运行示例：`antd demo <Component> <demo> --format json`
- 查完整文档：`antd doc <Component> --lang zh`
- 查语义化样式 / 设计 Token：`antd semantic <Component>`、`antd token <Component>`
- 选组件：`antd list --lang zh`
- 改完 antd 代码后检查：`antd lint ./src`（在 `frontend/` 下执行，或 `npx antd lint frontend/src`），必须处理 deprecated / usage / a11y / performance 告警
- 项目配置诊断：`antd doctor`

组件与写法一律遵循官方规范，禁止使用已废弃组件/Props（如 antd v6 中 `List` 已废弃应改用 `Listy`；静态 `message.xxx` / `Modal.xxx` 应改用 `App.useApp()`）。完整命令说明见 `.claude/skills/antd/SKILL.md`；MCP 配置见 `.mcp.json`。

## 3. 前端强约束

1. **纯 antd 6 视觉体系**：使用 `antd@6` 官方组件与 `Space`/`Flex`/`Row`/`Col` 布局；禁止手写自定义 CSS/样式文件（不引入 Tailwind/Less），禁止自研弹窗/进度条/Toast；统一通过 `ConfigProvider`（zhCN、`variant="filled"`、设计 Token）控制主题。
2. **禁用 v4/v5 废弃属性**：禁止 `visible`、`bordered`、`dropdownClassName` 等旧属性，必须使用 `open`、`variant`、`classNames`（以 `antd info` / `antd lint` 结果为准）。
3. **禁止 Umi 残留**：新代码不得出现 `@umijs/max`、`@@/` 虚拟模块、`useModel('@@initialState')`、`from 'umi'`、Umi 约定式路由/配置。
4. **请求统一**：所有接口走 `frontend/src/api/request.ts`（Axios 实例，保持 `{ success, data, errorCode, errorMessage }` 契约、业务错误统一提示、HTTP 401 广播 `wtu:unauthorized`）。不要新建第二套请求库；上传/预览/下载沿用 `api/files.ts` 的 fetch + Cookie 方式。
5. **路由与菜单**：路由集中在 `frontend/src/router/routes.tsx`（React Router，页面懒加载）；**URL 保持旧短路径**（`/main`、`/sub`、`/receive`、`/pay`、`/in`、`/out`、`/bond`、`/company`、`/org`、`/users`、`/system`、`/file`、`/log`）；页面目录用清晰英文业务名；菜单与 `module_key` 维护在 `constants/menu.ts`、`constants/permissions.ts`。
6. **状态管理**：仅用 React Context（`stores/authStore.tsx` 的 `AuthProvider` + `useAuth`），不引入 `zustand`、`@tanstack/react-query`。
7. **登录页与主布局**：均使用纯 antd 6 实现（登录页 antd `Form`；`layouts/MainLayout.tsx` 为 antd 6 原生 `Layout` + `Menu`）。保持唯一默认亮色主题，不恢复暗色主题、`SettingDrawer`、注册页、模板个人中心等已删除能力。
8. **ProComponents 使用边界（重要）**：
   - 运行时组件**仅允许**在 `frontend/src/components/CrudPage` 内使用 `ProTable` + `PageContainer`；
   - 其他文件（13 个业务页面）只允许 `import type { ProColumns } from '@ant-design/pro-components'`（类型导入），不得直接 import Pro 运行时组件；
   - 禁止使用 `ProForm*`、`LoginForm`、`ProLayout`、`SettingDrawer`；
   - `@ant-design/pro-components` 版本必须精确锁定为 `"3.1.14-7"`（package.json 中不得写 `^`）；升级前需全量人工验收；
   - 修改 `CrudPage` 内 ProComponents 用法前，先查 `frontend/node_modules/@ant-design/pro-components/es/**/*.d.ts` 或官方文档，避免凭记忆写 API。
9. **枚举统一**：所有业务状态使用 `wtu_v3` 英文枚举值，中文标签与 Tag 颜色统一从 `frontend/src/constants/enums.ts` 读取，禁止在页面中重复定义状态字典。
10. **金额与聚合**：金额计算禁止使用 JS 原生 `+ - * /`，统一使用 `decimal.js`；列表统计禁止多个子表同时 `LEFT JOIN` 防止笛卡尔积。
11. **验证**：每次修改代码后必须在 `frontend/` 执行 `npx tsc --noEmit` 验证零报错；改 antd 代码后执行 `npx antd lint ./src`；涉及 `CrudPage` / `request.ts` 时运行 `npx vitest run`。
12. **文本链接与动作按钮的职责边界**：
    - 「内容文本本身即入口」（合同名称、组织名称、公司名称、计数跳转、查看/变更明细等）一律使用 `Typography.Link`；
    - 「有副作用的动作」（编辑、删除、预览、下载、设为默认、启用/禁用、确认收款等）一律使用 `Button type="link"`，删除类动作保留 `danger`；
    - 禁止用 `<Button type="link">` 渲染纯数据文本再靠 `padding: 0 / height: 'auto'` 伪装成文本链接；
    - `Typography.Link` 无 `icon` 属性、无 `danger`（改用 `type="danger"`）、`ellipsis` 只接受布尔值（对象形式会触发 usage 警告），长文本截断改用 `title` 属性。

## 4. 后端与数据约定

- 后端保持 `server/` 现有技术栈（Express 5 + mysql2 + `express-session` Cookie `wtu.sid`），不要擅自改造为 TS/Prisma/JWT。
- 响应约定：HTTP 200 + `{ success: false, data: null, errorCode, errorMessage }` 表示业务错误；未登录返回 HTTP 401（`{ success:false, data:{ isLogin:false }, errorCode:'401', errorMessage }`）。
- `/api/currentUser` 返回 `{ name, userid, access, permissions: [{ moduleKey, canView, canEdit }] }`（管理员全量 true，普通用户取自 `user_permissions`）。后端统一通过 `server/utils/permissions.mjs` 校验模块权限与 `data_scope`；`user`、`system`、`log` 三个模块仅管理员可访问（与前端 `ADMIN_ONLY_MODULE_KEYS` 对齐）。前端 `authStore` 消费权限，`MainLayout` 菜单与 `ModuleGuard` 路由守卫同步过滤。后端 `module_key` 固定为 13 个值：`main / sub / receive / pay / in / out / bond / company / org / user / system / file / log`。
- 数据范围：`admin` 与 `data_scope='all_orgs'` 不受限；`self_org` 仅能查看/操作 `org_id` 等于本人 `org_id` 的数据（通用 CRUD 的列表过滤、新建/更新/删除校验、合同详情、银行账号、options 下拉均已接入）。
- 数据变更沿用现有 `version` 乐观锁校验与 `op_logs` 操作日志写入，不绕过现有工具直接改表；改表前先评估并保留 SQL 迁移脚本，不破坏现有 `wtu_v3` 数据。
- 上传根目录与限制以 `sys_settings`（`upload_root`、`upload_max_size_mb`、`upload_allowed_ext`）为准；附件只允许通过后端 `/api/files` 鉴权读写，禁止静态暴露 `uploads/` 目录。
- 担保摘要统一由 `server/utils/contractSql.mjs` 的 `bondSummarySql(alias)` 生成，格式为 `type:有效状态:到期日`（多条逗号分隔）；有效状态已按到期日派生（状态仍为担保中但 `end_date` 已过的按 expired 处理），前端只解析不重算，解析与判定统一走 `frontend/src/utils/bond.ts`。

## 5. 提交与工具链

- 包管理使用 `npm`（保留 lock 文件）；Node ≥ 22。
- Biome 作为格式化/静态检查工具（`npm run biome` / `npm run biome:lint`），不要引入 ESLint / Prettier。
- 提交信息遵循 Conventional Commits（commitlint + husky 钩子）；不启用 husky 时不视为规范豁免。
- `frontend/dist` 为构建产物，禁止手改或提交。
