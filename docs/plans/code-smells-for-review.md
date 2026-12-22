# wtu_v31 现存问题清单（2026-12-22 核实版）

> 只保留经代码核实的现存问题。上一版中已修复或已不存在的条目（Biome / lint-staged 覆盖 server、CrudPage 选项缓存与告警粘滞、onUpdated 抛错被吞、derived/computed 绕过 setUpdate、LIKE 未转义、DELETE 缺前置钩子、登录会话固定、health 信息泄露、express.json 无 limit 等）已删除。
> 背景：1 人开发 + AI 助手，内部系统，快速迭代；按此标准校准，不要套用大厂方案。

## 高

### 1. 后端测试与 CI 真空
- `server/` 0 个测试文件；根 `npm test` 只跑前端 vitest；无 CI。
- 后果：任何后端改动没有自动化回归保护。
- 建议：关键纯函数用 `node:test` 单测，根 `package.json` 增加 `test:server` 脚本。

### 2. 数据范围校验散落在各 handler
- `isOrgInScope` / `visibleOrgId` 在 `crud.mjs`、`bondDetail.mjs`、`contractDetail.mjs`、`invoiceDetail.mjs`、`cashDetail.mjs`、`bankAccounts.mjs`、`files.mjs`、`recordFiles.mjs`、`options.mjs` 中逐处手写（列表、新建、更新、删除各一次）。
- 后果：新增非工厂路由漏写一处即跨组织越权，机制上无法防止遗漏。
- 建议：新写操作一律走 CRUD 工厂；非工厂路由收敛到统一校验 helper。

## 中

### 3. ContractBondsTab 固定 pageSize=100 静默截断
- `frontend/src/components/contract-detail/ContractBondsTab.tsx` 一次拉取 `pageSize: 100`（也是后端上限），再做前端分页。
- 后果：合同名下担保超过 100 条时被截断且无提示。
- 建议：改后端分页或循环拉取。

### 4. 多写入口 + 规则双写
- `frontend/src/components/contract-detail/CashFlowTab.tsx` 有独立 Modal 表单与硬编码提交体，不复用 CrudPage fields；后端新增必填字段或改派生规则时该入口需手工同步，不同步即提交失败。
- 同类的结构性双写：字段 schema、枚举值、模块列表在前后端各维护一份（当前未发现具体漂移，已不举例）。

### 5. 错误语义不统一
- 业务失败统一 HTTP 200 + `success:false`，前端 `getHttpStatusMessage` 的 404/409/422/429 兜底基本不可达；`frontend/src/api/request.ts` 的 `REDIRECT` 分支为死代码（后端从不返回 `showType`）。
- `errorCode: '409'` 被 `useContractWrite.ts` 字符串特判触发刷新。
- 是否改真实 HTTP 状态码属待决策项（牵动前端拦截器与各页 catch），暂不实施。

### 6. 过期物理列 status 与金额精确相等判定
- 合同 `status` 物理列仍在表中，但代码只按 SQL 现算（`computed: true` 不回写），直连数据库/报表会读到过期值（计划查库确认列是否可删）。
- 「已完结」判定 `SUM(dec) = settle_amt` 精确相等，在红字/退款/精度边界下脆弱，需单独评估。

## 低 / 可接受

- 登录无失败限流/锁定（内部系统可接受）。
- 管理员改权限后前端 UI 需刷新才生效；后端实时拦截，仅展示滞后。
- 事务持 `FOR UPDATE` 期间逐字段引用查询（N+1）；列表每行重复相关子查询。当前数据量可接受，数据增长后需关注。
- `crud.mjs` 无 `GET /:id`（前端依赖列表行数据做编辑回填）；`updates.length === 0` 时用 `rollback` 当早退（行为正确但反直觉）。
- `frontend/src/constants/logFields.ts` 仍保留已废弃列 `payee_name` 的中文映射，疑似为渲染历史 `op_logs` 而刻意保留。
