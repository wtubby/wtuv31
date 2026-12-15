# 前端从 Umi Max 迁移到 Vite 底座 — 实施方案（已实施）

> 状态：**迁移、旧工程清理与系统设置改版已完成**（2026-12-15）
> 基线提交：`7ff8f08 chore: initial commit`（仓库 `https://github.com/wtubby/wtuv31.git`，分支 `main`）
> 扫描时间：2026-12-14

---

## 1. 背景与目标

### 1.1 为什么要迁移

当前前端是 Ant Design Pro v6 模板，基于 Umi Max 4.7.27（约定式路由、`@@/*` 虚拟模块、插件黑盒、`src/.umi` 生成产物）。后续还有大量业务开发，主要诉求：

1. **结构透明、AI/Qoder 编码准确率高**：避免 AI 混淆 Umi 3/4 语法、虚拟模块 `@@/`、`@umijs/max` 等约定。
2. **减少模板噪音**：仓库中 `src` 约 68,308 行，其中约 57,989 行（103 个文件）是路由未注册的模板残留（`dashboard` 5.2 万行多为地图 mock 数据等），干扰 AI 判断。
3. **保留 ProComponents 的视觉与开发体验**：用户认可 `pro-components` 的表格/表单/布局样式，希望继续使用。
4. **无版本包袱**：使用 Vite + React Router + Axios + antd 6 官方组合，不依赖 Umi 插件体系。

### 1.2 非目标（本期不做）

- 不改后端 `server/`（Express 5 + `.mjs` + mysql2 + express-session，约 4,204 行 / 15 文件）。
- 不迁移到 TypeScript + Prisma + JWT，不改 `auditedTx`、不触碰 `wtu_v3` 数据库（18 张表）。
- 不做 Docker / nginx 生产部署改造（后续阶段）。
- 不引入自定义 CSS 体系（业务代码几乎不用 Less/Tailwind：业务组件仅 4 处 `className`）。

---

## 2. 现状扫描结论（事实依据）

### 2.1 版本与健康度

| 依赖 | 版本 | 备注 |
|---|---|---|
| `@umijs/max` | 4.7.27 | Pro v6 当前版本，非 Umi 3 老架构 |
| `antd` | 6.6.7 | |
| `@ant-design/icons` | 6.3.4 | |
| `react` / `react-dom` | 19.3.1 | |
| `@ant-design/pro-components` | 声明 `^3.1.14-2`，实际安装 **3.1.14-7** | 单包发布；`peerDependencies`: `antd: ^6.0.0`、`react >= 18`；无 Umi 运行时依赖 |
| `typescript` | 7.0.2 | `npx tsc --noEmit` 当前零报错 |
| 构建 | Umi `utoopack` | `src/.umi` 已生成 56 文件 / 792 KB |

### 2.2 业务代码 vs 模板残留

| 分类 | 文件数 | 行数 | 说明 |
|---|---:|---:|---|
| 13 个业务页面（`main, sub, receive, pay, in, out, bond, company, org, users, system, file, log`） | 18 | 3,694 | 均已在 `config/routes.ts` 注册；每页约 110–335 行，`main` 含详情抽屉 1,016 行，`users` 760 行 |
| 业务支撑组件/服务 | ~14 | 约 2,365 | `CrudPage` 584、`ContractFilesPanel` 498、`BankAccountDrawer` 337、`RightContent` 163、`ErrorBoundary` 122、`DetailDrawer` 38、`HeaderDropdown` 47、`OfflineBanner` 37、登录页 293、`services/bankAccounts.ts` 78、`services/files.ts` 168 等 |
| 壳层代码 | — | 约 730 | `src/app.tsx` ≈185、`src/requestErrorConfig.ts` 116、`src/access.ts` 11、`config/routes.ts` 212、`config/config.ts` 203 |
| 后端 `server/` | 15 | 4,204 | 本期不动 |
| 模板残留（未注册路由） | 103 | 57,989 | `dashboard` 52,655（41 文件，多为地图 mock）、`list` 1,940、`form` 1,227、`profile` 896、`table-list` 624、`chatbot` 397、`result` 250 |
| 其他模板页/独立应用 | — | — | `account` 1,868、`Welcome`、`user/register*`、`exception`；`cloudflare-worker/src` 1,275（独立 Hono 应用，不动） |

结论：**不是空壳模板，已有 13 个真实业务模块和 4,204 行后端；但业务前端薄且高度收敛在一套 `CrudPage` 上，换底座成本可控，越晚越贵。**

### 2.3 Umi 耦合度（关键依据）

全 `src`（含模板）统计：

