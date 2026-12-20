# wtu_v31 实现方式问题清单（供外部模型分析）

> 本文档由代码走查生成，所有片段均为仓库内真实代码。请按「问题编号」逐条给出评估。

## 0. 项目背景（请基于此约束评估，不要给通用大厂方案）

| 项 | 现状 |
| --- | --- |
| 系统性质 | 工程财务管理系统（合同 / 收付款 / 进销项发票 / 担保），单客户内部部署 |
| 团队规模 | 1 人主力开发 + AI 编码助手，无专职测试/运维 |
| 前端 | `frontend/`：Vite 8 + React 19 + TS 7（strict）+ antd 6.7.3 + @ant-design/pro-components（仅 CrudPage 内允许运行时使用 Pro 组件）+ react-router-dom 7 + axios，开发端口 8051 代理到 3050 |
| 后端 | `server/`：Express 5 + mysql2 + express-session（内存 session）+ multer，纯 `.mjs` 无类型注解 |
| 数据库 | MySQL 8，schema 变更靠 `scripts/sql/*.sql` 手工执行 |
| 状态管理 | 只用 React Context（`authStore` / `appSettingsStore`），刻意不引入 zustand / react-query |
| 规模 | 前端 15 个页面模块、~20 个共享组件；后端 16 个路由文件 + 7 个 util；核心业务表：`orgs` `company` `main_contracts` `sub_contracts` `receipts` `payments` `invoice_out` `invoice_in` `bonds` `files` `op_logs` `user_permissions` `sys_settings` |
| 关键不变量 | 多组织数据范围（`data_scope = self_org` 仅本组织）；合同双方名称为「快照冻结」不与主数据同步；所有写接口带 `version` 乐观锁；所有写操作落 `op_logs` |

**已建立的项目约定（评估重构建议时请遵守）**

1. 同类页面/同类 Tab 的差异只允许体现在 config 上，禁止在 JSX 内按业务分支散写。
2. Biome 规则 `noComponentHookFactories` 开启 —— 禁止 `createXxxPage(config)` 这类返回组件的工厂，必须用「模块级组件 + config props」。
3. 禁止自定义 CSS/class 覆盖；允许通过 antd 官方 `styles`/`classNames` 语义键 + `theme.useToken()` 达成视觉效果。
4. 动作按钮用 `Button type="link"`，文本链接用 `Typography.Link`。
5. 已移除国际化，固定中文。

---

## 1. 后端完全在质量门禁之外（我认为优先级最高）

### 1.1 Biome 不覆盖 server

`biome.json`：

```json
{
  "files": {
    "ignoreUnknown": true,
    "includes": [
      "frontend/src/**/*",
      "scripts/**/*",
      "!**/dist",
      "!**/node_modules",
      "!**/package-lock.json",
      "!biome.json"
    ]
  },
  "linter": {
    "enabled": true,
    "rules": {
      "preset": "recommended",
      "suspicious": { "noExplicitAny": "off" },
      "correctness": {
        "useUniqueElementIds": "off",
        "useExhaustiveDependencies": "off"
      }
    }
  }
}
```

### 1.2 提交钩子只跑 lint-staged，且不含 server

`.lintstagedrc`：

```json
{
  "frontend/src/**/*.{js,jsx,tsx,ts,css}": ["npx @biomejs/biome check --write"],
  "scripts/**/*.mjs": ["npx @biomejs/biome check --write"]
}
```

`.husky/pre-commit`：

```sh
lint-staged
```

### 1.3 根脚本与测试分布

```jsonc
// package.json（根）
{
  "scripts": {
    "server": "node --watch server/index.mjs",
    "tsc": "npm --prefix frontend run tsc",
    "test": "npm --prefix frontend run test",      // 只跑 frontend vitest
    "lint": "npm --prefix frontend run tsc && npx antd lint frontend/src",
    "biome": "biome check --write frontend/src scripts"  // 无 server
  },
  "dependencies": {
    "express": "^5.3.0", "express-session": "^1.19.0",
    "multer": "^2.5.0", "mysql2": "^3.26.6", "bcryptjs": "^3.0.3"
  }
  // 无任何测试框架依赖
}
```

事实清单：

- `server/` 共 25 个 `.mjs`，**0 个测试文件**；
- 前端仅 7 个测试文件，其中 `CrudPage.test.tsx` 一个文件 1466 行（约 48KB）测一个组件；
- 无 CI（仓库无 `.github/`）；
- 前端 strict TS + 零 `as any` + 零 `console.log` + 零 TODO 残留；后端为无类型 JS。

### 想听 Gemini 判断

- 在这个团队规模下，后端值得做「TS 化 + vitest + supertest + 真库/容器化测试」吗？还是「Biome 纳入 server + 关键 util 纯函数单测」性价比更高？
- 如果只做一件事，做什么？
- 给出分阶段落地顺序，并明确每阶段的可验证产出。

---

## 2. 同一套业务规则在 4 处声明，缺单一事实源（已出现漂移）

### 2.1 字段 schema 前后端各一份

后端 `server/routes/business.mjs`（收付款/合同/发票全部模块都有一份这样的 CONFIGS）：

```js
const CONFIGS = [
  {
    moduleKey: 'main',
    title: '总包合同',
    table: 'main_contracts',
    labelField: 'contract_name',
    orgField: 'org_id',
    keywordColumns: ['t.contract_name', 't.client_name'],
    fields: [
      { name: 'org_id', label: '签约主体', type: 'ref', required: true, ref: ORG_REF },
      { name: 'client_id', label: '发包单位', type: 'ref', required: true, ref: COMPANY_REF },
      { name: 'contract_name', label: '合同名称', type: 'string', required: true, maxLength: 500 },
      { name: 'status', label: '合同状态', type: 'enum', computed: true, enumValues: CONTRACT_STATUS },
      { name: 'contract_amt', label: '合同金额', type: 'decimal', required: true, min: 0 },
      { name: 'settle_amt', label: '结算金额', type: 'decimal', min: 0 },
      { name: 'sign_date', label: '签约日期', type: 'date' },
      { name: 'warranty_years', label: '保修年限（年）', type: 'decimal', min: 0, max: 99.9 },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
    autoFill: [
      { target: 'org_name', source: 'org_id', ref: ORG_REF },
      { target: 'client_name', source: 'client_id', ref: COMPANY_REF },
    ],
  },
];
```

前端 `frontend/src/pages/receipts/index.tsx`（同模块的前端声明，注意 `required`/`maxLength`/`min` 全重复）：

