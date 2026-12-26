/**
 * 合同口径共享 SQL 常量（列表、收款/付款详情、合同 summary 的唯一来源）。
 * 修改任一合计口径只需改本文件，避免多处拷贝造成数字分叉。
 */

/** 生成 IN 占位符：sqlIn(['a', 'b']) → '?, ?' */
export function sqlIn(list) {
  return list.map(() => '?').join(', ');
}

/** 生成 IN 字面量：仅用于代码内常量，不接收用户输入 */
function sqlLiteralIn(list) {
  return list.map((item) => `'${String(item).replace(/'/g, "''")}'`).join(', ');
}

/** 总包收款实际到账合计（仅 status = 'received'） */
export function mainReceivedAmtSql(alias = 't') {
  return `(SELECT COALESCE(SUM(r.rec_amt), 0) FROM receipts r WHERE r.main_contract_id = ${alias}.id AND r.status = 'received')`;
}

/** 总包销项开票净额合计（含红字负数） */
export function mainInvoicedAmtSql(alias = 't') {
  return `(SELECT COALESCE(SUM(io.inv_amt), 0) FROM invoice_out io WHERE io.main_contract_id = ${alias}.id)`;
}

/** 分包实际付款合计（仅 status = 'paid'） */
export function subPaidAmtSql(alias = 't') {
  return `(SELECT COALESCE(SUM(p.pay_amt), 0) FROM payments p WHERE p.sub_contract_id = ${alias}.id AND p.status = 'paid')`;
}