| Umi 能力 | 实际使用 |
|---|---|
| `import ... from '@umijs/max'` | 41 文件 / 43 处；**业务范围仅 14 个文件** |
| `request` | 25 文件；业务：`CrudPage`、`file`、`log`、`MainContractDetailDrawer`、`users/service`、`users/components/UserFormModal`?（见下）、`services/bankAccounts.ts`、`services/files.ts`、`pages/user/login`（通过 `services/ant-design-pro/api` 间接） |
| `useModel` | 仅 `@@initialState`，5 处：`AvatarDropdown`、`user/login`、`UserFormModal`、`users/index`、`Welcome`（其中 Welcome 将删除） |
| `history` | 5 文件（如 `RightContent/index.tsx`、`app.tsx`） |
| `Link` | 7 文件（多数模板） |
| `useAccess` | **0 处**；`src/access.ts`（11 行，仅定义 `canAdmin`）只被测试引用 |
| 国际化 `useIntl` / `FormattedMessage` | **0 处**（项目已移除 i18n，中文硬编码） |
| 虚拟模块 `@@/` | **仅 1 处**（`requestErrorConfig.ts` 类型导入） |
| `from 'umi'`（Umi 3 写法） | **0 处** |

Umi 插件实际有用：`layout`（ProLayout + SettingDrawer）、`antd`（ConfigProvider 主题/中文）、`request`、`initialState`、`mock`（开发期）、`proxy`（`/api → http://localhost:3050`）。
基本未用：`model`（无 `src/models/`）、`access`、`reactQuery`（仅模板页使用，业务 0 处）、`openapi`（仅生成模板服务）、`analytics`（GA4 模板配置）、`requestRecord`、`tailwindcss`（业务无 Tailwind 类名）、`moment2dayjs`、`utoopack` 的 md loader、`exportStatic`。

**真正的迁移大头不是 Umi，而是 ProComponents**：业务 13 个页面把 `ProColumns` 交给 `CrudPage`（内部 `ProTable` + `PageContainer`）；登录页用 `LoginForm`/`ProForm*`；布局用 `ProLayout` + `SettingDrawer`（经 Umi layout 插件）。

### 2.4 现有关键契约（迁移时必须保持）

- 后端鉴权：Cookie Session（`wtu.sid`，`httpOnly`、`sameSite: 'lax'`），非 JWT；登录 `POST /api/login/account` 返回 `{ status, type, currentAuthority }`；`GET /api/currentUser` 返回 `{ success, data: { name, userid, access, ... } }`，未登录返回 HTTP 401 `{ success:false, data:{ isLogin:false }, errorCode:'401', errorMessage }`。
- 业务响应约定：HTTP 200 + `{ success: false, data: null, errorCode, errorMessage }` 表示业务错误，由前端统一弹错；现有实现为 `requestErrorConfig.ts` 的 `errorThrower`/`errorHandler` + `AntdFeedbackBridge`（在 `App` 内注入 `App.useApp()` 的 message/notification）。
- 接口前缀：`/api/*`（`/api/health`、`/api/login/account`、`/api/currentUser`、`/api/login/outLogin`、`/api/users`、`/api/options/*`、`/api/logs`、`/api/bank-accounts`、`/api/files`、`/api/main`、`/api/sub`、`/api/receive`、`/api/pay`、`/api/in`、`/api/out`、`/api/bond`、`/api/company`、`/api/org`、`/api/system`）；业务页面通过 `apiBase="/api/main"` 等传给 `CrudPage`。
- 登录响应当前被映射为 `API.CurrentUser`（`name/userid/access/...`），`access` 即 `users.role`（`admin / finance / project_manager / leader / user`）。
- 模块权限：`user_permissions.module_key` 共 13 个既有 key：`main / sub / receive / pay / in / out / bond / company / org / user / system / file / log`；**现有前端尚未按 `user_permissions` 过滤菜单**（仅 users 管理页维护权限），本期底座预留 `authStore` 结构，后端加权限返回接口留待后续。
- 数据范围：`users.data_scope` 为 `self_org` / `all_orgs`（后端过滤）。
- 已知缺陷（顺带修）：`src/app.tsx` 中生产环境 `request.baseURL` 指向 `https://pro-api.ant-design-demo.workers.dev`（模板残留），Vite 版本必须改为相对路径 `/api` 或环境变量配置。
- 开发端口：旧 Umi dev 8050；后端 API 3050（根 `.env` 的 `API_PORT`，注意不能叫 `PORT`，Umi 会误读为自身端口）；代理规则见 `config/proxy.ts`：`/api/ -> http://localhost:3050`，`changeOrigin: true`。

---

## 3. 技术选型与目标结构

### 3.1 选型结论

**Vite 做壳 + antd 6 做基础组件 + ProComponents v3 作为受限 UI 组件库保留**（取代 Umi）。