```ts
const fields: CrudFieldConfig[] = [
  { name: 'apply_date', label: '请款日期', type: 'date', required: true },
  { name: 'rec_date', label: '到账日期', type: 'date',
    notBefore: { field: 'apply_date', message: '实际到账日期不能早于请款日期' } },
  { name: 'main_contract_id', label: '总包合同', type: 'select', required: true,
    optionsUrl: '/api/options/main-contracts',
    clearOnChange: ['account_picker', 'acct_name', 'acct_no', 'acct_bank', 'payer_name'],
    fillFromOption: { payer_name: 'client_name' }, span: 24 },
  { name: 'payer_name', label: '付款方名称', type: 'text', required: true, maxLength: 200 },
  { name: 'rec_amt', label: '收款金额', type: 'decimal', required: true, min: 0.01 },
  { name: 'acct_name', label: '账户名称', type: 'text', maxLength: 200,
    readOnly: (values) => Boolean(values.account_picker),
    dependencies: ['acct_no', 'acct_bank'],
    rules: [
      ({ getFieldValue }) => ({
        validator: (_, value) => {
          const acctNo = String(getFieldValue('acct_no') ?? '').trim();
          const acctBank = String(getFieldValue('acct_bank') ?? '').trim();
          if (!String(value ?? '').trim() && (acctNo || acctBank)) {
            return Promise.reject(new Error('填写收款账号或开户银行时必须填写账户名称'));
          }
          return Promise.resolve();
        },
      }),
    ] },
  { name: 'remarks', label: '备注', type: 'textarea', maxLength: 500, span: 24 },
];
```

### 2.2 同一条校验规则已经两份实现且文案不一致

后端 `business.mjs`：

```js
function validateAccountFields(values) {
  const acctName = String(values.acct_name ?? '').trim();
  const acctNo = String(values.acct_no ?? '').trim();
  const acctBank = String(values.acct_bank ?? '').trim();
  if (!acctName && (acctNo || acctBank)) {
    return { error: '填写收款账号或开户银行时，必须填写账户名称' };
  }
  if (!acctNo || !acctBank) return null;
  if (/^\d{8,}$/.test(acctBank) && !/^\d+$/.test(acctNo)) {
    return { error: '收款账号与开户银行疑似填反，请核对后重新填写' };
  }
  return null;
}
```

前端（上面 2.1 的 `rules`）文案是「填写收款账号或开户银行时必须填写账户名称」（少一个逗号），且「疑似填反」这条规则**前端没有**。

### 2.3 枚举值集合分散在三到四处

`business.mjs` 里既有引用常量也有内联字面量：

```js
const CONTRACT_STATUS = ['unsigned', 'in_progress', 'completed', 'finalized'];
// ...
{ name: 'type', label: '分包类型', type: 'enum', required: true,
  enumValues: ['specialty', 'labor', 'service', 'material'] },
{ name: 'status', label: '收款状态', type: 'enum', computed: true,
  enumValues: ['applied', 'received'] },
{ name: 'plan_form', type: 'enum', enumValues: ['cash', 'letter', 'any'] },
{ name: 'value_type', type: 'enum', enumValues: ['string', 'boolean', 'number', 'json'] },
```

`frontend/src/constants/enums.ts` 每个枚举派生 3 个导出（dict / options / valueEnum）：

```ts
export const RECEIPT_STATUS: EnumDict = { /* applied/received 中文标签与颜色 */ };
export const RECEIPT_STATUS_OPTIONS = toOptions(RECEIPT_STATUS);
export const RECEIPT_STATUS_VALUE_ENUM = toValueEnum(RECEIPT_STATUS);
```

另有 `frontend/src/constants/logFields.ts`（314 行）第三次维护「数据库列名 → 中文标签」映射，而后端 `fields[].label` 已经是中文标签：

```ts
// logFields.ts 片段
payee_name: '收款方名称',
```

> 注：`payee_name` 列已通过 `scripts/sql/20261219-deprecate-payee-name.sql` 废弃（改为可空、新记录不再写入），但 `logFields.ts` 仍保留其映射，属于清理不彻底的痕迹。

### 2.4 模块清单与管理员专属模块双写

`server/constants/users.mjs`：

```js
export const MODULES = [
  { key: 'main', label: '总包合同' }, { key: 'sub', label: '分包合同' },
  { key: 'receive', label: '收款管理' }, { key: 'pay', label: '付款管理' },
  { key: 'in', label: '进项发票' }, { key: 'out', label: '销项发票' },
  { key: 'bond', label: '担保管理' }, { key: 'company', label: '单位管理' },
  { key: 'org', label: '组织管理' }, { key: 'user', label: '用户管理' },
  { key: 'system', label: '系统管理' }, { key: 'file', label: '文件管理' },
  { key: 'log', label: '日志设置' },
];
export const MODULE_KEYS = MODULES.map((item) => item.key);
```

`frontend/src/constants/permissions.ts`：

```ts
/** 业务功能模块，与数据库 user_permissions.module_key 一一对应 */
export const MODULES = [
  { key: 'main', label: '总包合同' }, /* ... 逐条重复 ... */
] as const;

/** 仅管理员可访问的模块（与后端 adminOnly 保持一致） */
export const ADMIN_ONLY_MODULE_KEYS = ['user', 'system', 'log'] as const;
```

后端对应的真实判定散落在各路由配置：`createCrudRouter({ adminOnly: true })` 与 `requireModulePermission(key, { adminOnly })`。前端注释「与后端保持一致」= 靠人记忆同步。

### 想听 Gemini 判断

- 三条路线的取舍：(a) 新建 `shared/` workspace 包 + zod schema 双端复用；(b) 后端下发字段元数据（含校验规则）由前端动态渲染；(c) 维持双写但加同步测试/代码生成。
- 若选 (b)：`fillFromOption` / `optionsUrlTemplate` / `readOnly(values)` 这类**前端交互语义**如何与后端元数据共存？是否会退化成「后端定义 UI」？
- 枚举与中文标签：是否应统一为数据库字典表 + 接口下发，还是保持代码内常量？

---

## 3. CrudPage 上帝组件：1144 行、25 个 props、自研 DSL 膨胀

`frontend/src/components/CrudPage/index.tsx` 承担：列表查询 + 工具栏筛选 + 防抖 + 下拉选项加载与缓存 + 字段联动 + OCR 回填标记 + 附件暂存上传 + 表单渲染（Modal/Drawer 双形态）+ 提交锁 + 删除 + 对外命令式 API。

### 3.1 props 表面（节选）

```ts
export interface CrudPageProps<T extends Record<string, unknown>> {
  title: string;
  apiBase: string;
  columns: ProColumns<T>[];
  fields: CrudFieldConfig[];
  rowKey?: string;
  modalWidth?: number;
  formMode?: 'modal' | 'drawer';
  formLayout?: 'vertical' | 'horizontal';
  formLabelWidth?: number;
  scrollX?: number;
  pageSize?: number;
  tableSize?: 'large' | 'middle' | 'small';
  baseParams?: Record<string, unknown>;
  twoColumn?: boolean;
  extraActions?: (record: T) => ReactNode[];
  actionColumnWidth?: number;
  apiRef?: { current: CrudPageApi<T> | null };
  hideActionColumn?: boolean;
  canEdit?: boolean;
  beforeSubmit?: (context: { record: T | null; values: Record<string, unknown> })
    => string | null | Promise<string | null>;
  onUpdated?: (record: T, values: Record<string, unknown>) => void | Promise<void>;
  onCreated?: (record: T | null, values: Record<string, unknown>) => void | Promise<void>;
  formExtra?: (context: { record: T | null; form: FormInstance }) => ReactNode;
  afterForm?: (context: { record: T | null }) => ReactNode;
  recordFiles?: { biz: RecordBiz; enableOcr?: boolean };
  toolbarFilters?: CrudToolbarFilter[];
  initialFilters?: Record<string, unknown>;
  emptyText?: { filtered: string; empty: string };
}
```

