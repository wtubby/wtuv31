import {
  BANK_ACCOUNT_STATUS,
  BOND_ACTUAL_FORM,
  BOND_PLAN_FORM,
  BOND_STATUS,
  BOND_TYPE,
  CONTRACT_STATUS,
  DATA_SCOPE,
  type EnumDict,
  FLAG_YES_NO,
  PAYMENT_STATUS,
  RECEIPT_STATUS,
  SETTING_VALUE_TYPE,
  SUB_CONTRACT_TYPE,
  USER_ROLE,
  USER_STATUS,
} from './enums';

interface LogModuleMeta {
  label: string;
  fields: Record<string, string>;
  enums?: Record<string, EnumDict>;
}

const CONTRACT_COMMON_FIELDS: Record<string, string> = {
  id: 'ID',
  org_id: '签约主体',
  org_name: '签约主体',
  contract_name: '合同名称',
  status: '合同状态',
  contract_amt: '合同金额',
  settle_amt: '结算金额',
  sign_date: '签约日期',
  start_date: '开工日期',
  finish_date: '竣工日期',
  settle_date: '结算日期',
  remarks: '备注',
};

const INVOICE_COMMON_FIELDS: Record<string, string> = {
  id: 'ID',
  org_id: '签约主体',
  org_name: '签约主体',
  main_contract_id: '关联总包合同',
  main_contract_name: '关联总包合同',
  sub_contract_id: '关联分包合同',
  sub_contract_name: '关联分包合同',
  inv_no: '发票号码',
  inv_code: '发票代码',
  inv_date: '开票日期',
  inv_amt: '发票金额',
  tax_rate: '税率(%)',
  buyer_name: '购买方名称',
  seller_name: '销售方名称',
  remarks: '备注',
};

const BANK_ACCOUNT_FIELDS: Record<string, string> = {
  id: 'ID',
  org_id: '归属组织',
  company_id: '归属单位',
  acct_name: '账户名称',
  acct_no: '账号',
  acct_bank: '开户银行',
  is_default: '默认账号',
  status: '账户状态',
  remarks: '备注',
};

const FILE_FIELDS: Record<string, string> = {
  id: 'ID',
  org_id: '签约主体',
  org_name: '签约主体',
  file_module: '文件模块',
  file_module_label: '文件模块',
  file_tag: '资料类型',
  file_tag_label: '资料类型',
  tag_name: '资料类型',
  record_id: '关联业务记录ID',
  main_contract_id: '归属总包合同',
  main_contract_name: '归属总包合同',
  sub_contract_id: '归属分包合同',
  sub_contract_name: '归属分包合同',
  orig_filename: '原始文件名',
  size: '文件大小(字节)',
  file_type: '文件类型',
  file_path: '文件存储路径',
  creator_id: '上传人',
  scope: '归档范围',
  contract_id: '合同ID',
  file_count: '文件数量',
  row_count: '记录数量',
  filters: '筛选条件',
};

