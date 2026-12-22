import {
  bondSummarySql,
  mainBondsScopeSql,
  mainDocDownstreamSql,
  mainFileCountSql,
  mainInvoicedAmtSql,
  mainOrgLockedSql,
  mainReceivedAmtSql,
  mainStatusSql,
  subDocDownstreamSql,
  subFileCountSql,
  subInvoicedAmtSql,
  subOrgLockedSql,
  subPaidAmtSql,
  subStatusSql,
} from '../utils/contractSql.mjs';
import { createCrudRouter } from '../utils/crud.mjs';
import { validateAccountFields } from '../utils/validation.mjs';

/** 通用外键引用定义 */
const ORG_REF = {
  table: 'orgs',
  valueColumn: 'id',
  labelColumn: 'name',
  activeColumn: 'is_active',
};
const COMPANY_REF = {
  table: 'company',
  valueColumn: 'id',
  labelColumn: 'name',
  activeColumn: 'is_active',
};
const MAIN_REF = {
  table: 'main_contracts',
  valueColumn: 'id',
  labelColumn: 'contract_name',
};
const SUB_REF = {
  table: 'sub_contracts',
  valueColumn: 'id',
  labelColumn: 'contract_name',
};

const CONTRACT_STATUS = ['unsigned', 'in_progress', 'completed', 'finalized'];

/** 总包合同收款 / 销项开票合计（列表进度列与自动状态共用，口径统一定义在 contractSql.mjs） */
const MAIN_RECEIVED_AMT_SQL = mainReceivedAmtSql('t');
const MAIN_INVOICED_AMT_SQL = mainInvoicedAmtSql('t');
/** 总包合同状态自动计算：未签约 → 已完结（收款=发票=结算金额） → 已竣工 → 执行中 */
const MAIN_STATUS_SQL = mainStatusSql('t');

/** 分包合同付款 / 进项开票合计（列表进度列与自动状态共用） */
const SUB_PAID_AMT_SQL = subPaidAmtSql('t');
const SUB_INVOICED_AMT_SQL = subInvoicedAmtSql('t');
/**
 * 分包合同状态自动计算：未签约 → 已完结（付款=发票=结算金额） → 已竣工（以关联总包合同竣工日期为准）
 * → 执行中
 */
const SUB_STATUS_SQL = subStatusSql('t', 'mc');

/** 日期字符串比较：YYYY-MM-DD 定长，字典序即时间序 */
function isDateBefore(value, base) {
  return String(value).slice(0, 10) < String(base).slice(0, 10);
}

/** 字段是否已填写（null / undefined / 空串视为未填） */
function hasValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

/**
 * 收款写入校验（新增与编辑共用）：
 * - 收款金额必须大于 0
 * - 已到账时实际到账日期必填，且不得早于请款日期
 */
function validateReceipt({ values }) {
  if (!(Number(values.rec_amt) > 0)) {
    return { error: '收款金额必须大于 0' };
  }
  if (values.status === 'received') {
    if (!values.rec_date) {
      return { error: '已到账的收款必须填写实际到账日期' };
    }
    if (values.apply_date && isDateBefore(values.rec_date, values.apply_date)) {
      return { error: '实际到账日期不能早于请款日期' };
    }
  }
  return validateAccountFields(values);
}

/**
 * 付款写入校验（新增与编辑共用）：
 * - 付款金额允许负数（对方多付/操作错误退回冲账），但禁止 0 元
 * - 已付款时实际付款日期必填；有申请日期时不得早于申请日期
 */
function validatePayment({ values }) {
  if (Number(values.pay_amt) === 0) {
    return { error: '付款金额不能为 0' };
  }
  if (values.status === 'paid') {
    if (!values.pay_date) {
      return { error: '已付款的记录必须填写实际付款日期' };
    }
    if (values.apply_date && isDateBefore(values.pay_date, values.apply_date)) {
      return { error: '实际付款日期不能早于申请日期' };
    }
  }
  return validateAccountFields(values);
}