| 层 | 选型 | 版本/约束 |
|---|---|---|
| 构建 | Vite + `@vitejs/plugin-react` | 最新稳定；纯静态 SPA |
| 运行时 | React 19 + TypeScript | 保持 `react@19.3.x`；TS 版本与 Vite/插件实测兼容后锁定（当前 7.0.2 需在脚手架阶段验证） |
| 路由 | `react-router-dom` | `createBrowserRouter` + 懒加载 + 鉴权布局路由 |
| 请求 | Axios | 自行封装实例、拦截器、错误提示桥接；保持现有响应契约 |
| 基础 UI | `antd@^6.6.7` + `@ant-design/icons@^6.3.4` | 全量使用 antd 6 官方组件；禁废弃属性（`visible`/`bordered`/`dropdownClassName`） |
| Pro UI | `@ant-design/pro-components` **精确锁定 `3.1.14-7`（无 `^`）** | 运行时组件仅限 `CrudPage` 内使用 `ProTable` + `PageContainer`；业务页面只保留 `ProColumns` 类型导入（type-only）；不引入 ProForm / LoginForm / ProLayout |
| 日期 | `dayjs` | 与 antd 6 一致 |
| 全局状态 | React Context（`AuthProvider` + `useAuth`） | 只管理用户信息/角色/权限/菜单，**不引入 zustand 与 react-query** |
| 服务端状态 | 不引入 `@tanstack/react-query` | ProTable 自带请求与分页状态，业务代码当前 0 处使用 |
| 样式 | antd `ConfigProvider` 主题 + 内联/antd 组件 | 不引入 Tailwind/Less；唯一亮色主题，删除暗色主题与 SettingDrawer |
| 测试 | `vitest` + `jsdom` + `@testing-library/react` | 仅给 `api/request.ts` 与 `CrudPage` 补少量冒烟单测 |
| 日期/金额 | `decimal.js` 后续加 | 本期迁移保持现有字符串金额透传显示方式，不改展示逻辑 |

### 3.2 目录位置与共存策略

**推荐：在仓库新增 `frontend/` 目录独立开发，旧 Umi 应用原样保留，验收完成后再下线旧代码。**

理由：当前没有业务测试兜底（9 个 vitest 全是模板测试，e2e 为空），需要新旧版本并行对照；`frontend/` 独立 `package.json`、独立 dev server（如 8051 端口），代理 `/api → http://localhost:3050`，旧 Umi dev（8050）继续可用作视觉/行为对照。

目标目录（采纳首轮规范中前端部分）：

```
frontend/
  index.html
  vite.config.ts
  tsconfig.json
  package.json
  src/
    main.tsx                 # ConfigProvider(zhCN, theme, variant:'filled') + <App> 根组件
    App.tsx                  # RouterProvider + AuthProvider + AntdFeedbackBridge
    api/
      request.ts             # Axios 实例 + 统一错误提示 + 401 处理 + session cookie 透传
      auth.ts                # login / logout / currentUser
      mainContracts.ts       # 也可先用通用 CrudPage apiBase 方式，模块化文件可选
      subContracts.ts
      receipts.ts / payments.ts / invoices.ts / bonds.ts / files.ts / companies.ts / settings.ts
      users.ts / orgs.ts / bankAccounts.ts / logs.ts / options.ts   # 现有业务实际需要
    constants/
      enums.ts               # wtu_v3 英文枚举 -> 中文标签 + Tag 颜色（合同/发票/担保/收款等）
      permissions.ts         # 13 个 module_key（与库中 user_permissions 对齐）
      menu.ts                # 13 个业务菜单（path/标题/图标组件/module_key），URL 保持旧短路径
    components/
      CrudPage/              # 移植现有 584 行（ProTable + 表单弹窗），改 import 为新 request
      DetailDrawer/          # 38 行
      BankAccountDrawer/     # 337 行（若后续拆出独立组件）
      ContractFilesPanel/    # 498 行
      OfflineBanner/         # 37 行
      ErrorBoundary/         # 122 行（可按 antd 6 适配）
    layouts/
      MainLayout.tsx         # antd 6 原生 Layout + Menu 自建（约百余行，菜单配置 + 顶部用户下拉）
    router/
      routes.tsx             # React Router 路由表（URL 保持旧短路径）
    stores/
      authStore.tsx          # 当前用户/角色/菜单权限/登录态（替代 @@initialState，预留 permissions/menuKeys）
    pages/
      login/                 # 用纯 antd 6 Form 重写（两个输入框 + 提交按钮，不用 LoginForm/ProForm）
      main-contracts/        # 原 pages/main（index + components/MainContractDetailDrawer + 进度列）
      sub-contracts/         # 原 pages/sub
      receipts/              # 原 pages/receive
      payments/              # 原 pages/pay
      invoices/              # 原 pages/in + pages/out（进项/销项，URL 仍为 /in、/out）
      bonds/                 # 原 pages/bond
      companies/             # 原 pages/company
      orgs/                  # 原 pages/org
      users/                 # 原 pages/users（index + service + UserFormModal + PermissionModal）
      settings/              # 原 pages/system
      files/                 # 原 pages/file
      logs/                  # 原 pages/log
      exception/404.tsx
```