/** 分包进项开票净额合计（含红字负数） */
export function subInvoicedAmtSql(alias = 't') {
  return `(SELECT COALESCE(SUM(ii.inv_amt), 0) FROM invoice_in ii WHERE ii.sub_contract_id = ${alias}.id)`;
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

/** 分包合同状态（已竣工以关联总包合同竣工日期为准，需 JOIN main_contracts mainAlias） */
export function subStatusSql(alias = 't', mainAlias = 'mc') {
  return `CASE
  WHEN ${alias}.sign_date IS NULL THEN 'unsigned'
  WHEN ${alias}.settle_amt > 0
    AND ${subPaidAmtSql(alias)} = ${alias}.settle_amt
    AND ${subInvoicedAmtSql(alias)} = ${alias}.settle_amt THEN 'finalized'
  WHEN ${mainAlias}.finish_date IS NOT NULL THEN 'completed'
  ELSE 'in_progress'
END`;
}

/** 是否已结算：有结算日期且结算金额大于 0 */
export function isSettledSql(alias = 't') {
  return `CASE WHEN ${alias}.settle_date IS NOT NULL AND ${alias}.settle_amt > 0 THEN 1 ELSE 0 END`;
}

/** 核算基准金额：已结算取结算金额，否则取合同金额 */
export function baseAmtSql(alias = 't') {
  return `CASE WHEN ${alias}.settle_date IS NOT NULL AND ${alias}.settle_amt > 0 THEN ${alias}.settle_amt ELSE ${alias}.contract_amt END`;
}

/** 总包合同详情卡片查询（收款/付款/发票详情共用，累计列由调用方传入） */
export function mainContractCardSql(totalExpr, totalAlias) {
  return `SELECT mc.id, mc.contract_name, mc.org_id, mc.client_id,
      mc.contract_amt, mc.settle_amt, mc.settle_date,
      COALESCE(mc.client_name, c.name) AS client_name,
      COALESCE(mc.org_name, o.name) AS org_name,
      ${totalExpr} AS ${totalAlias},
      (${mainStatusSql('mc')}) AS status
    FROM main_contracts mc
    LEFT JOIN orgs o ON o.id = mc.org_id
    LEFT JOIN company c ON c.id = mc.client_id
    WHERE mc.id = ? LIMIT 1`;
}

/** 分包合同详情卡片查询（付款/发票详情共用，累计列由调用方传入） */
export function subContractCardSql(totalExpr, totalAlias) {
  return `SELECT sc.id, sc.contract_name, sc.org_id, sc.vendor_id, sc.main_contract_id,
      sc.contract_amt, sc.settle_amt, sc.settle_date,
      COALESCE(sc.vendor_name, c.name) AS vendor_name,
      COALESCE(sc.org_name, o.name) AS org_name,
      ${totalExpr} AS ${totalAlias},
      (${subStatusSql('sc', 'mc')}) AS status
    FROM sub_contracts sc
    LEFT JOIN main_contracts mc ON mc.id = sc.main_contract_id
    LEFT JOIN orgs o ON o.id = sc.org_id
    LEFT JOIN company c ON c.id = sc.vendor_id
    WHERE sc.id = ? LIMIT 1`;
}

/** 总包下所有分包合同核算基准之和 */
export function mainSubContractAmtSql(alias = 't') {
  return `(SELECT COALESCE(SUM(CASE WHEN sc.settle_date IS NOT NULL AND sc.settle_amt > 0 THEN sc.settle_amt ELSE sc.contract_amt END), 0) FROM sub_contracts sc WHERE sc.main_contract_id = ${alias}.id)`;
}

/** 总包下所有分包已付款合计（仅 status = 'paid'） */
export function mainSubPaidAmtSql(alias = 't') {
  return `(SELECT COALESCE(SUM(p.pay_amt), 0) FROM payments p WHERE p.status = 'paid' AND p.sub_contract_id IN (SELECT sc.id FROM sub_contracts sc WHERE sc.main_contract_id = ${alias}.id))`;
}

/** 总包担保范围：总包直接担保 + 名下分包担保 */
export function mainBondsScopeSql(bondAlias = 'b', contractIdExpr = 't.id') {
  return `(${bondAlias}.main_contract_id = ${contractIdExpr} OR ${bondAlias}.sub_contract_id IN (SELECT sc.id FROM sub_contracts sc WHERE sc.main_contract_id = ${contractIdExpr}))`;
}

/** 担保基础联查（通用 CRUD 列表与担保详情共用，表别名固定 o/mc/mcc/sc/smc/scc） */
export const BOND_JOIN_SQL = `LEFT JOIN orgs o ON o.id = t.org_id
  LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id
  LEFT JOIN company mcc ON mcc.id = mc.client_id
  LEFT JOIN sub_contracts sc ON sc.id = t.sub_contract_id
  LEFT JOIN main_contracts smc ON smc.id = sc.main_contract_id
  LEFT JOIN company scc ON scc.id = sc.vendor_id`;

export const BOND_JOIN_COLUMNS = {
  org_name: 'o.name',
  main_contract_name: 'mc.contract_name',
  main_client_name: 'mc.client_name',
  main_company_name: 'mcc.name',
  sub_contract_name: 'sc.contract_name',
  sub_vendor_name: 'sc.vendor_name',
  sub_company_name: 'scc.name',
};

export const BOND_JOIN_COLUMN_SQL = Object.entries(BOND_JOIN_COLUMNS)
  .map(([alias, expr]) => `${expr} AS \`${alias}\``)
  .join(', ');

/** 45 天临期（已登记、未续保、未终止、45天内到期） */
export function bondNearDueSql(bondAlias = 'b') {
  return `${bondAlias}.actual_form IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bonds b_next WHERE b_next.renewed_from_id = ${bondAlias}.id) AND ${bondAlias}.close_date IS NULL AND ${bondAlias}.end_date IS NOT NULL AND ${bondAlias}.end_date >= CURDATE() AND ${bondAlias}.end_date <= DATE_ADD(CURDATE(), INTERVAL 45 DAY)`;
}

/** 有效在保：已登记、未续保、未终止且未过期（无到期日视为长期有效） */
export function bondInForceSql(bondAlias = 'b') {
  return `${bondAlias}.actual_form IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bonds b_next WHERE b_next.renewed_from_id = ${bondAlias}.id) AND ${bondAlias}.close_date IS NULL AND (${bondAlias}.end_date IS NULL OR ${bondAlias}.end_date >= CURDATE())`;
}

/**
 * 担保派生状态（5 个标准状态，不再读取物理 status 列）：
 * - pending: 待登记（未登记实际缴纳信息）
 * - refunded: 已退还（仅针对现金：actual_form = 'cash' 且已填终止日期）
 * - expired: 已过期（已被续保替代、保函已终止，或已过到期日且合同已竣工）
 * - overdue: 已脱保（已过到期日且合同未竣工）
 * - in_force: 担保中（其余已登记记录）
 */
export function bondStatusSql(
  alias = 't',
  mainFinishExpr = 'COALESCE(mc.finish_date, smc.finish_date)',
) {
  return `CASE
  WHEN ${alias}.actual_form IS NULL THEN 'pending'
  WHEN ${alias}.actual_form = 'cash' AND ${alias}.close_date IS NOT NULL THEN 'refunded'
  WHEN EXISTS (SELECT 1 FROM bonds b_next WHERE b_next.renewed_from_id = ${alias}.id)
    OR (${alias}.actual_form = 'letter' AND ${alias}.close_date IS NOT NULL)
    OR (${alias}.end_date IS NOT NULL AND ${alias}.end_date < CURDATE() AND ${mainFinishExpr} IS NOT NULL) THEN 'expired'
  WHEN ${alias}.end_date IS NOT NULL AND ${alias}.end_date < CURDATE() AND ${mainFinishExpr} IS NULL THEN 'overdue'
  ELSE 'in_force'
END`;
}

/**
 * 担保摘要（列表「担保」列与分包合同下拉共用）：
 * - 输出格式 type:派生状态:到期日，多条以逗号分隔（如 performance:in_force:2026-12-31）
 * - 代表记录口径：同一类型优先取「有效在保」的一条，其次取「已脱保」的一条，
 *   最后取其他状态中 id 最大的一条（避免续保后把仍在保的记录顶掉）
 */
export function bondSummarySql(alias = 't') {
  const derivedStatus = bondStatusSql(
    'b',
    'COALESCE(mc_b.finish_date, mc_s.finish_date)',
  );
  return `(SELECT GROUP_CONCAT(w.pair ORDER BY w.type SEPARATOR ',')
    FROM (
      SELECT b.type AS type,
        CONCAT(
          b.type, ':',
          (${derivedStatus}),
          ':', COALESCE(DATE_FORMAT(b.end_date, '%Y-%m-%d'), '')
        ) AS pair,
        ROW_NUMBER() OVER (
          PARTITION BY b.type
          ORDER BY CASE
            WHEN ${bondInForceSql('b')} THEN 0
            WHEN (${derivedStatus}) = 'overdue' THEN 1
            ELSE 2
          END, b.id DESC
        ) AS rn
      FROM bonds b
      LEFT JOIN main_contracts mc_b ON mc_b.id = b.main_contract_id
      LEFT JOIN sub_contracts sc_b ON sc_b.id = b.sub_contract_id
      LEFT JOIN main_contracts mc_s ON mc_s.id = sc_b.main_contract_id
      WHERE b.sub_contract_id = ${alias}.id
    ) w
    WHERE w.rn = 1)`;
}

/** 总包合同我方主体锁定：sub_contracts / receipts / invoice_out / bonds / files 任一存在引用 */
export function mainOrgLockedSql(alias = 't') {
  return `(EXISTS (SELECT 1 FROM sub_contracts mol_s WHERE mol_s.main_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM receipts mol_r WHERE mol_r.main_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM invoice_out mol_i WHERE mol_i.main_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM bonds mol_b WHERE mol_b.main_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM files mol_f WHERE mol_f.main_contract_id = ${alias}.id))`;
}

/** 总包合同已有下游单据（收款或销项发票），用于更正对方单位前的强确认 */
export function mainDocDownstreamSql(alias = 't') {
  return `(EXISTS (SELECT 1 FROM receipts mdd_r WHERE mdd_r.main_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM invoice_out mdd_i WHERE mdd_i.main_contract_id = ${alias}.id))`;
}

/** 分包合同锁定：payments / invoice_in / bonds / files 任一存在引用 */
export function subOrgLockedSql(alias = 't') {
  return `(EXISTS (SELECT 1 FROM payments sol_p WHERE sol_p.sub_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM invoice_in sol_i WHERE sol_i.sub_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM bonds sol_b WHERE sol_b.sub_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM files sol_f WHERE sol_f.sub_contract_id = ${alias}.id))`;
}

/** 分包合同已有下游单据（付款或进项发票），用于更正对方单位前的强确认 */
export function subDocDownstreamSql(alias = 't') {
  return `(EXISTS (SELECT 1 FROM payments sdd_p WHERE sdd_p.sub_contract_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM invoice_in sdd_i WHERE sdd_i.sub_contract_id = ${alias}.id))`;
}

/**
 * 归档资料模块白名单：与前端 ARCHIVE_FILE_MODULE_KEYS 保持同步。
 * 业务单据附件模块（invoice_out / receipt / bond 等）不计入「合同资料」。
 */
const MAIN_ARCHIVE_FILE_MODULES = [
  'main_contract',
  'guarantee',
  'settlement',
  'other',
];
const SUB_ARCHIVE_FILE_MODULES = ['sub_contract'];
export const MAIN_ARCHIVE_FILE_MODULE_SQL = sqlLiteralIn(
  MAIN_ARCHIVE_FILE_MODULES,
);
export const SUB_ARCHIVE_FILE_MODULE_SQL = sqlLiteralIn(
  SUB_ARCHIVE_FILE_MODULES,
);

/** 总包合同资料附件数（仅统计归档白名单模块，与详情摘要 / 合同资料 Tab 同源） */
export function mainFileCountSql(alias = 't') {
  return `(SELECT COUNT(*) FROM files f WHERE f.main_contract_id = ${alias}.id AND f.file_module IN (${MAIN_ARCHIVE_FILE_MODULE_SQL}))`;
}

/** 分包合同资料附件数（仅统计归档白名单模块，与详情摘要 / 合同资料 Tab 同源） */
export function subFileCountSql(alias = 't') {
  return `(SELECT COUNT(*) FROM files f WHERE f.sub_contract_id = ${alias}.id AND f.file_module IN (${SUB_ARCHIVE_FILE_MODULE_SQL}))`;
}

/** 业务单据附件数（按 file_module + record_id 统计，与 /api/record-files 列表同口径） */
export function recordFileCountSql(fileModule, alias = 't') {
  const literal = String(fileModule).replace(/'/g, "''");
  return `(SELECT COUNT(*) FROM files f WHERE f.file_module = '${literal}' AND f.record_id = ${alias}.id)`;
}

/** 操作日志 module 兼容历史旧值（早期写入的是 main-contract / sub-contract） */
export const MAIN_LOG_MODULES = ['main', 'main-contract'];
export const SUB_LOG_MODULES = ['sub', 'sub-contract'];
export const MAIN_LOG_MODULE_SQL = sqlLiteralIn(MAIN_LOG_MODULES);
export const SUB_LOG_MODULE_SQL = sqlLiteralIn(SUB_LOG_MODULES);