/** 金额格式化为千分位 + 两位小数（用于操作日志 record_label） */
function formatMoneyText(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.00';
  const [intPart, decPart] = Math.abs(num).toFixed(2).split('.');
  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${num < 0 ? '-' : ''}${withCommas}.${decPart}`;
}

/** 收款日志记录标识：收款 ¥1,850,000.00（付款方 · 请款日期） */
function receiptLogLabel(row) {
  const payer = String(row.payer_name ?? '').trim();
  const applyDate = String(row.apply_date ?? '').slice(0, 10);
  return `收款 ¥${formatMoneyText(row.rec_amt)}（${payer} · ${applyDate}）`;
}

/** 付款日志记录标识：付款 ¥640,000.00（收款方 · 申请日期，缺省用付款日期兜底） */
function paymentLogLabel(row) {
  // 收款方由分包合同的分包单位派生（vendor_name），无派生列时回退账户户名
  const payee =
    String(row.vendor_name || row.acct_name || '').trim() ||
    String(row.id ?? '');
  const date = String(row.apply_date || row.pay_date || '').slice(0, 10);
  return `付款 ¥${formatMoneyText(row.pay_amt)}（${payee} · ${date}）`;
}

/** 发票写入校验：允许负数（红字发票），但不允许 0 元 */
function validateInvoiceAmount({ values }) {
  if (Number(values.inv_amt) === 0) {
    return { error: '发票金额不能为 0' };
  }
  return null;
}

/**
 * 合同业务校验（总包 / 分包共用，新增与编辑均生效）：
 * - 半结算拦截：结算日期与结算金额（> 0）必须同时为空或同时填写，避免 is_settled 口径与页面展示不一致
 * - 明显倒置日期：竣工不得早于开工、结算日期不得早于开工；总包保修截止不得早于竣工
 * - 允许先开工后补签（不校验 start_date 与 sign_date 先后）
 */
function validateContractCommon(values, { checkWarranty = false } = {}) {
  const settleAmt = Number(values.settle_amt);
  const hasSettleAmt = Number.isFinite(settleAmt) && settleAmt > 0;
  const hasSettleDate = hasValue(values.settle_date);
  if (hasSettleDate && !hasSettleAmt) {
    return { error: '填写结算日期时必须同时填写大于 0 的结算金额' };
  }
  if (hasSettleAmt && !hasSettleDate) {
    return { error: '填写结算金额时必须同时填写结算日期' };
  }
  if (
    hasValue(values.start_date) &&
    hasValue(values.finish_date) &&
    isDateBefore(values.finish_date, values.start_date)
  ) {
    return { error: '竣工日期不能早于开工日期' };
  }
  if (
    hasValue(values.start_date) &&
    hasValue(values.settle_date) &&
    isDateBefore(values.settle_date, values.start_date)
  ) {
    return { error: '结算日期不能早于开工日期' };
  }
  if (
    checkWarranty &&
    hasValue(values.finish_date) &&
    hasValue(values.warranty_date) &&
    isDateBefore(values.warranty_date, values.finish_date)
  ) {
    return { error: '保修截止日期不能早于竣工日期' };
  }
  return null;
}

/** 担保工作流专属字段：仅允许通过登记/退还/续保流程写入，通用 CRUD 不可写 */
const BOND_LOCKED_FIELDS = [
  ['actual_form', '实际缴纳形式'],
  ['actual_amt', '实际缴纳金额'],
  ['issuer', '开立机构'],
  ['bond_no', '保函编号'],
  ['start_date', '生效日期'],
  ['end_date', '到期日期'],
  ['close_date', '实际终止日期'],
  ['refund_amt', '实际退还金额'],
  ['payer_acct_name', '缴纳方账户名'],
  ['payer_acct_no', '缴纳方账号'],
  ['payer_acct_bank', '缴纳方开户银行'],
  ['payee_acct_name', '收款方账户名'],
  ['payee_acct_no', '收款方账号'],
  ['payee_acct_bank', '收款方开户银行'],
  ['renewed_from_id', '续保来源担保'],
];

/** 担保必须且只能归属一个合同，签约主体由所选合同约束 */
async function validateBond({ mode, existing, values, conn }) {
  if (mode === 'create') {
    if (values.status && values.status !== 'pending') {
      return { error: '新建担保仅支持「待登记」状态，请通过登记流程办理' };
    }
    for (const [field, label] of BOND_LOCKED_FIELDS) {
      if (hasValue(values[field])) {
        return { error: `${label}只能通过登记、退还或续保流程填写` };
      }
    }
  }
  if (mode === 'update' && existing) {
    if (String(values.status ?? '') !== String(existing.status ?? '')) {
      return { error: '担保状态只能通过登记、退还或续保流程变更' };
    }
    if (existing.status !== 'pending') {
      for (const [field, label] of [
        ['main_contract_id', '关联总包合同'],
        ['sub_contract_id', '关联分包合同'],
        ['type', '担保类型'],
      ]) {
        if (String(values[field] ?? '') !== String(existing[field] ?? '')) {
          return { error: `非待登记担保不允许修改${label}` };
        }
      }
      if (Number(values.plan_amt ?? 0) !== Number(existing.plan_amt ?? 0)) {
        return { error: '非待登记担保不允许修改合同约定金额' };
      }
      if (
        String(values.plan_form ?? 'any') !==
        String(existing.plan_form ?? 'any')
      ) {
        return { error: '非待登记担保不允许修改合同约定形式' };
      }
    }
  }
  const mainContractId = Number(values.main_contract_id) || null;
  const subContractId = Number(values.sub_contract_id) || null;
  if (Boolean(mainContractId) === Boolean(subContractId)) {
    return { error: '请选择关联总包合同或分包合同（二选一）' };
  }
  const table = mainContractId ? 'main_contracts' : 'sub_contracts';
  const contractId = mainContractId ?? subContractId;
  const [rows] = await conn.query(
    `SELECT org_id FROM \`${table}\` WHERE id = ? LIMIT 1`,
    [contractId],
  );
  if (!rows[0]) {
    return { error: '关联合同不存在' };
  }
  if (Number(values.org_id) !== Number(rows[0].org_id)) {
    return { error: '签约主体必须与所选合同一致' };
  }
  if (
    values.start_date &&
    values.end_date &&
    isDateBefore(values.end_date, values.start_date)
  ) {
    return { error: '到期日期不能早于生效日期' };
  }
  const accountError =
    validateAccountFields(values, {
      prefix: 'payee_acct_',
      party: '收款方',
      accountLabel: '收款方账户名',
    }) ??
    validateAccountFields(values, {
      prefix: 'payer_acct_',
      party: '缴纳方',
      accountLabel: '缴纳方账户名',
    });
  if (accountError) return accountError;
  if (values.status === 'refunded' && !hasValue(values.close_date)) {
    return { error: '已退还的担保必须填写实际终止日期' };
  }
  if (
    hasValue(values.refund_amt) &&
    hasValue(values.actual_amt) &&
    Number(values.refund_amt) > Number(values.actual_amt)
  ) {
    return { error: '实际退还金额不能超过实际缴纳金额' };
  }
  return null;
}