> 目录命名说明：页面目录使用清晰英文业务名（`main-contracts/` 等，让 AI 一眼看懂语义）；**URL 保持旧短路径不变**（`/main`、`/sub`、`/receive`、`/pay`、`/in`、`/out`、`/bond`、`/company`、`/org`、`/users`、`/system`、`/file`、`/log`），避免已有书签和链接失效。后端 `module_key` 必须沿用既有 13 个英文值（`main / sub / receive / pay / in / out / bond / company / org / user / system / file / log`）。

### 3.3 必须替换的三块壳层代码

#### A. 路由（原 `config/routes.ts`，212 行）

- 用 React Router 静态路由表替代 Umi 配置式路由 + `./pages` 约定解析。
- **URL 保持旧短路径不变**（`/main`、`/sub`、`/receive`、`/pay`、`/in`、`/out`、`/bond`、`/company`、`/org`、`/users`、`/system`、`/file`、`/log`），仅页面组件目录使用清晰英文业务名。
- 路由结构：
  - `/login`（公开）
  - `/` 重定向 `/main`
  - 业务路由（挂 `MainLayout` + `RequireAuth`）：`/main`、`/sub`、`/receive`、`/pay`、`/in`、`/out`、`/bond`、`/company`、`/org`、`/users`、`/system`、`/file`、`/log`
  - `/403`、`/404`、`*` → 404
- 菜单元数据（标题、图标、path、module_key）集中到一份 config，同时供菜单渲染与权限过滤使用。
- 图标从 `@ant-design/icons` 直接引用组件（不再用 Umi 的字符串 icon 名）。

#### B. 布局 + 鉴权 + 全局状态（原 `src/app.tsx`、`src/access.ts`、`RightContent`）

- `AuthProvider` 启动时调用 `GET /api/currentUser`：
  - 401 → 跳转 `/login?redirect=...`（保留现有行为）
  - 成功 → 存 user（保持现有 `/api/currentUser` 返回结构 `{ name, userid, access }` 兼容，`role = access`；`id/orgId/dataScope/permissions` 等字段待后续后端补接口后再扩展）
- `RequireAuth` 路由守卫；`MainLayout` 使用 **antd 6 原生 `Layout` + `Menu`** 自建（约百余行，结构透明，便于后续按 `user_permissions` 过滤菜单），默认渲染 13 项菜单，权限字段在 `authStore` 中预留。
- 替代 `useModel('@@initialState')` 的 5 处调用；替代 `RightContent/AvatarDropdown` 的 `history`/`Link`；`history` 改为 `useNavigate`。
- 删除 `SettingDrawer`、暗色主题、`defaultSettings.ts`、注册页、模板 `Footer`；保持唯一清晰的默认亮色主题。
- `access.ts` 的 `canAdmin` 并入 auth store（当前业务实际未用 `useAccess`）。
- **Qoder 规范约束**：新代码中禁止出现 `@umijs/max`、`@@/`、`useModel('@@initialState')`、`umi` 路由约定。

#### C. 请求层（原 `src/requestErrorConfig.ts` + `@umijs/max` 的 `request`）

- `api/request.ts` 创建 Axios 实例：`baseURL: '/api'`（开发经 Vite proxy，生产经 nginx `/api` 反代），`withCredentials: true`（Cookie Session）。
- 响应拦截器保持现有契约：
  - HTTP 401 → 清理登录态并跳转登录页（带 redirect）
  - `{ success: false, errorCode, errorMessage }` → 抛出业务错误
  - 统一错误提示：保留"App 上下文桥接"模式（在 `App.tsx` 中设置模块级 `feedback` 引用，或通过回调注册），确保 message/notification 消费 `ConfigProvider` 主题与 zhCN locale。
  - 提供 `skipErrorHandler` 等价开关（登录页的 `currentUser` 请求原有此行为）。
- 业务代码中 8 处 `import { request } from '@umijs/max'` 全部替换为新 `request` 实例（或按模块拆出的 api 方法）。
- 登录后沿用 Cookie Session，前端不存 token；不要在本次迁移里切 JWT。

### 3.4 ProComponents 使用边界（重要）