`CrudFieldConfig`（types.ts）上已累积的能力开关：`type`（9 种）、`required`、`maxLength`、`min`/`max`/`precision`、`enumValues`、`options`、`optionsUrl`、`optionsUrlTemplate`、`fillFromOption`、`clearOnChange`、`displayFrom`、`notSubmit`、`editOnly`、`submitWhen`、`disabledOnEdit`、`readOnly`（可为函数）、`dependencies`、`rules`、`extra`（可为函数）、`suffix`、`onChangeNotice`、`notBefore`、`span`、`block`、`compact`、`optionType`、`buttonStyle`、`defaultValue`、`placeholder`、`computed`。

其中 `editOnly` / `submitWhen` / `disabledOnEdit` / `readOnly` / `notSubmit` 五个都在表达「某种条件下这个字段怎样」，语义高度重叠。

### 3.2 表单值被镜像到组件 state，每次键入全页重渲染

```ts
const [formValues, setFormValues] = useState<Record<string, unknown>>({});

// 当前需要加载的选项接口（含依赖表单值的动态模板接口）
const optionsUrls = useMemo(() => {
  const urls = new Set<string>();
  for (const field of fields) {
    if (field.optionsUrl) urls.add(field.optionsUrl);
    if (field.optionsUrlTemplate) {
      const url = resolveTemplateUrl(field.optionsUrlTemplate, formValues);
      if (url) urls.add(url);
    }
  }
  return Array.from(urls);
}, [fields, formValues]);
const optionsKey = optionsUrls.join('|');

const handleValuesChange = (changed, allValues) => {
  // ... 清空 / 带出 / 提示逻辑 ...
  let nextValues = allValues;
  if (extra) {
    form.setFieldsValue(extra as never);
    nextValues = { ...allValues, ...extra };
  }
  setFormValues(nextValues);   // ← 每次键入都 setState
};
```

`formValues` 同时是：`readOnly(values)` 判定源、`submitWhen(values)` 判定源、`optionsUrlTemplate` 解析源、`field.extra({values})` 入参、`findFieldOptions` 动态依赖源。它是 antd 表单状态的影子副本，可能与真实值漂移（例如 `formExtra` 内的独立字段、`setFieldsValue` 之后未触发 onValuesChange 的场景）。

### 3.3 表单重置机制叠了四层

```tsx
// 第一层：key 变化强制重挂载
const currentKey = editing ? String(editing[rowKey]) : 'new';

// 第二层：effect 内主动重置并回填
useEffect(() => {
  if (!modalOpen) return;
  const initialValues = buildInitialValues(editing);
  form.resetFields();
  form.setFieldsValue(initialValues);
  ocrFieldsRef.current = new Set();
  noticeShownRef.current = new Set();
  setOcrFilledFields(new Set());
  setFormValues(initialValues);
}, [modalOpen, editing, form]);

// 第三层 + 第四层：Form 与容器属性
<Form
  id={formId}
  key={currentKey}
  form={form}
  preserve={false}
  initialValues={buildInitialValues(editing)}   // 每次 render 都重新计算
  scrollToFirstError
  onFinish={handleSubmit}
  onValuesChange={handleValuesChange}
>
```

容器侧另有 `<Drawer destroyOnHidden>` / `<Modal destroyOnHidden>`。注释本身也承认了机制冲突：

```ts
// Form 实例复用，第二次打开弹窗时 initialValues 不会重新生效，
// 因此每次打开都主动重置并按当前记录填充。
```

### 3.4 对外命令式 API 用「无依赖数组的 useEffect」每轮渲染重写

```ts
// 暴露编辑/删除入口，供详情抽屉等外部组件调用
useEffect(() => {
  if (!apiRef) return;
  apiRef.current = { openCreate, openEdit, remove: handleDelete, reload: () => actionRef.current?.reload() };
});   // ← 无依赖数组，每次 render 都赋值；卸载不清空
```

同项目 `components/RecordFilesField/index.tsx` 已经正确使用 `useImperativeHandle`（该文件 31/492 行），说明是历史遗留而非不懂规范。

### 3.5 选项缓存只增不清 + 失败态粘滞

```ts
useEffect(() => {
  if (!optionsKey) return;
  let cancelled = false;
  setOptionsLoading(true);
  const requests = optionsUrls.map((url) =>
    request<{ success: boolean; data: CrudOption[] }>(url, { method: 'GET' })
      .then((res) => {
        if (cancelled) return;
        setOptionsMap((prev) => ({ ...prev, [url]: res.data ?? [] }));
        setOptionsErrors((prev) => ({ ...prev, [url]: false }));
      })
      .catch(() => {
        if (!cancelled) setOptionsErrors((prev) => ({ ...prev, [url]: true }));
      }),
  );
  void Promise.all(requests).finally(() => { if (!cancelled) setOptionsLoading(false); });
  return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [optionsKey, optionsReloadToken]);

const hasOptionsError = Object.values(optionsErrors).some(Boolean);
```

后果：`optionsUrlTemplate` 生成的 URL 会随参数变化不断累积在 `optionsMap`/`optionsErrors` 里；某个历史 URL 失败后，只要它没被重新成功，表单顶部 Alert 就一直显示，而该 URL 对应的字段可能已经不再渲染。`cancelled` 只阻止 setState，不 abort 请求。

### 3.6 提交链路里两处「静默/误导性失败」

```ts
const handleSubmit = async (values: Record<string, unknown>) => {
  if (submitLockRef.current) return;
  submitLockRef.current = true;
  setSaving(true);
  try {
    // ... beforeSubmit 守卫、payload 构造 ...
    if (editing && id !== undefined && id !== null) {
      const res = await request<{ success: boolean; data: T }>(`${apiBase}/${id}`, {
        method: 'PUT',
        data: { ...payload, version: editing.version },
      });
      message.success('已更新');
      savedRecord = res?.data ?? null;
      if (savedRecord) {
        await onUpdated?.(savedRecord, values);   // ← 抛错会被下面 catch 吞掉
      }
    } else {
      const res = await request<{ success: boolean; data: T }>(apiBase, { method: 'POST', data: payload });
      message.success('已创建');
      savedRecord = res?.data ?? null;
      if (onCreated) await onCreated(savedRecord, values);
    }
    // 新建态暂存的附件在记录保存成功后补传绑定
    if (recordFiles && recordFilesRef.current) {
      const targetId = savedRecord?.[rowKey] ?? editing?.[rowKey];
      if (targetId !== undefined && targetId !== null) {
        try {
          const result = await recordFilesRef.current.uploadPending(Number(targetId));
          if (result.failed > 0) {
            message.warning(`有 ${result.failed} 个附件上传失败，请编辑该${title}后重新上传`);
          }
        } catch {
          message.warning(`附件上传失败，请编辑该${title}后重新上传`);
        }
      }
    }
    setModalOpen(false);
    actionRef.current?.reload();
  } catch {
    // 错误提示由 request errorHandler 统一处理   ← onUpdated 抛错时这里没有任何提示
  } finally {
    submitLockRef.current = false;
    setSaving(false);
  }
};
```