/** 担保删除保护：仅待登记且无后续续保记录的担保允许删除 */
async function validateBondDelete({ existing, conn }) {
  const [rows] = await conn.query(
    'SELECT id FROM bonds WHERE renewed_from_id = ? LIMIT 1',
    [existing.id],
  );
  if (rows.length > 0) {
    return { error: '该担保已有后续续保记录，不允许删除' };
  }
  if (existing.status !== 'pending') {
    return {
      error: '仅待登记的担保可以删除，已登记、已退还或已续保的担保不允许删除',
    };
  }
  return null;
}

/** 总包合同编辑校验：我方主体变更需满足零下游引用 */
async function validateMainContract({ mode, existing, values, conn }) {
  const commonError = validateContractCommon(values, { checkWarranty: true });
  if (commonError) return commonError;
  if (mode !== 'update' || !existing) return null;
  if (String(values.org_id ?? '') === String(existing.org_id ?? '')) {
    return null;
  }
  const [rows] = await conn.query(
    `SELECT ${mainOrgLockedSql('mc')} AS locked FROM main_contracts mc WHERE mc.id = ? LIMIT 1`,
    [existing.id],
  );
  if (Number(rows[0]?.locked) === 1) {
    return {
      error:
        '该合同已有下游业务记录或附件，不允许直接变更我方主体；如确系录错，请先移除关联记录或作废后重建',
      errorCode: 'ORG_LOCKED',
    };
  }
  return null;
}

/** 分包合同编辑校验：主体验证跟随总包；更换所属总包需零下游并校验新总包主体启用 */
async function validateSubContract({ mode, existing, values, conn }) {
  const commonError = validateContractCommon(values);
  if (commonError) return commonError;
  if (mode !== 'update' || !existing) return null;
  const mainChanged =
    String(values.main_contract_id ?? '') !==
    String(existing.main_contract_id ?? '');
  const orgChanged =
    String(values.org_id ?? '') !== String(existing.org_id ?? '');
  if (!mainChanged) {
    if (orgChanged) {
      return {
        error: '分包合同的签约主体跟随所属总包合同，不允许单独修改',
        errorCode: 'ORG_LOCKED',
      };
    }
    return null;
  }
  const [rows] = await conn.query(
    `SELECT ${subOrgLockedSql('sc')} AS locked FROM sub_contracts sc WHERE sc.id = ? LIMIT 1`,
    [existing.id],
  );
  if (Number(rows[0]?.locked) === 1) {
    return {
      error:
        '该分包合同已有付款、进项票、担保或附件记录，不允许变更所属总包合同',
      errorCode: 'MAIN_CONTRACT_LOCKED',
    };
  }
  const [orgRows] = await conn.query(
    `SELECT o.is_active AS is_active
     FROM main_contracts mc
     LEFT JOIN orgs o ON o.id = mc.org_id
     WHERE mc.id = ? LIMIT 1`,
    [values.main_contract_id],
  );
  if (!orgRows.length || Number(orgRows[0].is_active) !== 1) {
    return { error: '所选总包合同的签约主体不存在或已停用' };
  }
  return null;
}