- **运行时组件仅允许**：`ProTable`、`PageContainer`，且只能在 `CrudPage` 一个文件内使用；版本 `package.json` 精确锁定 `"@ant-design/pro-components": "3.1.14-7"`（无 `^`），防止预发布版本自动漂移。
- **业务页面**：只允许 `import type { ProColumns } from '@ant-design/pro-components'`（类型导入），保留 13 个现成页面的 `ProColumns` 配置资产；不得直接 import 任何 Pro 运行时组件。
- **不使用**：`ProForm*`、`LoginForm`、`ProLayout`、`SettingDrawer`；登录页与主布局均用纯 antd 6 实现。风险被锁在 `CrudPage` 单个文件里，后续升级/替换成本集中。
- **禁止**：引入 `@ant-design/pro-layout` 等旧分包；禁止把 ProComponents 的 Umi 版假设/示例直接拷贝（如依赖 `@umijs/max` 的 `useModel`）。
- **AI 规范**：写 ProComponents 代码前查本机 `node_modules/@ant-design/pro-components/es/*.d.ts` 或官方文档；antd 部分继续遵守项目既有强制规则：先 `antd info <Component>`，改完 `antd lint ./src`。
- **需要修订既有规范**：首轮规范中的"不装 pro-components / 100% 纯 antd"条款调整为上述受限允许条款；`.qoder/rules/project.md` 与 `CLAUDE.md` 同步更新（保留现有 `@ant-design/cli` 强制查询、Biome、commit 规范等，不覆盖丢弃）。

---

## 4. 文件级迁移映射

| 旧位置 | 新位置 / 处理 |
|---|---|
| `src/app.tsx`（getInitialState / layout / request / rootContainer） | 拆为 `App.tsx`（Provider、Router、反馈桥接）、`stores/authStore.tsx`、`layouts/MainLayout.tsx`（antd 6 Layout + Menu）、`api/request.ts` |
| `config/routes.ts` | `src/router/routes.tsx` + `src/constants/menu.ts`（13 个业务菜单 + 图标组件 + module_key） |
| `src/requestErrorConfig.ts` | `src/api/request.ts` |
| `src/access.ts` | 合并进 `src/stores/authStore.tsx`（`canAdmin`） |
| `src/global.less`（85 行）、`src/global.tsx`、`src/global.style.ts` | 评估内容后以 antd ConfigProvider/少量全局 reset 替代；业务不使用 Less |
| `src/components/CrudPage/index.tsx`（584 行） | `frontend/src/components/CrudPage/index.tsx`，仅替换 `request` 导入与可能的 `history`；核心 `ProTable`/`Form` 逻辑保留 |
| `src/components/BankAccountDrawer`（337）、`ContractFilesPanel`（498）、`DetailDrawer`（38） | 直接移植（替换请求导入，如 `ContractFilesPanel` 使用 `services/files`） |
| `src/components/RightContent`（163） | 合并到 `MainLayout` 的右上角用户下拉（退出登录等） |
| `src/components/ErrorBoundary`（122）、`OfflineBanner`（37） | 移植到 `components/` 或根级组件（注意 Vite chunk 加载错误处理是否保留） |
| `src/components/Footer`、`AvatarList`、`ArticleListContent`、`StandardFormRow`、`TagSelect` | 仅模板使用，删除不迁 |
| `src/services/bankAccounts.ts`（78）、`src/services/files.ts`（168） | 移植为 `api/bankAccounts.ts`、`api/files.ts` 或原样放 `services/`（推荐统一 `api/`） |
| `src/services/ant-design-pro/api.ts`、`login.ts` | 仅模板/登录页使用；登录逻辑提炼到 `api/auth.ts`，生成物删除 |
| `src/pages/main`（2 文件 1,016 行） | `pages/main-contracts/`：`index.tsx` + `MainContractDetailDrawer.tsx`（含收款/开票进度列 `Progress`） |
| `src/pages/sub`（335）、`receive`（176）、`pay`（154）、`in`（143）、`out`（143）、`bond`（255）、`company`（156）、`org`（134）、`system`（129）、`file`（112）、`log`（181） | 分别迁入对应 `pages/`，只替换 Umi/request 导入，`ProColumns` 与 `CrudFieldConfig` 保持 |
| `src/pages/users`（5 文件 760 行：index、service、data.d.ts、UserFormModal、PermissionModal） | `pages/users/`，`useModel` 改为 `useAuth`，请求改为 `api/users.ts` |
| `src/pages/user/login/index.tsx`（293 行） | `pages/login/`：**用纯 antd 6 Form 重写**（两个输入框 + 提交按钮），去掉 `LoginForm`/`ProForm*`/`Helmet`/`useModel`/模板注册入口 |
| `src/pages/user/register*`、`Welcome`、`account`、`exception/403,500`、`exception/404` | 只保留 404（可重写为 antd `Result`）；其余全部删除（注册页、暗色主题、SettingDrawer 一并删除） |
| `src/pages/dashboard`、`list`、`form`、`profile`、`table-list`、`chatbot`、`result` | **全部删除**（约 57,989 行 / 103 文件，均未在路由注册） |
| `mock/`、`src/pages/**/_mock.ts`、`config/`、`src/.umi/`、`tailwind.config.js`、`tailwind.css`、`config/oneapi.json`、`config/md-raw-loader.cjs` | 新工程不迁移；旧应用下线后删除 |
| `server/` | 本期及后续均不动，保留 `server/`，不强行改名为 `backend/` |

