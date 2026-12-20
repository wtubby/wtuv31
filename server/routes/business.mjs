import {
  bondSummarySql,
  mainBondsScopeSql,
  mainDocDownstreamSql,
  mainInvoicedAmtSql,
  mainOrgLockedSql,
  mainReceivedAmtSql,
  mainStatusSql,
  subDocDownstreamSql,
  subInvoicedAmtSql,
  subOrgLockedSql,
  subPaidAmtSql,
  subStatusSql,
} from '../utils/contractSql.mjs';
import { createCrudRouter } from '../utils/crud.mjs';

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
const FILE_MODULE_REF = {
  table: 'file_modules',
  valueColumn: 'file_module',
  labelColumn: 'description',
};
const FILE_TAG_REF = {
  table: 'file_tags',
  valueColumn: 'tag_key',
  labelColumn: 'tag_name',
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

/**
 * 收付款账户三要素校验（收款与付款共用）：
 * acct_* 三列记录的都是「收款方账户」，付款场景即对方收款账户，故文案统一称收款账号。
 * - 填写收款账号或开户银行时，账户名称必填；三者全空允许（现金、批量代付班组等无单一账户场景）
 * - 收款账号 / 开户银行疑似填反校验：
 *   开户银行是长数字串而账号不是纯数字时拦截（历史上曾出现两列录反的错位数据）。
 * 文案与 frontend/src/utils/account.ts 的默认标签保持一致。
 */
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
 * - 付款金额必须大于 0
 * - 已付款时实际付款日期必填；有申请日期时不得早于申请日期
 */
function validatePayment({ values }) {
  if (!(Number(values.pay_amt) > 0)) {
    return { error: '付款金额必须大于 0' };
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

/** 担保必须且只能归属一个合同，签约主体由所选合同约束 */
async function validateBond({ values, conn }) {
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
  return null;
}

/** 总包合同编辑校验：我方主体变更需满足零下游引用 */
async function validateMainContract({ mode, existing, values, conn }) {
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
      'COALESCE(c.name, sc.vendor_name)',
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
        columns: { vendor_name: 'COALESCE(c.name, sc.vendor_name)' },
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
        min: 0,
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
      },
      { name: 'actual_amt', label: '实际缴纳金额', type: 'decimal', min: 0 },
      {
        name: 'status',
        label: '状态',
        type: 'enum',
        default: 'pending',
        enumValues: ['pending', 'in_force', 'refunded', 'expired', 'replaced'],
      },
      {
        name: 'payee_acct_name',
        label: '收款方账户名',
        type: 'string',
        maxLength: 200,
      },
      {
        name: 'payee_acct_no',
        label: '收款方账号',
        type: 'string',
        maxLength: 30,
      },
      {
        name: 'payee_acct_bank',
        label: '收款方开户银行',
        type: 'string',
        maxLength: 200,
      },
      { name: 'issuer', label: '开立机构', type: 'string', maxLength: 100 },
      {
        name: 'payer_acct_name',
        label: '缴纳方账户名',
        type: 'string',
        maxLength: 200,
      },
      {
        name: 'payer_acct_no',
        label: '缴纳方账号',
        type: 'string',
        maxLength: 30,
      },
      {
        name: 'payer_acct_bank',
        label: '缴纳方开户银行',
        type: 'string',
        maxLength: 200,
      },
      { name: 'start_date', label: '生效日期', type: 'date' },
      { name: 'end_date', label: '到期日期', type: 'date' },
      { name: 'close_date', label: '实际终止日期', type: 'date' },
      { name: 'refund_amt', label: '实际退还金额', type: 'decimal', min: 0 },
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

  /* 11. 文件管理 file → files */
  {
    moduleKey: 'file',
    title: '文件',
    table: 'files',
    labelField: 'orig_filename',
    orgField: 'org_id',
    keywordColumns: ['t.orig_filename', 't.file_path'],
    orderBy: 't.id DESC',
    uniqueRules: [{ key: 'uk_file_path', message: '文件存储路径已存在' }],
    joins: [
      {
        sql: 'LEFT JOIN orgs o ON o.id = t.org_id',
        columns: { org_name: 'o.name' },
      },
      {
        sql: 'LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id',
        columns: { main_contract_name: 'mc.contract_name' },
      },
      {
        sql: 'LEFT JOIN sub_contracts sc ON sc.id = t.sub_contract_id',
        columns: { sub_contract_name: 'sc.contract_name' },
      },
      {
        sql: 'LEFT JOIN file_modules fm ON fm.file_module = t.file_module',
        columns: { file_module_label: 'fm.description' },
      },
      {
        sql: 'LEFT JOIN file_tags ft ON ft.tag_key = t.file_tag',
        columns: { file_tag_label: 'ft.tag_name' },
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
        label: '归属总包合同',
        type: 'ref',
        required: true,
        ref: MAIN_REF,
      },
      {
        name: 'sub_contract_id',
        label: '归属分包合同',
        type: 'ref',
        ref: SUB_REF,
      },
      {
        name: 'file_module',
        label: '文件模块',
        type: 'ref',
        required: true,
        ref: FILE_MODULE_REF,
      },
      {
        name: 'file_tag',
        label: '资料类型',
        type: 'ref',
        ref: FILE_TAG_REF,
      },
      { name: 'record_id', label: '关联业务记录ID', type: 'int', min: 0 },
      {
        name: 'orig_filename',
        label: '原始文件名',
        type: 'string',
        required: true,
        maxLength: 255,
      },
      {
        name: 'size',
        label: '文件大小(字节)',
        type: 'int',
        default: 0,
        min: 0,
      },
      {
        name: 'file_type',
        label: '文件类型',
        type: 'string',
        default: '',
        maxLength: 50,
      },
      {
        name: 'file_path',
        label: '文件存储路径',
        type: 'string',
        required: true,
        maxLength: 500,
      },
      { name: 'remarks', label: '备注', type: 'string', maxLength: 500 },
    ],
  },
];

/** 挂载全部业务模块路由 */
export function registerBusinessRoutes(app) {
  for (const config of CONFIGS) {
    // 文件管理已由专用 /api/files 路由实现（含权限、data_scope、乐观锁与物理文件管理），不再挂载通用 CRUD
    if (config.moduleKey === 'file') continue;
    app.use(`/api/${config.moduleKey}`, createCrudRouter(config));
  }
}