/** 各业务模块 CRUD 配置（moduleKey 与侧边导航、op_logs.module 一致） */
const CONFIGS = [
  /* 1. 总包合同 main → main_contracts */
  {
    moduleKey: 'main',
    title: '总包合同',
    table: 'main_contracts',
    labelField: 'contract_name',
    orgField: 'org_id',
    keywordColumns: ['t.contract_name', 't.client_name'],
    orderBy: 't.id DESC',
    joins: [
      {
        sql: 'LEFT JOIN orgs o ON o.id = t.org_id',
        columns: { org_short_name: 'o.short_name' },
      },
    ],
    // 合同维度的收款合计与销项开票合计（用于列表「收款」「开票」进度）
    extraColumns: [
      { alias: 'received_amt', expr: MAIN_RECEIVED_AMT_SQL },
      { alias: 'invoiced_amt', expr: MAIN_INVOICED_AMT_SQL },
      { alias: 'org_locked', expr: mainOrgLockedSql('t') },
      { alias: 'has_doc_downstream', expr: mainDocDownstreamSql('t') },
      { alias: 'file_count', expr: mainFileCountSql('t') },
    ],
    computedFields: [{ name: 'status', expr: MAIN_STATUS_SQL }],
    // 我方主体变更校验：存在下游引用时拒绝（ORG_LOCKED）
    beforeWrite: validateMainContract,
    fields: [
      {
        name: 'org_id',
        label: '签约主体',
        type: 'ref',
        required: true,
        ref: ORG_REF,
      },
      {
        name: 'client_id',
        label: '发包单位',
        type: 'ref',
        required: true,
        ref: COMPANY_REF,
      },
      {
        name: 'contract_name',
        label: '合同名称',
        type: 'string',
        required: true,
        maxLength: 500,
      },
      {
        name: 'status',
        label: '合同状态',
        type: 'enum',
        computed: true,
        enumValues: CONTRACT_STATUS,
      },
      {
        name: 'contract_amt',
        label: '合同金额',
        type: 'decimal',
        required: true,
        min: 0,
      },
      { name: 'settle_amt', label: '结算金额', type: 'decimal', min: 0 },
      { name: 'sign_date', label: '签约日期', type: 'date' },
      { name: 'start_date', label: '开工日期', type: 'date' },
      { name: 'finish_date', label: '竣工日期', type: 'date' },
      { name: 'settle_date', label: '结算日期', type: 'date' },
      {
        name: 'warranty_years',
        label: '保修年限（年）',
        type: 'decimal',
        min: 0,
        max: 99.9,
      },
      { name: 'warranty_date', label: '保修截止日期', type: 'date' },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
    autoFill: [
      { target: 'org_name', source: 'org_id', ref: ORG_REF },
      { target: 'client_name', source: 'client_id', ref: COMPANY_REF },
    ],
  },

  /* 2. 分包合同 sub → sub_contracts */
  {
    moduleKey: 'sub',
    title: '分包合同',
    table: 'sub_contracts',
    labelField: 'contract_name',
    orgField: 'org_id',
    keywordColumns: ['t.contract_name', 't.vendor_name'],
    orderBy: 't.id DESC',
    joins: [
      {
        sql: 'LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id',
        columns: { main_contract_name: 'mc.contract_name' },
      },
      {
        sql: 'LEFT JOIN orgs o ON o.id = t.org_id',
        columns: { org_short_name: 'o.short_name' },
      },
    ],
    // 合同维度的付款合计、进项开票合计与担保摘要（用于列表「付款」「开票」「担保」列）
    extraColumns: [
      { alias: 'paid_amt', expr: SUB_PAID_AMT_SQL },
      { alias: 'invoiced_amt', expr: SUB_INVOICED_AMT_SQL },
      {
        alias: 'bond_summary',
        expr: bondSummarySql('t'),
      },
      { alias: 'org_locked', expr: subOrgLockedSql('t') },
      { alias: 'has_doc_downstream', expr: subDocDownstreamSql('t') },
      { alias: 'file_count', expr: subFileCountSql('t') },
    ],
    computedFields: [{ name: 'status', expr: SUB_STATUS_SQL }],
    // 分包签约主体跟随总包；更换所属总包校验零下游（MAIN_CONTRACT_LOCKED）
    beforeWrite: validateSubContract,
    fields: [
      {
        name: 'org_id',
        label: '签约主体',
        type: 'ref',
        required: true,
        ref: ORG_REF,
      },
      {
        name: 'vendor_id',
        label: '分包单位',
        type: 'ref',
        required: true,
        ref: COMPANY_REF,
      },
      {
        name: 'main_contract_id',
        label: '关联总包合同',
        type: 'ref',
        required: true,
        ref: MAIN_REF,
      },
      {
        name: 'contract_name',
        label: '分包合同名称',
        type: 'string',
        required: true,
        maxLength: 500,
      },
      {
        name: 'type',
        label: '分包类型',
        type: 'enum',
        required: true,
        enumValues: ['specialty', 'labor', 'service', 'material'],
      },
      {
        name: 'status',
        label: '合同状态',
        type: 'enum',
        computed: true,
        enumValues: CONTRACT_STATUS,
      },
      {
        name: 'contract_amt',
        label: '合同金额',
        type: 'decimal',
        required: true,
        min: 0,
      },
      { name: 'settle_amt', label: '结算金额', type: 'decimal', min: 0 },
      { name: 'sign_date', label: '签约日期', type: 'date' },
      { name: 'start_date', label: '开工日期', type: 'date' },
      { name: 'finish_date', label: '竣工日期', type: 'date' },
      { name: 'settle_date', label: '结算日期', type: 'date' },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
    autoFill: [
      // 分包签约主体始终跟随所属总包：总包变更时同步其 org_id 与 org_name 快照
      {
        target: 'org_id',
        source: 'main_contract_id',
        ref: {
          table: 'main_contracts',
          valueColumn: 'id',
          labelColumn: 'org_id',
        },
      },
      {
        target: 'org_name',
        source: 'main_contract_id',
        ref: {
          table: 'main_contracts',
          valueColumn: 'id',
          labelColumn: 'org_name',
        },
      },
      { target: 'vendor_name', source: 'vendor_id', ref: COMPANY_REF },
    ],
  },

  /* 3. 收款管理 receive → receipts */
  {
    moduleKey: 'receive',
    title: '收款',
    table: 'receipts',
    labelField: 'payer_name',
    labelFn: receiptLogLabel,
    orgField: 'org_id',
    keywordColumns: [
      't.payer_name',
      'o.name',
      't.acct_name',
      'mc.contract_name',
    ],
    orderBy: 't.id DESC',
    joins: [
      {
        sql: 'LEFT JOIN orgs o ON o.id = t.org_id',
        columns: { org_name: 'o.name' },
      },
      {
        sql: 'LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id',
        columns: { main_contract_name: 'mc.contract_name' },
      },
    ],
    // 收款状态自动判定：有实际到账日期 → 已到账，否则已申请
    computedFields: [
      {
        name: 'status',
        expr: "CASE WHEN t.rec_date IS NOT NULL THEN 'received' ELSE 'applied' END",
        derive: (values) => (values.rec_date ? 'received' : 'applied'),
      },
    ],
    // 金额与日期一致性校验（新增/编辑共用）
    beforeWrite: validateReceipt,
    fields: [
      {
        name: 'org_id',
        label: '签约主体',
        type: 'ref',
        required: true,
        ref: ORG_REF,
        // 不接收客户端提交，由所选总包合同自动带出
        derived: {
          source: 'main_contract_id',
          table: 'main_contracts',
          resultColumn: 'org_id',
        },
      },
      {
        name: 'main_contract_id',
        label: '关联总包合同',
        type: 'ref',
        required: true,
        ref: MAIN_REF,
      },
      { name: 'apply_date', label: '请款日期', type: 'date', required: true },
      { name: 'rec_date', label: '实际到账日期', type: 'date' },
      {
        name: 'rec_amt',
        label: '收款金额',
        type: 'decimal',
        required: true,
        min: 0,
      },
      {
        name: 'payer_name',
        label: '付款方名称',
        type: 'string',
        required: true,
        maxLength: 200,
        // 缺省取所选总包合同的发包单位；允许客户端提交实际付款方（如银行代付）
        derived: {
          source: 'main_contract_id',
          table: 'main_contracts',
          resultColumn: 'client_name',
          overridable: true,
        },
      },
      {
        name: 'status',
        label: '收款状态',
        type: 'enum',
        computed: true,
        enumValues: ['applied', 'received'],
      },
      {
        name: 'acct_name',
        label: '收款账户名',
        type: 'string',
        maxLength: 200,
      },
      { name: 'acct_no', label: '收款账号', type: 'string', maxLength: 30 },
      { name: 'acct_bank', label: '开户银行', type: 'string', maxLength: 200 },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
  },

  /* 4. 付款管理 pay → payments */
  {
    moduleKey: 'pay',
    title: '付款',
    table: 'payments',
    labelFn: paymentLogLabel,
    orgField: 'org_id',
    keywordColumns: [
      't.payer_name',
      // 合同快照名与单位当前名都可搜到，避免改名后按新名或旧名搜不到
      'sc.vendor_name',
      'c.name',
      't.acct_name',
      'sc.contract_name',
    ],
    orderBy: 't.id DESC',
    joins: [
      {
        sql: 'LEFT JOIN orgs o ON o.id = t.org_id',
        columns: { org_name: 'o.name' },
      },
      {
        sql: 'LEFT JOIN sub_contracts sc ON sc.id = t.sub_contract_id',
        columns: { sub_contract_name: 'sc.contract_name' },
      },
      {
        sql: 'LEFT JOIN company c ON c.id = sc.vendor_id',
        columns: { vendor_name: 'COALESCE(sc.vendor_name, c.name)' },
      },
    ],
    // 付款状态自动判定：有实际付款日期 → 已付款，否则已申请
    computedFields: [
      {
        name: 'status',
        expr: "CASE WHEN t.pay_date IS NOT NULL THEN 'paid' ELSE 'applied' END",
        derive: (values) => (values.pay_date ? 'paid' : 'applied'),
      },
    ],
    // 金额与日期一致性校验（新增/编辑共用）
    beforeWrite: validatePayment,
    fields: [
      {
        name: 'org_id',
        label: '签约主体',
        type: 'ref',
        required: true,
        ref: ORG_REF,
        // 不接收客户端提交，由所选分包合同自动带出
        derived: {
          source: 'sub_contract_id',
          table: 'sub_contracts',
          resultColumn: 'org_id',
        },
      },
      {
        name: 'sub_contract_id',
        label: '关联分包合同',
        type: 'ref',
        required: true,
        ref: SUB_REF,
      },
      { name: 'apply_date', label: '申请日期', type: 'date' },
      { name: 'pay_date', label: '付款日期', type: 'date' },
      {
        name: 'pay_amt',
        label: '付款金额',
        type: 'decimal',
        required: true,
        // 允许负数（对方多付/操作错误退回冲账），0 元由 beforeWrite 拦截
      },
      {
        name: 'status',
        label: '付款状态',
        type: 'enum',
        computed: true,
        enumValues: ['applied', 'paid'],
      },
      {
        name: 'payer_name',
        label: '付款方名称',
        type: 'string',
        required: true,
        maxLength: 200,
        // 缺省取所选分包合同的签约主体；允许客户端提交实际出款方（如银行代付）
        derived: {
          source: 'sub_contract_id',
          table: 'sub_contracts',
          resultColumn: 'org_name',
          overridable: true,
        },
      },
      {
        name: 'acct_name',
        label: '收款账户名',
        type: 'string',
        maxLength: 200,
      },
      { name: 'acct_no', label: '收款账号', type: 'string', maxLength: 30 },
      { name: 'acct_bank', label: '开户银行', type: 'string', maxLength: 200 },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
  },

  /* 5. 进项发票 in → invoice_in */
  {
    moduleKey: 'in',
    title: '进项发票',
    table: 'invoice_in',
    labelField: 'inv_no',
    orgField: 'org_id',
    keywordColumns: ['t.inv_no', 't.seller_name', 't.buyer_name'],
    orderBy: 't.inv_date DESC, t.id DESC',
    uniqueRules: [{ key: 'uk_inv_in_no', message: '发票号码+发票代码已存在' }],
    // 允许红冲负数，禁止 0 元发票
    beforeWrite: validateInvoiceAmount,
    joins: [
      {
        sql: 'LEFT JOIN orgs o ON o.id = t.org_id',
        columns: { org_name: 'o.name' },
      },
      {
        sql: 'LEFT JOIN sub_contracts sc ON sc.id = t.sub_contract_id',
        columns: { sub_contract_name: 'sc.contract_name' },
      },
    ],
    fields: [
      {
        name: 'org_id',
        label: '签约主体',
        type: 'ref',
        required: true,
        ref: ORG_REF,
        // 不接收客户端提交，由所选分包合同自动带出
        derived: {
          source: 'sub_contract_id',
          table: 'sub_contracts',
          resultColumn: 'org_id',
        },
      },
      {
        name: 'sub_contract_id',
        label: '关联分包合同',
        type: 'ref',
        required: true,
        ref: SUB_REF,
      },
      {
        name: 'inv_no',
        label: '发票号码',
        type: 'string',
        required: true,
        maxLength: 50,
      },
      {
        name: 'inv_code',
        label: '发票代码',
        type: 'string',
        default: '',
        maxLength: 20,
      },
      {
        name: 'inv_amt',
        label: '发票金额',
        type: 'decimal',
        required: true,
        // 允许负数（红字发票）；0 元由 beforeWrite 拦截
      },
      {
        name: 'buyer_name',
        label: '购买方名称',
        type: 'string',
        required: true,
        maxLength: 200,
      },
      {
        name: 'seller_name',
        label: '销售方名称',
        type: 'string',
        required: true,
        maxLength: 200,
      },
      { name: 'inv_date', label: '开票日期', type: 'date', required: true },
      { name: 'tax_rate', label: '税率(%)', type: 'decimal', min: 0, max: 100 },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
  },

  /* 6. 销项发票 out → invoice_out */
  {
    moduleKey: 'out',
    title: '销项发票',
    table: 'invoice_out',
    labelField: 'inv_no',
    orgField: 'org_id',
    keywordColumns: ['t.inv_no', 't.seller_name', 't.buyer_name'],
    orderBy: 't.inv_date DESC, t.id DESC',
    uniqueRules: [{ key: 'uk_inv_out_no', message: '发票号码+发票代码已存在' }],
    // 允许红冲负数，禁止 0 元发票
    beforeWrite: validateInvoiceAmount,
    joins: [
      {
        sql: 'LEFT JOIN orgs o ON o.id = t.org_id',
        columns: { org_name: 'o.name' },
      },
      {
        sql: 'LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id',
        columns: { main_contract_name: 'mc.contract_name' },
      },
    ],
    fields: [
      {
        name: 'org_id',
        label: '签约主体',
        type: 'ref',
        required: true,
        ref: ORG_REF,
        // 不接收客户端提交，由所选总包合同自动带出
        derived: {
          source: 'main_contract_id',
          table: 'main_contracts',
          resultColumn: 'org_id',
        },
      },
      {
        name: 'main_contract_id',
        label: '关联总包合同',
        type: 'ref',
        required: true,
        ref: MAIN_REF,
      },
      { name: 'inv_date', label: '开票日期', type: 'date', required: true },
      {
        name: 'inv_no',
        label: '发票号码',
        type: 'string',
        required: true,
        maxLength: 50,
      },
      {
        name: 'inv_code',
        label: '发票代码',
        type: 'string',
        default: '',
        maxLength: 20,
      },
      {
        name: 'inv_amt',
        label: '发票金额',
        type: 'decimal',
        required: true,
        // 允许负数（红字发票）；0 元由 beforeWrite 拦截
      },
      {
        name: 'buyer_name',
        label: '购买方名称',
        type: 'string',
        required: true,
        maxLength: 200,
      },
      {
        name: 'seller_name',
        label: '销售方名称',
        type: 'string',
        required: true,
        maxLength: 200,
      },
      { name: 'tax_rate', label: '税率(%)', type: 'decimal', min: 0, max: 100 },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
  },

  /* 7. 担保管理 bond → bonds */
  {
    moduleKey: 'bond',
    title: '担保',
    table: 'bonds',
    labelField: 'type',
    orgField: 'org_id',
    keywordColumns: [
      't.issuer',
      't.payee_acct_name',
      't.payer_acct_name',
      'mc.contract_name',
      'sc.contract_name',
    ],
    orderBy: 't.id DESC',
    beforeWrite: validateBond,
    beforeDelete: validateBondDelete,
    // 关联合同竣工日期：用于判断保函到期是否仍属已逾期（项目竣工后不再标逾期）
    extraColumns: [
      {
        alias: 'contract_finish_date',
        expr: 'COALESCE(mc.finish_date, smc.finish_date)',
      },
    ],
    // 方向筛选：上游=挂总包合同，下游=挂分包合同
    // main_contract_tree_id 优先：含总包直接担保 + 名下分包担保（调用方不要同时传 main_contract_id）
    extraWhere: (req) => {
      const treeId = Number(req.query.main_contract_tree_id);
      if (Number.isInteger(treeId) && treeId > 0) {
        return {
          clauses: [mainBondsScopeSql('t', '?')],
          params: [treeId, treeId],
        };
      }
      const direction = req.query.direction;
      if (direction === 'upstream') {
        return { clauses: ['t.main_contract_id IS NOT NULL'] };
      }
      if (direction === 'downstream') {
        return {
          clauses: [
            't.main_contract_id IS NULL',
            't.sub_contract_id IS NOT NULL',
          ],
        };
      }
      return null;
    },
    joins: [
      {
        sql: 'LEFT JOIN orgs o ON o.id = t.org_id',
        columns: { org_name: 'o.name' },
      },
      {
        sql: 'LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id',
        columns: {
          main_contract_name: 'mc.contract_name',
          main_client_name: 'mc.client_name',
        },
      },
      {
        sql: 'LEFT JOIN company mcc ON mcc.id = mc.client_id',
        columns: { main_company_name: 'mcc.name' },
      },
      {
        sql: 'LEFT JOIN sub_contracts sc ON sc.id = t.sub_contract_id',
        columns: {
          sub_contract_name: 'sc.contract_name',
          sub_vendor_name: 'sc.vendor_name',
        },
      },
      {
        sql: 'LEFT JOIN main_contracts smc ON smc.id = sc.main_contract_id',
      },
      {
        sql: 'LEFT JOIN company scc ON scc.id = sc.vendor_id',
        columns: { sub_company_name: 'scc.name' },
      },
    ],
    fields: [
      {
        name: 'org_id',
        label: '签约主体',
        type: 'ref',
        required: true,
        ref: ORG_REF,
      },
      {
        name: 'main_contract_id',
        label: '关联总包合同',
        type: 'ref',
        ref: MAIN_REF,
      },
      {
        name: 'sub_contract_id',
        label: '关联分包合同',
        type: 'ref',
        ref: SUB_REF,
      },
      {
        name: 'type',
        label: '担保类型',
        type: 'enum',
        required: true,
        enumValues: ['performance', 'migrant_worker', 'other'],
      },
      {
        name: 'plan_amt',
        label: '合同约定金额',
        type: 'decimal',
        required: true,
        min: 0,
      },
      {
        name: 'plan_form',
        label: '合同约定形式',
        type: 'enum',
        default: 'any',
        enumValues: ['cash', 'letter', 'any'],
      },
      {
        name: 'actual_form',
        label: '实际缴纳形式',
        type: 'enum',
        enumValues: ['cash', 'letter'],
        immutable: true,
      },
      {
        name: 'actual_amt',
        label: '实际缴纳金额',
        type: 'decimal',
        min: 0,
        immutable: true,
      },
      {
        name: 'status',
        label: '状态',
        type: 'enum',
        default: 'pending',
        enumValues: ['pending', 'in_force', 'refunded', 'expired', 'replaced'],
        immutable: true,
      },
      {
        name: 'renewed_from_id',
        label: '续保来源担保',
        type: 'int',
        immutable: true,
      },
      {
        name: 'payee_acct_name',
        label: '收款方账户名',
        type: 'string',
        maxLength: 200,
        immutable: true,
      },
      {
        name: 'payee_acct_no',
        label: '收款方账号',
        type: 'string',
        maxLength: 30,
        immutable: true,
      },
      {
        name: 'payee_acct_bank',
        label: '收款方开户银行',
        type: 'string',
        maxLength: 200,
        immutable: true,
      },
      {
        name: 'issuer',
        label: '开立机构',
        type: 'string',
        maxLength: 100,
        immutable: true,
      },
      {
        name: 'bond_no',
        label: '保函编号',
        type: 'string',
        maxLength: 64,
        immutable: true,
      },
      {
        name: 'payer_acct_name',
        label: '缴纳方账户名',
        type: 'string',
        maxLength: 200,
        immutable: true,
      },
      {
        name: 'payer_acct_no',
        label: '缴纳方账号',
        type: 'string',
        maxLength: 30,
        immutable: true,
      },
      {
        name: 'payer_acct_bank',
        label: '缴纳方开户银行',
        type: 'string',
        maxLength: 200,
        immutable: true,
      },
      {
        name: 'start_date',
        label: '生效日期',
        type: 'date',
        immutable: true,
      },
      {
        name: 'end_date',
        label: '到期日期',
        type: 'date',
        immutable: true,
      },
      {
        name: 'close_date',
        label: '实际终止日期',
        type: 'date',
        immutable: true,
      },
      {
        name: 'refund_amt',
        label: '实际退还金额',
        type: 'decimal',
        min: 0,
        immutable: true,
      },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
  },

  /* 8. 单位管理 company → company */
  {
    moduleKey: 'company',
    title: '单位',
    table: 'company',
    labelField: 'name',
    keywordColumns: ['t.name', 't.credit_code'],
    orderBy: 't.id DESC',
    // 单位关联合同数量：作为发包单位挂总包合同、作为分包单位挂分包合同的条数
    extraColumns: [
      {
        alias: 'main_contract_count',
        expr: '(SELECT COUNT(*) FROM main_contracts mc WHERE mc.client_id = t.id)',
      },
      {
        alias: 'sub_contract_count',
        expr: '(SELECT COUNT(*) FROM sub_contracts sc WHERE sc.vendor_id = t.id)',
      },
    ],
    uniqueRules: [
      { key: 'uk_company_credit', message: '统一社会信用代码已存在' },
    ],
    fields: [
      {
        name: 'name',
        label: '公司名称',
        type: 'string',
        required: true,
        maxLength: 200,
      },
      {
        name: 'credit_code',
        label: '统一社会信用代码/证件号',
        type: 'string',
        required: true,
        maxLength: 30,
      },
      {
        name: 'legal_person',
        label: '法定代表人',
        type: 'string',
        maxLength: 50,
      },
      { name: 'reg_capital', label: '注册资金', type: 'decimal', min: 0 },
      { name: 'establish_date', label: '成立时间', type: 'date' },
      { name: 'address', label: '地址', type: 'string', maxLength: 500 },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
      { name: 'is_active', label: '启用', type: 'boolean', default: 1 },
    ],
  },

  /* 9. 组织管理 org → orgs */
  {
    moduleKey: 'org',
    title: '组织',
    table: 'orgs',
    labelField: 'name',
    keywordColumns: ['t.name', 't.code', 't.short_name'],
    orderBy: 't.id ASC',
    uniqueRules: [
      { key: 'uk_orgs_code', message: '组织编码已存在' },
      { key: 'uk_orgs_name', message: '组织名称已存在' },
      { key: 'uk_orgs_credit', message: '统一社会信用代码已存在' },
    ],
    fields: [
      {
        name: 'code',
        label: '组织编码',
        type: 'string',
        required: true,
        maxLength: 50,
      },
      {
        name: 'name',
        label: '组织全称',
        type: 'string',
        required: true,
        maxLength: 200,
      },
      { name: 'short_name', label: '简称', type: 'string', maxLength: 50 },
      {
        name: 'credit_code',
        label: '统一社会信用代码',
        type: 'string',
        required: true,
        maxLength: 30,
      },
      {
        name: 'legal_person',
        label: '法定代表人',
        type: 'string',
        maxLength: 50,
      },
      { name: 'reg_capital', label: '注册资金', type: 'decimal', min: 0 },
      { name: 'establish_date', label: '成立时间', type: 'date' },
      { name: 'address', label: '地址', type: 'string', maxLength: 500 },
      { name: 'is_active', label: '启用', type: 'boolean', default: 1 },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
  },

  /* 10. 系统管理 system → sys_settings */
  {
    moduleKey: 'system',
    title: '系统设置',
    adminOnly: true,
    table: 'sys_settings',
    labelField: 'setting_key',
    keywordColumns: ['t.setting_key', 't.label'],
    orderBy: 't.sort_order ASC, t.id ASC',
    uniqueRules: [{ key: 'uk_sys_settings_key', message: '设置键已存在' }],
    fields: [
      {
        name: 'setting_key',
        label: '设置键',
        type: 'string',
        required: true,
        maxLength: 64,
        immutable: true,
      },
      {
        name: 'setting_value',
        label: '设置值',
        type: 'textarea',
        maxLength: 1000,
      },
      {
        name: 'value_type',
        label: '值类型',
        type: 'enum',
        default: 'string',
        enumValues: ['string', 'boolean', 'number', 'json'],
      },
      { name: 'label', label: '中文名称', type: 'string', maxLength: 100 },
      { name: 'description', label: '说明', type: 'string', maxLength: 200 },
      { name: 'is_public', label: '登录前可读', type: 'boolean', default: 0 },
      { name: 'sort_order', label: '排序', type: 'int', default: 0 },
    ],
  },
];

/** 挂载全部业务模块路由（文件管理由专用 /api/files 路由实现，不在此列） */
export function registerBusinessRoutes(app) {
  for (const config of CONFIGS) {
    app.use(`/api/${config.moduleKey}`, createCrudRouter(config));
  }
}