---

## 5. 分阶段实施步骤

> 所有阶段在新分支（如 `feat/vite-frontend`）或 `frontend/` 内进行；未通过验收前不删除旧 `src/`。

### Phase 0：准备与清理规划

- [ ] 确认基线 `7ff8f08`，新建分支。
- [ ] 冻结旧前端新增业务（只做必要 bugfix），避免双线开发。
- [ ] 列出 13 个模块的冒烟测试用例清单（列表加载/搜索/排序/分页/新建/编辑/删除/乐观锁冲突提示/详情抽屉/文件上传下载/权限控制）。
- [ ] 备份或记录关键页面截图（对照样式用）。

### Phase 1：Vite 底座骨架

- [ ] 在 `frontend/` 初始化 Vite + React + TS 工程，独立 `package.json`、`vite.config.ts`（端口 8051，`/api` 代理 `http://localhost:3050`）。
- [ ] 安装依赖：`react@19.3.1`、`react-dom@19.3.1`、`react-router-dom`、`axios`、`antd@^6.6.7`、`@ant-design/icons@^6.3.4`、`@ant-design/pro-components`（**精确 `"3.1.14-7"`，无 `^`**）、`dayjs`；devDeps：`vite`、`@vitejs/plugin-react`、`typescript`（先验证 7.0.2 与 Vite 插件兼容性，有报错则退回稳定 5.x）、`@types/react`、`@types/react-dom`、`vitest`、`jsdom`、`@testing-library/react`。
- [ ] `main.tsx`：`ConfigProvider`（`locale={zhCN}`、`theme.token.fontFamily` 对齐现有 `AlibabaSans, sans-serif`、`variant:'filled'` 等按需）+ `<App>` 包裹。
- [ ] `api/request.ts`：Axios 实例、错误提示桥接、401 处理、类型定义。
- [ ] 验证：`npm run dev` 可启动，`/api/health` 经代理可达；`npx tsc --noEmit` 零报错。

### Phase 2：壳层（路由 / 登录 / 布局 / 鉴权）

- [ ] `api/auth.ts` + `stores/authStore.tsx`：初始化 `/api/currentUser`；登录/退出；401 跳转带 redirect。
- [ ] `router/routes.tsx` + `constants/menu.ts`：13 业务路由 + `/login` + 404；路由懒加载。
- [ ] `layouts/MainLayout.tsx`：**antd 6 原生 `Layout` + `Menu` 自建**（约百余行）：侧边菜单（13 项，权限字段预留）+ 顶部用户下拉 + 内容区；不引入 ProLayout，不保留 SettingDrawer/暗色主题。
- [ ] 用**纯 antd 6 `Form`** 重写 `pages/login/`（两个输入框 + 提交按钮），登录成功回跳 redirect；删除注册页/注册结果页。
- [ ] `ErrorBoundary` / `OfflineBanner` 按需移植。
- [ ] 验证：登录、刷新保持登录态、退出、未登录访问受保护路由跳转登录、菜单切换正常。

### Phase 3：通用引擎 + 首个模块（总包合同）

- [ ] 移植 `CrudPage`（ProTable 查询/分页/排序、弹窗表单、字段类型、乐观锁 `version`、`optionsUrl`、`fillFromOption` 等能力保持）。
- [ ] 移植 `pages/main`（列表进度列、详情抽屉 `MainContractDetailDrawer`、文件面板 `ContractFilesPanel`、银行账户抽屉 `BankAccountDrawer`）。
- [ ] 验证全链路：列表/关键字搜索/排序/分页、新增/编辑/删除、409 乐观锁冲突提示、详情抽屉各标签页、附件上传下载（上传路径 `uploads/` 由后端决定，前端只走 `/api/files`）、银行账户联动回填。
- [ ] 为 `api/request.ts`（响应契约/401 跳转/业务错误提示）与 `CrudPage`（列渲染/表单提交/乐观锁 `version`/分页参数）补少量 Vitest 冒烟测试。
- [ ] 这是关键关卡：通过后才批量迁其余模块。

### Phase 4：迁移其余 12 个模块

- [ ] 合同：`sub`（分包合同）
- [ ] 资金：`receive`（收款）、`pay`（付款）
- [ ] 发票：`in`（进项）、`out`（销项）
- [ ] 担保：`bond`
- [ ] 基础资料：`company`、`org`
- [ ] 系统：`file`（文件管理，`ContractFilesPanel` + 文件列表/筛选）、`log`（操作日志）、`system`（系统设置）
- [ ] 用户：`users`（列表 + 新建/编辑弹窗 + 权限弹窗，`useModel` 改 `useAuth`）
- [ ] 每个模块完成后单独冒烟并记录；发现旧系统 bug 单独记录，不在迁移中顺手改业务逻辑（保持行为一致）。