已验证的实际后果：`onUpdated` / `onCreated` 抛错时，数据**已经保存成功**，但因为异常在 `setModalOpen(false)` 之前抛出，抽屉保持打开、列表不刷新、用户看不到任何提示（`message.success('已更新')` 已经弹过了，与后续表现矛盾）。

### 3.7 与项目「不用自定义样式」约定的张力

```tsx
const recordFilesContent = recordFiles ? (
  <div style={{ marginTop: recordFiles.enableOcr ? 0 : 16, marginBottom: recordFiles.enableOcr ? 16 : 0 }}>
    <RecordFilesField ... />
  </div>
) : null;

// suffix 与控件行顶对齐：图标容器按 32px 控件行高垂直居中（horizontal 布局）
<Flex gap={8} align="flex-start">
  <div style={{ flex: 1, minWidth: 0 }}>{item}</div>
  <div style={{ display: 'flex', alignItems: 'center', height: 32 }}>{suffix}</div>
</Flex>
```

`height: 32` 是硬编码的控件行高，与 `size`/density 变化脱钩。

### 想听 Gemini 判断

- 是否应拆为 `useCrudOptions`（选项加载/缓存/重试）+ `CrudForm`（fields → Form.Item 渲染 + 联动）+ `CrudList`（ProTable 包装）+ 编排层？拆分边界怎么划？
- `formValues` 影子状态能否用 `Form.useWatch` + 按需订阅替代，代价是什么？
- `editOnly`/`submitWhen`/`disabledOnEdit`/`readOnly`/`notSubmit` 五个开关能否收敛成一个 `visible/submittable/interactive` 三相模型？
- 明确「重构收益 vs 1466 行测试迁移成本」，给出该不该做的结论。

---

## 4. 同一业务对象有多个写入入口，表单实现各写一份

### 4.1 收款/付款：两个入口，提交体字段不同

入口 A：`pages/receipts/index.tsx` → CrudPage，payload 由 `fields` 声明裁剪（见 3.1）。

入口 B：`components/contract-detail/CashFlowTab.tsx`（656 行）有**独立 Modal 表单和独立提交逻辑**，只提交硬编码的几项：

```ts
const handleCreate = async () => {
  let values: CreateFormValues;
  try {
    values = await createForm.validateFields();
  } catch {
    return;
  }
  setCreating(true);
  const ok = await write(config.apiBase, {
    method: 'POST',
    data: {
      [config.contractField]: config.contractId,
      apply_date: values.apply_date?.format('YYYY-MM-DD'),
      [config.dateField]: values[config.dateField]?.format('YYYY-MM-DD'),
      [config.amountField]: values.amount,
      payer_name: values.payer_name,
      acct_name: values.acct_name || undefined,
      acct_no: values.acct_no || undefined,
      acct_bank: values.acct_bank || undefined,
      remarks: values.remarks || undefined,
    },
    successText: `${config.recordLabel}已新增`,
  });
  setCreating(false);
  if (ok) { setCreateOpen(false); createForm.resetFields(); }
};
```

其账户带出逻辑也是 CrudPage `fillFromOption` 的手工复刻：

```ts
const handleAccountChange = (value: number | string | undefined) => {
  const option = accounts.find((item) => item.value === value);
  if (!option) {
    // 清空选择时同步清空账户快照（转为未登记账户手工录入）
    createForm.setFieldsValue({ acct_name: undefined, acct_no: undefined, acct_bank: undefined });
    return;
  }
  createForm.setFieldsValue({
    acct_name: option.acct_name ?? undefined,
    acct_no: option.acct_no ?? undefined,
    acct_bank: option.acct_bank ?? undefined,
  });
};
```

已确认的连带后果：任何「后端新增必填字段」或「把派生字段改为客户端必填」的改动，如果不同步修改 CashFlowTab，该入口直接因后端 422 不可用。项目记忆已把这条列为长期注意事项（即用文档补偿结构缺陷）。

### 4.2 担保：三个写/查入口

```tsx
// pages/bonds/index.tsx —— CrudPage 入口
<CrudPage<BondRow> title="担保管理" apiBase="/api/bond" ... />

// components/contract-detail/ContractBondsTab.tsx —— 绕过 api 层直接请求，且一次拉满
const res = await request<{ success: boolean; data: BondRow[] }>('/api/bond', {
  method: 'GET',
  params: subContractId
    ? { current: 1, pageSize: 100, sub_contract_id: subContractId }
    : { current: 1, pageSize: 100, main_contract_tree_id: mainContractId },
});
setRows(res.data ?? []);

// pages/sub-contracts/SubContractBondFields.tsx（496 行）—— 走 @/api/bonds 的第三套实现
```

### 4.3 users / logs 是唯一不走 CrudPage 的两个列表页

`pages/users/index.tsx`（346 行）、`pages/logs/index.tsx`（413 行）各自维护 `loadError` / `rows` / 分页 / 重试逻辑。项目记忆明确记录了这一例外。

### 想听 Gemini 判断

- 是否该把 CrudPage 的表单部分抽成 **headless hook**（`useCrudForm(config)` 返回 `<FormGrid/>` + `submit()`），让详情内嵌入口复用同一 fields 声明？
- 还是反过来：内嵌入口只负责「调用外部 CrudPage 的 `apiRef.openCreate()`」，用跨组件打开取代第二套表单？
- 三个担保入口 + users/logs 例外，收敛到几条路径算合理？

---

## 5. 通用 CRUD 工厂的写入链路：三条 UPDATE 构造路径与语义漂移

`server/utils/crud.mjs` 988 行，`createCrudRouter(config)` 生成 GET/POST/PUT/DELETE 四路由。

### 5.1 业务失败一律 HTTP 200，权限失败用 401/403 —— 两套错误语义

```js
/** 业务错误统一以 HTTP 200 + success:false 返回，前端 errorThrower 弹 errorMessage */
function fail(res, errorMessage, errorCode = '400') {
  res.send({ success: false, data: null, errorCode, errorMessage });
}
```

