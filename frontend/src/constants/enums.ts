export interface EnumEntry {
  label: string;
  color?: string;
}

export type EnumDict = Record<string, EnumEntry>;

export const toOptions = (dict: EnumDict) =>
  Object.entries(dict).map(([value, item]) => ({
    value,
    label: item.label,
  }));

export const toValueEnum = (dict: EnumDict) =>
  Object.fromEntries(
    Object.entries(dict).map(([value, item]) => [value, { text: item.label }]),
  ) as Record<string, { text: string }>;

export function enumText(
  dict: EnumDict,
  value: unknown,
  fallback = '-',
): string {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  const key = String(value);
  return dict[key]?.label ?? fallback;
}

export function enumColor(
  dict: EnumDict,
  value: unknown,
  fallback = 'default',
): string {
  if (value === null || value === undefined) {
    return fallback;
  }
  return dict[String(value)]?.color ?? fallback;
}

/** 合同状态 */
export const CONTRACT_STATUS: EnumDict = {
  unsigned: { label: '未签约', color: 'default' },
  in_progress: { label: '执行中', color: 'processing' },
  completed: { label: '已竣工', color: 'success' },
  finalized: { label: '已完结', color: 'cyan' },
};
export const CONTRACT_STATUS_OPTIONS = toOptions(CONTRACT_STATUS);
export const CONTRACT_STATUS_VALUE_ENUM = toValueEnum(CONTRACT_STATUS);

/** 分包类型 */
export const SUB_CONTRACT_TYPE: EnumDict = {
  specialty: { label: '专业分包', color: 'blue' },
  labor: { label: '劳务分包', color: 'cyan' },
  service: { label: '其他服务', color: 'purple' },
  material: { label: '材料采购', color: 'gold' },
};
export const SUB_CONTRACT_TYPE_OPTIONS = toOptions(SUB_CONTRACT_TYPE);
export const SUB_CONTRACT_TYPE_VALUE_ENUM = toValueEnum(SUB_CONTRACT_TYPE);

/** 收款状态 */
export const RECEIPT_STATUS: EnumDict = {
  applied: { label: '已申请', color: 'processing' },
  received: { label: '已到账', color: 'success' },
};
export const RECEIPT_STATUS_OPTIONS = toOptions(RECEIPT_STATUS);
export const RECEIPT_STATUS_VALUE_ENUM = toValueEnum(RECEIPT_STATUS);

/** 付款状态 */
export const PAYMENT_STATUS: EnumDict = {
  applied: { label: '已申请', color: 'processing' },
  paid: { label: '已付款', color: 'success' },
};
export const PAYMENT_STATUS_OPTIONS = toOptions(PAYMENT_STATUS);
export const PAYMENT_STATUS_VALUE_ENUM = toValueEnum(PAYMENT_STATUS);

/** 担保类型 */
export const BOND_TYPE: EnumDict = {
  performance: { label: '履约担保', color: 'blue' },
  migrant_worker: { label: '民工担保', color: 'cyan' },
  other: { label: '其他担保', color: 'default' },
};
export const BOND_TYPE_OPTIONS = toOptions(BOND_TYPE);
export const BOND_TYPE_VALUE_ENUM = toValueEnum(BOND_TYPE);

/** 担保状态 */
export const BOND_STATUS: EnumDict = {
  pending: { label: '待登记', color: 'default' },
  in_force: { label: '担保中', color: 'processing' },
  refunded: { label: '已退还', color: 'success' },
  expired: { label: '已过期', color: 'warning' },
  replaced: { label: '已替换', color: 'default' },
};
export const BOND_STATUS_OPTIONS = toOptions(BOND_STATUS);
export const BOND_STATUS_VALUE_ENUM = toValueEnum(BOND_STATUS);

/** 担保约定形式 */
export const BOND_PLAN_FORM: EnumDict = {
  cash: { label: '现金', color: 'default' },
  letter: { label: '保函', color: 'default' },
  any: { label: '不限', color: 'default' },
};
export const BOND_PLAN_FORM_OPTIONS = toOptions(BOND_PLAN_FORM);
export const BOND_PLAN_FORM_VALUE_ENUM = toValueEnum(BOND_PLAN_FORM);

/** 担保实际缴纳形式 */
export const BOND_ACTUAL_FORM: EnumDict = {
  cash: { label: '现金', color: 'default' },
  letter: { label: '保函', color: 'default' },
};
export const BOND_ACTUAL_FORM_OPTIONS = toOptions(BOND_ACTUAL_FORM);
export const BOND_ACTUAL_FORM_VALUE_ENUM = toValueEnum(BOND_ACTUAL_FORM);