### Phase 5：切换与清理

- [ ] 全量 `npx tsc --noEmit`、`npm run build`、`antd lint ./src` 通过；全局 grep 确认无 `@umijs/max`、`@@/`、`useModel`、`from 'umi'`。
- [ ] 新旧对照验收通过后，按**方案 5A** 切换根仓库结构：
  - 保留 `frontend/` + 现有 `server/`（不把稳定运行的 `server/` 改名成 `backend/`）
  - 删除根目录旧 Umi 前端文件：`src/`、`config/`、`mock/`、Umi 相关 `public/scripts`、根 Umi 依赖与脚本
  - 更新根 `package.json`（或采用最小脚本转发）、`.env` 说明，明确新开发入口
- [ ] 更新 `.env` 使用说明、`.gitignore`（`frontend/dist`、`frontend/node_modules` 等）、README、`.qoder/rules/project.md`、`CLAUDE.md`（合并而非覆盖现有强制规则）。
- [ ] 删除旧 Umi 代码与依赖；`npm run build` 产物可由后续 nginx 配置承载。

---

## 6. 验收标准

1. **功能等价**：13 个业务模块 + 登录 + 404 的功能、交互、接口调用与旧版一致（按 Phase 0 清单逐项签名确认）。
2. **技术检查**：`frontend/` 下 `npx tsc --noEmit` 零错误；`npm run build` 成功；`npx antd lint ./src` 无 deprecated/usage/a11y 告警（或逐条说明处理）；Vitest 冒烟测试通过（`api/request.ts` + `CrudPage`）。
3. **无 Umi 残留**：`frontend/src` 中 grep 不到 `@umijs/max`、`@@/`、`useModel`、`from 'umi'`、`history.`（Umi 的）。
4. **契约保持**：请求/响应格式、Cookie Session、401 跳转、业务错误统一提示、`version` 乐观锁提交行为不变；生产环境不再出现 demo worker 的 baseURL。
5. **代码规模下降**：删除 7 个未注册模板目录（约 5.8 万行）及模板 mock/生成服务。
6. **文档同步**：项目规范明确 Vite + React Router + Axios + antd 6 + 受限 ProComponents 的写法与禁止项。

---

## 7. 风险与应对

| 风险 | 说明 | 应对 |
|---|---|---|
| 无业务测试兜底 | 现有 9 个 vitest 全是模板测试，业务 0 覆盖，回归只能手测 | 迁移前写冒烟清单；每模块完成即验收；新旧并行可实时对照 |
| ProComponents 版本漂移 | 当前为预发布版 3.1.14-7，若写 `^` 可能自动升级改 API | `package.json` 精确锁定 `"3.1.14-7"`；运行时组件仅收口在 `CrudPage` 单个文件；升级前跑全量冒烟 |
| AI 写 ProComponents 易猜错 API | `@ant-design/cli` 的 `antd info/lint` 只覆盖 antd，不覆盖 ProComponents | 业务页仅允许 `import type { ProColumns }`，不直接用 Pro 运行时组件；封装层写好后业务只写配置；必要时查阅已安装包的 `.d.ts` |
| `CrudPage` 行为回退 | 584 行集中了查询/表单/联动/乐观锁逻辑，是唯一核心风险点 | Phase 3 先完整验证一个模块，再批量复制；尽量只替换 import，不改内部逻辑 |
| TS/Vite 兼容性 | 根工程 TypeScript 7.0.2 较新，Vite 生态插件需验证 | Phase 1 实测 `tsc` 与 `vite build`；不兼容则该子工程独立使用稳定 TS 版本 |
| 双工程并行期间混乱 | 旧 `src/` 与新 `frontend/` 同时存在，AI 容易改错目录 | 分支隔离；规范文件写明"新功能只允许改 `frontend/`"；迁移完成后立即删除旧代码 |
| Cookie/Session 代理问题 | 换 Vite 代理后 Cookie 域/路径需保持同源 | dev 走 Vite proxy 同源 `/api`；验证 `wtu.sid` 正常下发和携带；生产 nginx 同域反代 |
| 上传/下载大文件 | 附件约 50–100MB 级，走 `/api/files` 流式接口 | 不改上传协议；Vite dev 代理超时/体积留意测试；生产 nginx `client_max_body_size` 后续配置 |
| 金额/精度展示差异 | 现有列表金额按接口字符串原样显示，`Progress` 计算用 `Number` | 迁移期保持原样，不顺手改；后续按规范用 `decimal.js` 重构 |
| 模板残留误迁 | 若直接整体复制 `src`，会把 5.8 万行模板带入新工程 | 白名单迁移：只拷上述文件清单，其余不迁 |
| 旧生产 baseURL 缺陷 | `app.tsx` 现指向 demo worker | 新请求层统一 `/api`，按 `import.meta.env` 配置，默认相对路径 |