```js
// server/utils/permissions.mjs
export function forbidden(res, errorMessage) {
  res.status(403).send({ success: false, data: null, errorCode: '403', errorMessage });
}
// server/middleware/auth.mjs
res.status(401).send({ success: false, data: null, errorCode: '401', errorMessage: '请先登录！' });
```

`fail(res, '记录不存在', '404')`、`fail(res, '数据已被其他操作修改…', '409')` 都以 HTTP 200 送出。后果：网关/日志/监控看到的成功率永远 100%，且 `express` 的 error handler 形同虚设；前端 `getHttpStatusMessage` 里为 404/409/422/429 写的中文兜底基本走不到（详见 §7）。

### 5.2 PUT 内构造 UPDATE 的三条不同路径

去重映射（正确做法）：

```js
const updates = [];
const params = [];
const changes = {};
const merged = {};
const updateIndexByColumn = new Map();
/** 同一列只保留一条 UPDATE（后写覆盖前写，避免同列重复赋值） */
const setUpdate = (column, value, before) => {
  const index = updateIndexByColumn.get(column);
  if (index !== undefined) {
    params[index] = value;
  } else {
    updateIndexByColumn.set(column, updates.length);
    updates.push(`\`${column}\` = ?`);
    params.push(value);
  }
  changes[column] = { before: before ?? null, after: value };
};
```

derived 字段段（约 832 行）**绕过** `setUpdate`：

```js
merged[field.name] = targetValue;
if (String(existing[field.name] ?? '') !== String(targetValue ?? '')) {
  updates.push(`\`${field.name}\` = ?`);
  params.push(targetValue);
  changes[field.name] = { before: existing[field.name] ?? null, after: targetValue };
}
```

computed 字段段（约 852 行）同样绕过：

```js
const nextValue = computed.derive({ ...existing, ...merged });
merged[computed.name] = nextValue;
const computedField = (config.fields ?? []).find((f) => f.name === computed.name) ?? { type: 'enum' };
if (isChanged(computedField, existing[computed.name], nextValue)) {
  updates.push(`\`${computed.name}\` = ?`);
  params.push(nextValue);
  changes[computed.name] = { before: existing[computed.name] ?? null, after: nextValue };
}
```

PUT 的执行顺序是：fields 归一化 → ref 存在性校验 → autoFill → derived → computed → 组织范围校验 → beforeWrite → UPDATE。顺序耦合且历史踩过坑（项目记忆记录了「autoFill 曾静默覆盖客户端提交的名称列」，靠加 `hasOwn(body, autoFill.target)` 守卫修）。

### 5.3 `autoFill` 被误用作外键级联

`autoFill` 的设计语义是「按来源主数据带出名称快照」，但分包合同用它传播外键：

```js
autoFill: [
  // 分包签约主体始终跟随所属总包：总包变更时同步其 org_id 与 org_name 快照
  { target: 'org_id', source: 'main_contract_id',
    ref: { table: 'main_contracts', valueColumn: 'id', labelColumn: 'org_id' } },
  { target: 'org_name', source: 'main_contract_id',
    ref: { table: 'main_contracts', valueColumn: 'id', labelColumn: 'org_name' } },
  { target: 'vendor_name', source: 'vendor_id', ref: COMPANY_REF },
],
```

`findRef` 只取 `label` 一列，所以数值外键被当成"标签"传递；同时 `derived` 机制（`field.derived = { source, table, valueColumn, resultColumn, overridable }`）做的是几乎同样的「按来源带出」，两套机制职责重叠，读者必须同时理解 autoFill / derived / computedFields 三套。

### 5.4 事务内 N+1 查询 + 行锁跨多次往返

```js
await conn.beginTransaction();
const [rows] = await conn.query(`SELECT * FROM \`${config.table}\` WHERE id = ? FOR UPDATE`, [id]);
// ... 对每个 ref 字段一次 SELECT 校验存在性/启用状态
for (const field of config.fields) {
  if (field.type === 'ref' && !field.immutable && hasOwn(body, field.name) && merged[field.name] !== null) {
    if (existing && String(merged[field.name] ?? '') === String(existing[field.name] ?? '')) continue;
    const row = await findRef(conn, field.ref, merged[field.name]);
    if (!row) { await conn.rollback(); fail(res, `${field.label}不存在或已停用`); return; }
  }
}
// ... autoFill 每个一条 SELECT，derived 每个一条 SELECT，beforeWrite 里还有自定义 SELECT
```

`main` 模块 13 个字段、`sub` 模块 15 个字段，其中 ref/derived/autoFill 各若干，单次保存可能在 `FOR UPDATE` 持锁期间发起 5~10 次往返。

### 5.5 其他工厂能力缺口

```js
// 关键词 LIKE 未转义通配符，用户输入 % 会匹配全表
if (keyword && config.keywordColumns?.length) {
  where.push(`(${config.keywordColumns.map((c) => `${c} LIKE ?`).join(' OR ')})`);
  const kw = `%${keyword}%`;
  for (let i = 0; i < config.keywordColumns.length; i += 1) params.push(kw);
}
```

- 无 `GET /:id` 单条查询路由（前端依赖列表行对象做编辑回填）；
- 排序只允许 `config.fields` 内的列名，`extraColumns`/join 别名不可排序：

```js
if (!sortField || !sortOrder || !(config.fields ?? []).some((field) => field.name === sortField)) {
  return defaultOrder;
}
return `(t.\`${sortField}\` IS NULL) ASC, t.\`${sortField}\` ${sortOrder}, t.id DESC`;
```

- DELETE **没有** `beforeWrite` 钩子，业务删除前置校验只能依赖外键报错兜底 + 各模块自己另写路由：

```js
} catch (error) {
  if (error.code === 'ER_ROW_IS_REFERENCED_2') {
    await conn.rollback();
    fail(res, '该记录已被其他业务数据引用，无法删除');
    return;
  }
  throw error;
}
```

- `updates.length === 0` 时用 `conn.rollback()` 当作「无变更直接返回」的实现手段。

### 想听 Gemini 判断

- `autoFill` / `derived` / `computedFields` 三套派生机制能否统一成一个 `derivations: [{ target, from, mode: 'snapshot'|'copy'|'expr', onSourceChange }]`？
- 全量 PUT（前端提交所有字段）+ 后端部分更新 + 快照冻结 + `overridable` 的组合是否本身就该改成 PATCH/显式 diff 语义？
- HTTP 200 信封要不要一次性改成真实状态码？改造面（前端拦截器 + 所有页面 catch 分支）多大、值不值？

---

## 6. 计算列/聚合口径活在拼接的 SQL 字符串里，且列表每行重复计算

### 6.1 「过期物理列 + 运行时 SQL 派生」的模式

`server/utils/contractSql.mjs` 导出返回 SQL 片段的函数：

```js
/** 总包收款实际到账合计（仅 status = 'received'） */
export function mainReceivedAmtSql(alias = 't') {
  return `(SELECT COALESCE(SUM(r.rec_amt), 0) FROM receipts r WHERE r.main_contract_id = ${alias}.id AND r.status = 'received')`;
}