/** 启用状态（0/1，组织与单位共用） */
export const ACTIVE_STATUS: EnumDict = {
  '1': { label: '启用', color: 'success' },
  '0': { label: '停用', color: 'default' },
};
export const ACTIVE_STATUS_OPTIONS = toOptions(ACTIVE_STATUS);
export const ACTIVE_STATUS_VALUE_ENUM = toValueEnum(ACTIVE_STATUS);

/** 系统设置值类型 */
export const SETTING_VALUE_TYPE: EnumDict = {
  string: { label: '文本', color: 'default' },
  boolean: { label: '布尔', color: 'default' },
  number: { label: '数字', color: 'default' },
  json: { label: 'JSON', color: 'default' },
};
export const SETTING_VALUE_TYPE_OPTIONS = toOptions(SETTING_VALUE_TYPE);
export const SETTING_VALUE_TYPE_VALUE_ENUM = toValueEnum(SETTING_VALUE_TYPE);

/** 布尔标记（0/1） */
export const FLAG_YES_NO: EnumDict = {
  '1': { label: '是', color: 'success' },
  '0': { label: '否', color: 'default' },
};
export const FLAG_YES_NO_VALUE_ENUM = toValueEnum(FLAG_YES_NO);

/** 用户角色 */
export const USER_ROLE: EnumDict = {
  admin: { label: '管理员', color: 'gold' },
  finance: { label: '财务', color: 'blue' },
  project_manager: { label: '项目经理', color: 'purple' },
  leader: { label: '领导', color: 'cyan' },
  user: { label: '普通用户', color: 'default' },
};

/** 用户状态 */
export const USER_STATUS: EnumDict = {
  active: { label: '正常', color: 'success' },
  disabled: { label: '禁用', color: 'default' },
};
export const USER_STATUS_OPTIONS = toOptions(USER_STATUS);
export const USER_STATUS_VALUE_ENUM = toValueEnum(USER_STATUS);

/** 数据范围 */
export const DATA_SCOPE: EnumDict = {
  self_org: { label: '本组织', color: 'default' },
  all_orgs: { label: '全部组织', color: 'default' },
};
export const DATA_SCOPE_OPTIONS = toOptions(DATA_SCOPE);
export const DATA_SCOPE_VALUE_ENUM = toValueEnum(DATA_SCOPE);

/** 银行账户状态 */
export const BANK_ACCOUNT_STATUS: EnumDict = {
  active: { label: '正常', color: 'success' },
  frozen: { label: '冻结', color: 'warning' },
  closed: { label: '销户', color: 'default' },
};
export const BANK_ACCOUNT_STATUS_OPTIONS = toOptions(BANK_ACCOUNT_STATUS);

/** 发票税率标签颜色 */
export const TAX_RATE_COLOR: Record<string, string> = {
  '0': 'default',
  '1': 'cyan',
  '3': 'blue',
  '5': 'purple',
  '6': 'green',
  '9': 'orange',
  '13': 'magenta',
};

export function taxRateColor(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return 'default';
  }
  return TAX_RATE_COLOR[String(Number(value))] ?? 'default';
}

/** 操作日志模块（与 op_logs.module 一一对应） */
export const LOG_MODULE: EnumDict = {
  main: { label: '总包合同', color: 'default' },
  sub: { label: '分包合同', color: 'default' },
  receive: { label: '收款管理', color: 'default' },
  pay: { label: '付款管理', color: 'default' },
  in: { label: '进项发票', color: 'default' },
  out: { label: '销项发票', color: 'default' },
  bond: { label: '担保管理', color: 'default' },
  company: { label: '单位管理', color: 'default' },
  org: { label: '组织管理', color: 'default' },
  user: { label: '用户管理', color: 'default' },
  system: { label: '系统管理', color: 'default' },
  file: { label: '文件管理', color: 'default' },
  bank_account: { label: '银行账户', color: 'default' },
};
export const LOG_MODULE_OPTIONS = toOptions(LOG_MODULE);
export const LOG_MODULE_VALUE_ENUM = toValueEnum(LOG_MODULE);

/** 操作日志动作 */
export const LOG_ACTION: EnumDict = {
  create: { label: '新增', color: 'default' },
  update: { label: '修改', color: 'default' },
  delete: { label: '删除', color: 'default' },
  login: { label: '登录', color: 'default' },
  logout: { label: '退出', color: 'default' },
  export: { label: '导出', color: 'default' },
  import: { label: '导入', color: 'default' },
  batch_update: { label: '批量修改', color: 'default' },
  batch_delete: { label: '批量删除', color: 'default' },
};
export const LOG_ACTION_OPTIONS = toOptions(LOG_ACTION);
export const LOG_ACTION_VALUE_ENUM = toValueEnum(LOG_ACTION);