---

## 8. 已拍板决策（2026-12-14）

| # | 决策点 | 拍板结论 | 核心理由 |
|---|---|---|---|
| 1 | 目录与共存策略 | 按**方案 5A**：新增 `frontend/` 并行开发，保留现有 `server/`；新旧（8051 vs 8050）实时对照；验收后删除根 `src/`、`config/`、`mock/`；**不把 `server/` 改名为 `backend/`** | 稳定运行的后端不为改名强行移动；并行期可实时对照视觉与行为 |
| 2 | 主布局选型 | 用 **antd 6 原生 `Layout` + `Menu` 自建 `MainLayout.tsx`** | ProLayout 是之前捆绑 Umi 最深的地方；原生 Layout + Menu 约百余行、结构透明，后续接 `user_permissions` 过滤菜单最顺手 |
| 3 | ProComponents 边界 | 仅在 `CrudPage` 内保留 `ProTable` + `PageContainer` 运行时组件；业务页仅允许 `ProColumns` 类型导入 | 保住 13 个现成业务页面的 `ProColumns` 资产，同时把预发布包 3.1.14-7 的风险锁在 `CrudPage` 一个文件里 |
| 4 | 路由与目录命名 | 页面目录用清晰英文业务名（`main-contracts/` 等）；**URL 保持旧短路径**（`/main`、`/sub`、`/receive` 等） | 目录名让 AI 一眼看懂语义；URL 不变避免已有书签和链接失效 |
| 5 | 全局状态管理 | 仅用 React Context（`AuthProvider`），**不上 `zustand` 和 `react-query`** | ProTable 自带请求与分页状态，Context 管用户信息和权限足够轻量 |
| 6 | 登录页实现 | 改用**纯 antd 6 `Form` 重写**，不用 `LoginForm`/`ProForm` | 登录页只有两个输入框和一个按钮，没必要为此引入 ProForm 体系 |
| 7 | 暗色主题 / SettingDrawer / 注册页 | **全部删除**，只保留唯一清晰的默认亮色主题 | 1–20 人内部财务系统保持简单一致，彻底减少代码噪音 |
| 8 | `user_permissions` 菜单权限 | **本期严格不动后端**，前端先预留结构（`authStore` 权限字段 + 菜单过滤函数） | 迁移最忌"搬家途中改水电"；等 13 个页面 100% 迁完验收后，再单独让 `/api/currentUser` 补返回权限数组 |
| 9 | 迁移验收方式 | Phase 3 为 `api/request.ts` 与 `CrudPage` 补少量 **Vitest 冒烟测试** + 13 模块 8050/8051 人工对照 | 核心底座有单测兜底，业务页面靠新旧人工逐项对照最省时 |
| 10 | 依赖版本锁定 | `@ant-design/pro-components` 精确锁定 **`"3.1.14-7"`（去掉 `^`）**；TypeScript 先验证 7.0.2 与 Vite 插件兼容性，有报错则退回稳定 5.x，否则沿用 | 防止预发布版自动漂移；不为版本升级浪费迁移工期，兼容优先 |

**后续明确事项（非本期）**：
- `user_permissions` 菜单权限接口（`/api/currentUser` 返回权限数组）在 13 个模块迁移验收完成后单独立项，届时才修改后端。
- Phase 1 初始化时同时锁定 Vite、React Router、Vitest 等依赖的具体版本（固定小版本或锁文件），避免 AI 生成代码因版本差异踩坑。
- 除上表 10 项外，无剩余待评审决策点；实施中如发现与现状冲突，先更新本文档记录，再调整实现。

---

## 9. 结论摘要

- 迁移可行：业务前端仅约 6,000 行有效代码，Umi 依赖集中在 14 个文件 + 3 块壳层；后端 `server/` 完全不动且不改名。
- 核心收益：去掉 Umi 约定/插件黑盒与 5.8 万行模板噪音，Qoder 生成代码更可控；ProComponents 收口进 `CrudPage` 保留 13 个业务的 `ProColumns` 资产与表格视觉；布局/登录/表单用纯 antd 6，结构透明。
- 核心代价：重写登录/布局/路由/请求 4 块壳层 + `CrudPage` 适配（仅替换导入）+ 少量 Vitest 冒烟测试 + 13 模块人工对照回归。
- 剩余关注点：ProComponents 3.1.14-7 为预发布版（已精确锁定并隔离在 `CrudPage`）；TypeScript 7.0.2 与 Vite 插件兼容性在 Phase 1 首日验证；`user_permissions` 后端接口延后为独立任务。