/** 总包销项开票净额合计（含红字负数） */
export function mainInvoicedAmtSql(alias = 't') {
  return `(SELECT COALESCE(SUM(io.inv_amt), 0) FROM invoice_out io WHERE io.main_contract_id = ${alias}.id)`;
}

/** 总包合同状态（严禁直接读物理 status 列，该列已过期） */
export function mainStatusSql(alias = 't') {
  return `CASE
  WHEN ${alias}.sign_date IS NULL THEN 'unsigned'
  WHEN ${alias}.settle_amt > 0
    AND ${mainReceivedAmtSql(alias)} = ${alias}.settle_amt
    AND ${mainInvoicedAmtSql(alias)} = ${alias}.settle_amt THEN 'finalized'
  WHEN ${alias}.finish_date IS NOT NULL THEN 'completed'
  ELSE 'in_progress'
END`;
}
```

三个观察点：

1. `main_contracts.status` / `sub_contracts.status` 是**已过期但仍留在表里的物理列**，真实状态每次查询现算；`fields` 里标 `computed: true` 因而在 POST/PUT 中永不写入。也就是说库里存着一个长期说谎的列，任何直连数据库的人（含报表/DBA）都可能误读。
2. `mainStatusSql` 内部又调 `mainReceivedAmtSql`/`mainInvoicedAmtSql`，而列表查询把这两个也作为 `extraColumns` 输出 → 同一条 SQL 里每个相关子查询对每行执行 2 次。
3. 金额「已完结」判定用 `SUM(dec) = settle_amt` 精确相等。请评估 DECIMAL 求和与列 scale 不一致、或存在多条红字/退款记录时的判定脆弱性。

### 6.2 列表查询每行执行多个相关子查询

```js
extraColumns: [
  { alias: 'received_amt', expr: MAIN_RECEIVED_AMT_SQL },
  { alias: 'invoiced_amt', expr: MAIN_INVOICED_AMT_SQL },
  { alias: 'org_locked', expr: mainOrgLockedSql('t') },
  { alias: 'has_doc_downstream', expr: mainDocDownstreamSql('t') },
],
computedFields: [{ name: 'status', expr: MAIN_STATUS_SQL }],
```

且分页 COUNT 也带同样的 FROM + JOIN：

```js
const [[countRow]] = await pool.query(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`, params);
const [rows] = await pool.query(`${selectSql} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
  [...params, pageSize, (current - 1) * pageSize]);
```

`pageSize` 上限 100。详情接口 `contractDetail.mjs` 用另一条巨型 SQL 再算一遍同类口径：

```js
const MAIN_SUMMARY_SQL = `
  SELECT t.*,
    (${mainStatusSql('t')}) AS __status,
    (${isSettledSql('t')}) AS __is_settled,
    (${baseAmtSql('t')}) AS __base_amt,
    (${mainReceivedAmtSql('t')}) AS __received_amt,
    (SELECT COALESCE(SUM(r.rec_amt), 0) FROM receipts r WHERE r.main_contract_id = t.id AND r.status = 'applied') AS __applied_amt,
    (${mainInvoicedAmtSql('t')}) AS __inv_out_net_amt,
    (${mainSubContractAmtSql('t')}) AS __sub_contract_amt,
    (${mainSubPaidAmtSql('t')}) AS __sub_paid_amt,
    (SELECT COUNT(*) FROM receipts r2 WHERE r2.main_contract_id = t.id) AS __count_receipts,
    (SELECT COUNT(*) FROM invoice_out io2 WHERE io2.main_contract_id = t.id) AS __count_invoice_out,
    (SELECT COUNT(*) FROM sub_contracts sc2 WHERE sc2.main_contract_id = t.id) AS __count_sub_contracts,
    (SELECT COUNT(*) FROM bonds b WHERE ${mainBondsScopeSql('b', 't.id')}) AS __count_bonds,
    (SELECT COUNT(*) FROM files f WHERE f.main_contract_id = t.id AND f.file_module IN (${MAIN_ARCHIVE_FILE_MODULE_SQL})) AS __count_files,
    (SELECT COUNT(*) FROM op_logs l WHERE l.module IN (${MAIN_LOG_MODULE_SQL}) AND l.record_id = t.id) AS __count_op_logs,
    (SELECT COUNT(*) FROM bonds b2 WHERE ${mainBondsScopeSql('b2', 't.id')} AND b2.status = 'in_force') AS __bonds_in_force,
    (SELECT COUNT(*) FROM bonds b3 WHERE ${mainBondsScopeSql('b3', 't.id')} AND ${bondNearDueSql('b3')}) AS __bonds_near_due,
    ${mainOrgLockedSql('t')} AS __org_locked,
    ${mainDocDownstreamSql('t')} AS __has_doc_downstream
  FROM main_contracts t
  WHERE t.id = ?`;
```

### 6.3 靠 `__` 前缀临时列传递计算值（三处隐式约定）

```js
// crud.mjs：计算列先用临时别名返回，查询后覆盖同名列
for (const computed of config.computedFields ?? []) {
  extraCols.push(`(${computed.expr}) AS \`__computed_${computed.name}\``);
}