/** 13 个日志模块的中文字段与枚举翻译字典（main/sub/.../file/bank_account） */
export const LOG_FIELDS: Record<string, LogModuleMeta> = {
  main: {
    label: '总包合同',
    fields: {
      ...CONTRACT_COMMON_FIELDS,
      org_short_name: '签约主体简称',
      client_id: '发包单位',
      client_name: '发包单位',
      warranty_years: '保修年限（年）',
      warranty_date: '保修截止日期',
    },
    enums: { status: CONTRACT_STATUS },
  },
  sub: {
    label: '分包合同',
    fields: {
      ...CONTRACT_COMMON_FIELDS,
      contract_name: '分包合同名称',
      org_short_name: '签约主体简称',
      vendor_id: '分包单位',
      vendor_name: '分包单位',
      main_contract_id: '关联总包合同',
      main_contract_name: '关联总包合同',
      type: '分包类型',
    },
    enums: { type: SUB_CONTRACT_TYPE, status: CONTRACT_STATUS },
  },
  receive: {
    label: '收款管理',
    fields: {
      id: 'ID',
      org_id: '签约主体',
      org_name: '签约主体',
      main_contract_id: '关联总包合同',
      main_contract_name: '关联总包合同',
      apply_date: '请款日期',
      rec_date: '实际到账日期',
      rec_amt: '收款金额',
      payer_name: '付款方名称',
      payee_name: '收款方名称',
      status: '收款状态',
      acct_name: '收款账户名',
      acct_no: '收款账号',
      acct_bank: '开户银行',
      remarks: '备注',
    },
    enums: { status: RECEIPT_STATUS },
  },
  pay: {
    label: '付款管理',
    fields: {
      id: 'ID',
      org_id: '签约主体',
      org_name: '签约主体',
      sub_contract_id: '关联分包合同',
      sub_contract_name: '关联分包合同',
      apply_date: '申请日期',
      pay_date: '实际付款日期',
      pay_amt: '付款金额',
      payer_name: '付款方名称',
      payee_name: '收款方名称',
      status: '付款状态',
      acct_name: '收款账户名',
      acct_no: '收款账号',
      acct_bank: '开户银行',
      remarks: '备注',
    },
    enums: { status: PAYMENT_STATUS },
  },
  in: {
    label: '进项发票',
    fields: { ...INVOICE_COMMON_FIELDS },
  },
  out: {
    label: '销项发票',
    fields: { ...INVOICE_COMMON_FIELDS },
  },
  bond: {
    label: '担保管理',
    fields: {
      id: 'ID',
      org_id: '签约主体',
      org_name: '签约主体',
      main_contract_id: '关联总包合同',
      main_contract_name: '关联总包合同',
      sub_contract_id: '关联分包合同',
      sub_contract_name: '关联分包合同',
      type: '担保类型',
      plan_amt: '合同约定金额',
      plan_form: '合同约定形式',
      actual_form: '实际缴纳形式',
      actual_amt: '实际缴纳金额',
      status: '担保状态',
      renewed_from_id: '续保来源担保',
      bond_no: '保函编号',
      payee_acct_name: '收款方账户名',
      payee_acct_no: '收款方账号',
      payee_acct_bank: '收款方开户银行',
      issuer: '开立机构',
      payer_acct_name: '缴纳方账户名',
      payer_acct_no: '缴纳方账号',
      payer_acct_bank: '缴纳方开户银行',
      start_date: '生效日期',
      end_date: '到期日期',
      close_date: '实际终止日期',
      refund_amt: '实际退还金额',
      undo_reason: '撤销原因',
      remarks: '备注',
    },
    enums: {
      type: BOND_TYPE,
      status: BOND_STATUS,
      plan_form: BOND_PLAN_FORM,
      actual_form: BOND_ACTUAL_FORM,
    },
  },
  company: {
    label: '单位管理',
    fields: {
      id: 'ID',
      name: '公司名称',
      credit_code: '统一社会信用代码/证件号',
      legal_person: '法定代表人',
      reg_capital: '注册资金',
      establish_date: '成立时间',
      address: '地址',
      remarks: '备注',
      is_active: '启用',
    },
    enums: { is_active: FLAG_YES_NO },
  },
  org: {
    label: '组织管理',
    fields: {
      id: 'ID',
      code: '组织编码',
      name: '组织全称',
      short_name: '简称',
      credit_code: '统一社会信用代码',
      legal_person: '法定代表人',
      reg_capital: '注册资金',
      establish_date: '成立时间',
      address: '地址',
      is_active: '启用',
      remarks: '备注',
    },
    enums: { is_active: FLAG_YES_NO },
  },
  user: {
    label: '用户管理',
    fields: {
      id: 'ID',
      username: '用户名',
      full_name: '真实姓名',
      role: '角色',
      status: '状态',
      org_id: '所属组织',
      org_name: '所属组织',
      data_scope: '数据范围',
      avatar: '头像',
      last_login_at: '最后登录时间',
      permissions: '模块权限',
      password: '密码',
    },
    enums: {
      role: USER_ROLE,
      status: USER_STATUS,
      data_scope: DATA_SCOPE,
    },
  },
  system: {
    label: '系统管理',
    fields: {
      id: 'ID',
      setting_key: '设置键',
      setting_value: '设置值',
      value_type: '值类型',
      label: '中文名称',
      description: '说明',
      is_public: '登录前可读',
      sort_order: '排序',
    },
    enums: { value_type: SETTING_VALUE_TYPE, is_public: FLAG_YES_NO },
  },
  file: {
    label: '文件管理',
    fields: { ...FILE_FIELDS },
  },
  bank_account: {
    label: '银行账户',
    fields: { ...BANK_ACCOUNT_FIELDS },
    enums: { status: BANK_ACCOUNT_STATUS, is_default: FLAG_YES_NO },
  },
};

export function logModuleLabel(moduleKey: string): string {
  return LOG_FIELDS[moduleKey]?.label ?? moduleKey;
}

export function logFieldLabel(moduleKey: string, field: string): string {
  return LOG_FIELDS[moduleKey]?.fields[field] ?? field;
}

/** 日志字段值展示：枚举翻译 → 对象 JSON → 原样字符串，空值显示 '-' */
export function logFieldValueText(
  moduleKey: string,
  field: string,
  value: unknown,
): string {
  if (value === null || value === undefined || value === '') return '-';
  const dict = LOG_FIELDS[moduleKey]?.enums?.[field];
  if (dict) {
    const key = String(value);
    const label = dict[key]?.label;
    if (label !== undefined) return label;
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** 权限快照展示：{ can_view, can_edit } → 中文权限文本 */
export function formatPermissionText(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '-';
  const row = value as Record<string, unknown>;
  const canView = Boolean(row.can_view ?? row.canView);
  const canEdit = Boolean(row.can_edit ?? row.canEdit);
  if (!canView && !canEdit) return '无权限';
  if (canEdit) return '查看、编辑';
  return '查看';
}