/** 用查询返回的临时计算列覆盖记录上的同名字段 */
function applyComputedFields(config, row) {
  if (!row) return row;
  for (const computed of config.computedFields ?? []) {
    const tempKey = `__computed_${computed.name}`;
    if (hasOwn(row, tempKey)) {
      row[computed.name] = row[tempKey];
      delete row[tempKey];
    }
  }
  return row;
}
```

```js
// contractDetail.mjs：另一套剥离约定
/** 剥离 SQL 内部字段（__ 前缀） */
function pickContract(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (!key.startsWith('__')) out[key] = value;
  }
  return out;
}
```

同一份业务口径要靠 `IN` 字面量拼接，只靠注释约束不接收用户输入：

```js
/** 生成 IN 字面量：仅用于代码内常量，不接收用户输入 */
function sqlLiteralIn(list) {
  return list.map((item) => `'${String(item).replace(/'/g, "''")}'`).join(', ');
}
```

### 想听 Gemini 判断

- 状态类派生值：继续 SQL 现算、改为写时物化列 + 触发式重算、还是加视图/生成列？各自的失效场景是什么？
- 过期物理列 `status` 是否应立即 DROP（风险：`logFields.ts` 与历史 op_logs 仍引用），还是保留 + 重命名为 `status_legacy`？
- 这些「状态机 + 锁定判定」逻辑目前无法脱离 MySQL 单测。是否值得把它们下沉为 JS 纯函数 + 少量 SQL 集成测试，接受多次查询换可测性？
- 有无必要给这批 SQL 建索引清单/加 EXPLAIN 门禁？

---

## 7. 错误处理与响应约定不统一

### 7.1 前端拦截器：成功不解包、错误分层兜底

`frontend/src/api/request.ts`：

```ts
export async function request<T = unknown>(url: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', params, data, headers, skipErrorHandler = false, responseType } = options;
  try {
    const response = await http.request<unknown>({ url, method, params, data, headers, responseType });
    const body = response.data;
    if (isEnvelope(body) && body.success === false) {
      const error = new BizError(body);
      if (!skipErrorHandler) showBizError(error);
      throw error;
    }
    unauthorizedNotified = false;
    return body as T;   // ← 返回整个信封，调用方自己 .data
  } catch (error) {
    if (error instanceof BizError) throw error;
    const axiosError = axios.isAxiosError(error) ? error : null;
    const response = axiosError?.response;
    if (response) {
      if (response.status === 401) {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('wtu:unauthorized'));
        if (!skipErrorHandler && shouldNotifyUnauthorized()) {
          showMessage('登录已失效，请重新登录', 'error', 'auth-unauthorized');
        }
      } else if (!skipErrorHandler) {
        const serverMessage = (response.data as Partial<ResponseStructure> | undefined)?.errorMessage;
        showMessage(serverMessage || getHttpStatusMessage(response.status));
      }
    } else if (!skipErrorHandler) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) showMessage('网络不可用，请检查网络连接后重试');
      else if (axiosError?.code === 'ECONNABORTED') showMessage('请求超时，请检查网络后重试');
      else if (axiosError?.request) showMessage('无法连接服务器，请检查网络或服务状态后重试');
      else showMessage('请求发生异常，请稍后重试');
    }
    throw error;
  }
}
```

每个调用点都要写 `res.data` / `res.total`，且类型全靠调用处手写泛型：

```ts
const res = await request<{ success: boolean; data: T }>(`${apiBase}/${id}`, { method: 'PUT', data: payload });
savedRecord = res?.data ?? null;
```

### 7.2 为真实状态码写的中文文案基本是死代码

```ts
function getHttpStatusMessage(status: number): string {
  if (status === 403) return '当前账号没有执行此操作的权限';
  if (status === 404) return '请求的数据不存在或已被删除';
  if (status === 409) return '数据已被他人修改，请刷新后重试';
  if (status === 422) return '提交的内容不符合要求，请检查后重试';
  if (status === 429) return '操作过于频繁，请稍后重试';
  if (status >= 500) return '服务暂时不可用，请稍后重试';
  return `请求失败（HTTP ${status}），请稍后重试`;
}
```

后端除 401/403 外一律 200（见 §5.1），因此 404/409/422/429 分支实际只有 `/api` 404 兜底与未处理异常 500 能命中。

### 7.3 REDIRECT 分支绕过路由且丢失 redirect 参数

```ts
case ErrorShowType.REDIRECT:
  window.location.href = '/login';
  break;
```

而项目正常登录失效路径是 `RequireAuth` → `/login?redirect=<原路径>`（`utils/redirect.ts`），两条路径行为不一致。

### 7.4 登录态与权限刷新

```ts
// authStore.tsx
interface AuthContextValue {
  /** 预留：后端尚未返回权限数组时保持 null，菜单默认全部可见（与旧版行为一致） */
  permissions: ModulePermission[] | null;   // ← 注释已过时，后端现已返回 permissions
  refreshUser: (options?: { silent?: boolean }) => Promise<CurrentUser | null>;
  canAccessModule: (moduleKey: string) => boolean;
  canEditModule: (moduleKey: string) => boolean;
}
```

- 权限只在 `refreshUser()` 时拉取，管理员改了某人权限后，被改用户的界面不会变（需刷新页面/重新登录）。
- 上述注释与实际实现不符，属于文档漂移。
- `mountedRef` 手写守卫（`useEffect` 里 set true/false）在 React 19 + StrictMode 下是可行但非惯用做法。

### 想听 Gemini 判断

- 前端统一解包（拦截器直接返回 `data`，错误用类型化异常）与「保留信封以兼容旧 Umi 写法」的取舍。
- 权限实时性：轮询 / `currentUser` 随写响应返回 / 靠 ETag 失效，哪个对这个系统成本最低。
- 若改成真实 HTTP 状态码，`success:false` 信封是否还有必要保留？

---

## 8. 会话与安全的具体缺口

### 8.1 后端入口

`server/index.mjs` 全文只有 131 行，中间件仅 `express.json()` + `session()`：

```js
const app = express();
const PORT = Number(process.env.API_PORT || 3050);

app.disable('x-powered-by');
app.use(express.json());            // 无 limit 显式配置、无 helmet、无 cors、无 rate-limit、无请求日志

// 本地开发使用的内存 session；生产环境需替换为 Redis / MySQL store
app.use(
  session({
    name: 'wtu.sid',
    secret: process.env.SESSION_SECRET || 'wtu-local-dev-secret',   // ← 生产漏配静默降级为已知密钥
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 },
    // 无 secure；app 也未 set('trust proxy')
  }),
);

/** 健康检查：同时验证数据库连通性 */
app.get('/api/health', async (_req, res) => {
  const [[{ tables }]] = await pool.query(
    'SELECT COUNT(*) AS tables FROM information_schema.tables WHERE table_schema = ?', [process.env.DB_NAME]);
  const [[{ users }]] = await pool.query('SELECT COUNT(*) AS users FROM users');
  res.send({ success: true, data: { database: process.env.DB_NAME, host: `${process.env.DB_HOST}:${process.env.DB_PORT}`, tables, users } });
  // ← 免鉴权泄露库名、DB 主机端口、表数量、用户数量
});
```

### 8.2 登录：无会话再生、无失败限流

`server/routes/auth.mjs`：

```js
const user = await queryOne(`SELECT ${USER_COLUMNS}, password FROM users WHERE username = ? LIMIT 1`, [username]);
const passwordMatched = user && (await bcrypt.compare(String(password), user.password));

if (!user || user.status !== 'active' || !passwordMatched) {
  res.send({ status: 'error', type, currentAuthority: 'guest' });   // HTTP 200，且无失败计数/延迟/锁定
  return;
}

req.session.userId = user.id;      // ← 未 req.session.regenerate()，存在会话固定风险
await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
res.send({ status: 'ok', type, currentAuthority: user.role });
```

### 8.3 每请求一次用户表查询

`server/middleware/auth.mjs`：

```js
export async function requireAuth(req, res, next) {
  const userId = req.session?.userId;
  if (!userId) { res.status(401).send({ /* ... */ }); return; }
  const user = await queryOne(
    'SELECT id, username, full_name, role, status, org_id, data_scope FROM users WHERE id = ? LIMIT 1', [userId]);
  if (!user || user.status !== 'active') { res.status(401).send({ /* ... */ }); return; }
  req.currentUser = user;
  next();
}
```

（这条我认为可接受，请确认是否值得引入请求级缓存。）

### 8.4 数据范围判定在每个 handler 重复出现

```js
// 列表
if (orgField) {
  const scopeOrgId = visibleOrgId(req.currentUser);
  if (scopeOrgId !== null) { where.push(`t.\`${orgField}\` = ?`); params.push(scopeOrgId); }
}
// 新建
if (orgField && !isOrgInScope(req.currentUser, values[orgField])) { await conn.rollback(); forbidden(res, '无权操作该组织的数据'); return; }
// 编辑（两处：existing 一次、next 一次）
if (orgField && !isOrgInScope(req.currentUser, existing[orgField])) { /* ... */ }
if (orgField && !isOrgInScope(req.currentUser, nextOrgId)) { forbidden(res, '无权将数据变更到其他组织'); return; }
```

判定本身集中在 `permissions.mjs`（好），但**应用点**散落在每个路由的每个 handler，新增一个非工厂路由（`contractDetail` / `invoiceDetail` / `cashDetail` / `bankAccounts` 共约 2600 行）就得手工重做一遍。漏一次就是跨组织数据泄露。

### 8.5 做得对的部分（请勿建议"加强"这些）

上传有扩展名白名单与大小限制（`files.mjs:201-226`）：

```js
limits: { fileSize: settings.maxSizeBytes, files: 50 },
fileFilter: (_req, file, cb) => {
  if (!ext || !settings.allowedExtSet.has(ext)) { /* 拒绝 */ }
},
// error?.code === 'LIMIT_FILE_SIZE' → `单个文件大小不能超过 ${settings.maxSizeMb} MB`
```

路径穿越有防护（`crud.mjs`）：

```js
function resolveUploadAbsPath(uploadRoot, relativePath) {
  if (!relativePath) return null;
  const root = path.resolve(uploadRoot);
  const abs = path.resolve(root, String(relativePath));
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  return abs;
}
```

删除有乐观锁 + 外键保护，`sameSite: 'lax'` + `httpOnly` 已挡住跨站表单写。

### 想听 Gemini 判断

- 按「内部系统 / 单机部署 / 可能有内网暴露」的前提，把上面缺口分成「必须修」和「可接受」两档。
- 会话固定与生产密钥兜底这两条的最小修复代价。
- 数据范围（RLS）有没有比「每个 handler 手写 where」更可靠的实现手段（视图、`SET @org_id` + 策略、仓储层强制注入）？

---

## 9. 运维与可靠性缺口

```js
async function start() {
  try {
    await pool.query('SELECT 1');
    console.log(`[server] MySQL connected: ${process.env.DB_USER}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`);
  } catch (error) {
    console.error('[server] MySQL connection failed:', error.message);   // 只打日志，仍然继续 listen
  }
  app.listen(PORT, () => { console.log(`[server] API listening on http://localhost:${PORT}`); });
}
start();
// 无 SIGTERM/SIGINT 处理、无 pool.end()、无 unhandledRejection 兜底、无进程守护说明
```

附件物理文件删除是提交后的 fire-and-forget，进程崩溃即产生孤儿文件，且无对账/GC 任务：

```js
await conn.commit();
void removePhysicalFiles(attachmentPaths);   // 内部逐个 fs.promises.unlink(...).catch(warn)
res.send({ success: true, data: {} });
```

其它：

- 无请求日志、无 trace id，错误只有 `console.error('[${moduleKey}] update failed:', error)`；
- 迁移脚本双目录并存（本仓库 `scripts/sql/`，旧工程 `wtu_v3/backend/migrations/`），无迁移执行器、无 `schema_migrations` 版本表，DDL 靠手工对实时库执行；项目记忆明确记录了「DDL 变更优先直改实时库并延后补迁移脚本」这一决策——请评估其在有备份/无备份场景下的可恢复性；
- 前端 22 个文件硬编码 `'/api/...'` 字符串，13 个组件/页面绕过 `src/api/` 层直接 `import { request }`（含 CrudPage、CashFlowTab、四个 contract-detail Tab、RecordFilesField、InvoiceDetailDrawer、logs、main/sub contracts 等）。

---

## 10. API/类型层的三个具体问题

1. 行类型在每个页面重复定义并带逃逸索引（全项目 9 处 `: any`，Biome `noExplicitAny` 已设为 off）：

```ts
interface ReceiptRow {
  id: number;
  version: number;
  org_name?: string | null;
  rec_amt: string;              // 金额是字符串（DECIMAL 直传）
  status: string;               // 枚举退化为 string，无联合类型约束
  [key: string]: any;           // ← 逃逸舱
}
```

2. 后端把数据库原始列名直接吐给前端：`rec_amt` / `pay_amt` / `inv_amt` / `acct_no` / `acct_bank` / `org_id` / `main_contract_id`。CrudPage 的 `fields[].name` 必须与列名逐字一致，前端提交体也是列名。
3. 金额类型三套并存：后端 `Number(str)` → JSON number、详情接口 `toAmount()` 返回 `toFixed(2)` 字符串、前端 `formatAmount()` 再解析；`CashFlowTab` 内部字段名统一叫 `amount`，提交时映射回 `rec_amt`/`pay_amt`。

---

## 11. 明确「不需要动」的部分（避免过度重构建议）

- 前端无 TODO/FIXME/`as any`/`console.log` 残留；strict TS 通过；Biome + husky + commitlint + lint-staged 齐备（只是范围问题）。
- 已按 antd v6 官方规范使用 `App.useApp()` 取代静态 `message.*`/`Modal.*`；组件查询走 `@ant-design/cli`。
- 页面合并方向正确：`InvoiceListPage`（进销项共用 config）、`CashFlowTab`（收款付款共用 config）、`useContractSummary`（总包分包详情共用）、CrudPage 拆 index/types/fieldUtils。
- `submitLockRef` 覆盖「校验 → 守卫 → 请求 → 回调」整段的防重复提交设计正确。
- 401 并发去重（`unauthorizedNotified` + `key` 去重 Toast）实现干净。
- 乐观锁 + 同列去重映射（`setUpdate`）+ 中文错误文案集中化（`CHECK_MESSAGES` / `mapDuplicateError`）方向正确。
- 附件「新建先暂存、记录 ID 拿到后补传」的两阶段策略合理。

---

## 12. 请输出

对每条问题（§1–§10）给出：

1. **严重度**（阻塞级 / 技术债 / 可接受）与判定理由，请按「1 人团队、内部系统、仍在快速迭代」校准，不要按 SaaS 标准。
2. **最小可行修复**（改动文件清单 + 预估工作量 + 回归风险点）。
3. 若你认为**不该修**，请直接说明理由，并指出我在文档里的哪个前提判断有误。
4. 最后给出一个跨条目的**执行顺序建议**（哪些必须串行、哪些可并行、哪些做完能自动消灭其他条目）。

特别希望得到明确结论的三个开放问题：

- Q1：后端 TS 化 + 建测试体系，还是只做门禁范围扩展？（§1）
- Q2：字段/枚举/权限的单一事实源该放在哪一层？（§2）
- Q3：CrudPage 该重构拆分还是冻结现状、只补文档与局部修补？（§3、§4）
