import { Router } from 'express';
import { query } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  baseAmtSql,
  bondInForceSql,
  bondNearDueSql,
  isSettledSql,
  MAIN_ARCHIVE_FILE_MODULE_SQL,
  MAIN_LOG_MODULE_SQL,
  MAIN_LOG_MODULES,
  mainBondsScopeSql,
  mainDocDownstreamSql,
  mainInvoicedAmtSql,
  mainOrgLockedSql,
  mainReceivedAmtSql,
  mainStatusSql,
  mainSubContractAmtSql,
  mainSubPaidAmtSql,
  SUB_ARCHIVE_FILE_MODULE_SQL,
  SUB_LOG_MODULE_SQL,
  SUB_LOG_MODULES,
  sqlIn,
  subDocDownstreamSql,
  subInvoicedAmtSql,
  subOrgLockedSql,
  subPaidAmtSql,
  subStatusSql,
} from '../utils/contractSql.mjs';
import {
  forbidden,
  getModulePermissions,
  isOrgInScope,
  requireModulePermission,
  visibleOrgId,
} from '../utils/permissions.mjs';

function parseContractId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** 金额统一两位小数字符串；null 原样透传（权限裁剪） */
function toAmount(value) {
  if (value === null || value === undefined) return null;
  return Number(value).toFixed(2);
}

/** 占比：基数为 0 或负数时返回 null */
function toPct(part, base) {
  if (!base || base <= 0) return null;
  return Number(((part / base) * 100).toFixed(2));
}

/** 剥离 SQL 内部字段（__ 前缀） */
function pickContract(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (!key.startsWith('__')) out[key] = value;
  }
  return out;
}

/** 总包合同摘要查询（单条 SQL 带出合同、指标与计数） */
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
    (SELECT COUNT(*) FROM bonds b2 WHERE ${mainBondsScopeSql('b2', 't.id')} AND ${bondInForceSql('b2')}) AS __bonds_in_force,
    (SELECT COUNT(*) FROM bonds b3 WHERE ${mainBondsScopeSql('b3', 't.id')} AND ${bondNearDueSql('b3')}) AS __bonds_near_due,
    ${mainOrgLockedSql('t')} AS __org_locked,
    ${mainDocDownstreamSql('t')} AS __has_doc_downstream
  FROM main_contracts t
  WHERE t.id = ?`;

/** 分包合同摘要查询（同时 JOIN 出所属总包合同） */
const SUB_SUMMARY_SQL = `
  SELECT t.*,
    (${subStatusSql('t', 'mc')}) AS __status,
    (${isSettledSql('t')}) AS __is_settled,
    (${baseAmtSql('t')}) AS __base_amt,
    (${subPaidAmtSql('t')}) AS __paid_amt,
    (SELECT COALESCE(SUM(p.pay_amt), 0) FROM payments p WHERE p.sub_contract_id = t.id AND p.status = 'applied') AS __applied_amt,
    (${subInvoicedAmtSql('t')}) AS __inv_in_net_amt,
    (SELECT COUNT(*) FROM payments p2 WHERE p2.sub_contract_id = t.id) AS __count_payments,
    (SELECT COUNT(*) FROM invoice_in ii2 WHERE ii2.sub_contract_id = t.id) AS __count_invoice_in,
    (SELECT COUNT(*) FROM bonds b WHERE b.sub_contract_id = t.id) AS __count_bonds,
    (SELECT COUNT(*) FROM files f WHERE f.sub_contract_id = t.id AND f.file_module IN (${SUB_ARCHIVE_FILE_MODULE_SQL})) AS __count_files,
    (SELECT COUNT(*) FROM op_logs l WHERE l.module IN (${SUB_LOG_MODULE_SQL}) AND l.record_id = t.id) AS __count_op_logs,
    (SELECT COUNT(*) FROM bonds b2 WHERE b2.sub_contract_id = t.id AND ${bondInForceSql('b2')}) AS __bonds_in_force,
    (SELECT COUNT(*) FROM bonds b3 WHERE b3.sub_contract_id = t.id AND ${bondNearDueSql('b3')}) AS __bonds_near_due,
    ${subOrgLockedSql('t')} AS __org_locked,
    ${subDocDownstreamSql('t')} AS __has_doc_downstream,
    mc.id AS __mc_id,
    mc.contract_name AS __mc_contract_name,
    (${mainStatusSql('mc')}) AS __mc_status,
    COALESCE(mc.client_name, c.name) AS __mc_client_name,
    COALESCE(mc.org_name, o.name) AS __mc_org_name,
    mc.contract_amt AS __mc_contract_amt,
    mc.settle_amt AS __mc_settle_amt,
    mc.settle_date AS __mc_settle_date,
    mc.sign_date AS __mc_sign_date,
    mc.start_date AS __mc_start_date,
    mc.finish_date AS __mc_finish_date
  FROM sub_contracts t
  LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id
  LEFT JOIN orgs o ON o.id = mc.org_id
  LEFT JOIN company c ON c.id = mc.client_id
  WHERE t.id = ?`;

/** 总包合同 summary 数据装配（金额按子模块 can_view 裁剪） */
async function buildMainSummary(contractId, req) {
  const user = req.currentUser;
  const scopeOrgId = visibleOrgId(user);
  const scopeSql = scopeOrgId === null ? '' : ' AND t.org_id = ?';
  const params = scopeOrgId === null ? [contractId] : [contractId, scopeOrgId];
  const rows = await query(`${MAIN_SUMMARY_SQL}${scopeSql} LIMIT 1`, params);
  const row = rows[0];
  if (!row) return null;

  const [receivePerm, outPerm, subPerm, bondPerm, filePerm] = await Promise.all(
    [
      getModulePermissions(user, 'receive'),
      getModulePermissions(user, 'out'),
      getModulePermissions(user, 'sub'),
      getModulePermissions(user, 'bond'),
      getModulePermissions(user, 'file'),
    ],
  );

  const baseAmt = Number(row.__base_amt) || 0;
  const receivedAmt = Number(row.__received_amt) || 0;
  const invNet = Number(row.__inv_out_net_amt) || 0;

  return {
    contract: {
      ...pickContract(row),
      status: row.__status,
      org_locked: Boolean(row.__org_locked),
      has_doc_downstream: Boolean(row.__has_doc_downstream),
    },
    metrics: {
      is_settled: Number(row.__is_settled) === 1,
      base_amt: toAmount(row.__base_amt),
      received_amt: receivePerm.canView ? toAmount(row.__received_amt) : null,
      received_pct: receivePerm.canView ? toPct(receivedAmt, baseAmt) : null,
      applied_amt: receivePerm.canView ? toAmount(row.__applied_amt) : null,
      inv_out_net_amt: outPerm.canView ? toAmount(row.__inv_out_net_amt) : null,
      inv_out_pct: outPerm.canView ? toPct(invNet, baseAmt) : null,
      inv_out_diff_amt: outPerm.canView ? toAmount(baseAmt - invNet) : null,
      sub_contract_amt: subPerm.canView
        ? toAmount(row.__sub_contract_amt)
        : null,
      sub_paid_amt: subPerm.canView ? toAmount(row.__sub_paid_amt) : null,
      bonds_in_force_count: bondPerm.canView
        ? Number(row.__bonds_in_force)
        : null,
      bonds_near_due_count: bondPerm.canView
        ? Number(row.__bonds_near_due)
        : null,
    },
    counts: {
      receipts: receivePerm.canView ? Number(row.__count_receipts) : null,
      invoice_out: outPerm.canView ? Number(row.__count_invoice_out) : null,
      sub_contracts: subPerm.canView ? Number(row.__count_sub_contracts) : null,
      bonds: bondPerm.canView ? Number(row.__count_bonds) : null,
      files: filePerm.canView ? Number(row.__count_files) : null,
      op_logs: Number(row.__count_op_logs),
    },
  };
}

/** 分包合同 summary 数据装配（含所属总包合同摘要） */
async function buildSubSummary(contractId, req) {
  const user = req.currentUser;
  const scopeOrgId = visibleOrgId(user);
  const scopeSql = scopeOrgId === null ? '' : ' AND t.org_id = ?';
  const params = scopeOrgId === null ? [contractId] : [contractId, scopeOrgId];
  const rows = await query(`${SUB_SUMMARY_SQL}${scopeSql} LIMIT 1`, params);
  const row = rows[0];
  if (!row) return null;

  const [payPerm, inPerm, bondPerm, filePerm] = await Promise.all([
    getModulePermissions(user, 'pay'),
    getModulePermissions(user, 'in'),
    getModulePermissions(user, 'bond'),
    getModulePermissions(user, 'file'),
  ]);

  const baseAmt = Number(row.__base_amt) || 0;
  const paidAmt = Number(row.__paid_amt) || 0;
  const invNet = Number(row.__inv_in_net_amt) || 0;

  const mcSettled =
    row.__mc_settle_date !== null && Number(row.__mc_settle_amt) > 0;
  const mainContract = row.__mc_id
    ? {
        id: row.__mc_id,
        contract_name: row.__mc_contract_name,
        status: row.__mc_status,
        client_name: row.__mc_client_name,
        org_name: row.__mc_org_name,
        contract_amt: toAmount(row.__mc_contract_amt),
        settle_amt: toAmount(row.__mc_settle_amt),
        settle_date: row.__mc_settle_date,
        sign_date: row.__mc_sign_date,
        start_date: row.__mc_start_date,
        finish_date: row.__mc_finish_date,
        is_settled: mcSettled,
        base_amt: toAmount(
          mcSettled ? row.__mc_settle_amt : row.__mc_contract_amt,
        ),
      }
    : null;

  return {
    contract: {
      ...pickContract(row),
      status: row.__status,
      org_locked: Boolean(row.__org_locked),
      has_doc_downstream: Boolean(row.__has_doc_downstream),
    },
    main_contract: mainContract,
    metrics: {
      is_settled: Number(row.__is_settled) === 1,
      base_amt: toAmount(row.__base_amt),
      paid_amt: payPerm.canView ? toAmount(row.__paid_amt) : null,
      paid_pct: payPerm.canView ? toPct(paidAmt, baseAmt) : null,
      applied_amt: payPerm.canView ? toAmount(row.__applied_amt) : null,
      inv_in_net_amt: inPerm.canView ? toAmount(row.__inv_in_net_amt) : null,
      inv_in_pct: inPerm.canView ? toPct(invNet, baseAmt) : null,
      inv_in_diff_amt: inPerm.canView ? toAmount(baseAmt - invNet) : null,
      bonds_in_force_count: bondPerm.canView
        ? Number(row.__bonds_in_force)
        : null,
      bonds_near_due_count: bondPerm.canView
        ? Number(row.__bonds_near_due)
        : null,
    },
    counts: {
      payments: payPerm.canView ? Number(row.__count_payments) : null,
      invoice_in: inPerm.canView ? Number(row.__count_invoice_in) : null,
      bonds: bondPerm.canView ? Number(row.__count_bonds) : null,
      files: filePerm.canView ? Number(row.__count_files) : null,
      op_logs: Number(row.__count_op_logs),
    },
  };
}

/**
 * 合同详情聚合路由工厂（总包 / 分包共用）：
 * - GET /:id/summary 聚合摘要（合同 + 指标 + 计数）
 * - GET /:id/relation-counts 统计关联业务数量（与 summary 同源）
 * - GET /:id/logs 查询该合同操作日志（兼容历史 module 旧值）
 *
 * @param {object} options
 * @param {string} options.moduleKey 模块标识与权限 key（main / sub）
 * @param {string} options.table 合同表名
 * @param {string[]} [options.logModules] 操作日志 module 取值（含历史旧值）
 * @param {Record<string, object>} options.counts 关联计数配置（{table,column} 或 {build(id)}）
 * @param {(id: number, req: object) => Promise<object|null>} options.summary 摘要装配
 */
function createContractDetailRouter({
  moduleKey,
  table,
  counts,
  summary,
  logModules,
}) {
  const router = Router();
  router.use(requireAuth);
  const logMods = logModules ?? [moduleKey];

  /** 校验合同存在且在当前用户数据范围内 */
  async function checkContractAccess(req, res, contractId) {
    const rows = await query(
      `SELECT id, org_id FROM \`${table}\` WHERE id = ? LIMIT 1`,
      [contractId],
    );
    if (!rows.length) {
      res.status(404).send({
        success: false,
        data: null,
        errorCode: '404',
        errorMessage: '合同不存在',
      });
      return false;
    }
    if (!isOrgInScope(req.currentUser, rows[0].org_id)) {
      forbidden(res, '无权访问该合同数据');
      return false;
    }
    return true;
  }

  /** 由计数配置生成单条计数 SQL（默认按外键列等值） */
  function buildCountQuery(target, id) {
    if (typeof target.build === 'function') return target.build(id);
    return {
      sql: `SELECT COUNT(*) AS total FROM \`${target.table}\` WHERE \`${target.column}\` = ?`,
      params: [id],
    };
  }

  /** 合同详情聚合摘要 */
  router.get(
    '/:id/summary',
    requireModulePermission(moduleKey),
    async (req, res) => {
      const id = parseContractId(req.params.id);
      if (!id) {
        res.send({
          success: false,
          data: null,
          errorCode: '400',
          errorMessage: '合同ID不合法',
        });
        return;
      }
      try {
        if (!(await checkContractAccess(req, res, id))) return;
        const data = await summary(id, req);
        if (!data) {
          res.status(404).send({
            success: false,
            data: null,
            errorCode: '404',
            errorMessage: '合同不存在',
          });
          return;
        }
        res.send({ success: true, data });
      } catch (error) {
        console.error(`[${moduleKey}-detail] summary ${id} failed:`, error);
        res.status(500).send({
          success: false,
          data: null,
          errorCode: '500',
          errorMessage: '获取合同摘要失败',
        });
      }
    },
  );

  /** 合同详情关联数量 */
  router.get(
    '/:id/relation-counts',
    requireModulePermission(moduleKey),
    async (req, res) => {
      const id = parseContractId(req.params.id);
      if (!id) {
        res.send({
          success: false,
          data: null,
          errorCode: '400',
          errorMessage: '合同ID不合法',
        });
        return;
      }
      try {
        if (!(await checkContractAccess(req, res, id))) return;
        const entries = await Promise.all(
          Object.entries(counts).map(async ([alias, target]) => {
            const { sql, params } = buildCountQuery(target, id);
            const rows = await query(sql, params);
            return [alias, Number(rows[0]?.total ?? 0)];
          }),
        );
        res.send({
          success: true,
          data: Object.fromEntries(entries),
        });
      } catch (error) {
        console.error(
          `[${moduleKey}-detail] relation-counts ${id} failed:`,
          error,
        );
        res.send({
          success: false,
          data: null,
          errorCode: '500',
          errorMessage: '获取关联数量失败',
        });
      }
    },
  );

  /** 合同操作日志 */
  router.get(
    '/:id/logs',
    requireModulePermission(moduleKey),
    async (req, res) => {
      const id = parseContractId(req.params.id);
      if (!id) {
        res.send({
          success: false,
          data: null,
          errorCode: '400',
          errorMessage: '合同ID不合法',
        });
        return;
      }
      try {
        if (!(await checkContractAccess(req, res, id))) return;
        const rows = await query(
          `SELECT l.id, l.org_id, l.module, l.record_id, l.record_label, l.action,
                  l.operator_id, l.operator_name, l.changes, l.created_at
           FROM op_logs l
           WHERE l.module IN (${sqlIn(logMods)}) AND l.record_id = ?
           ORDER BY l.id DESC
           LIMIT 200`,
          [...logMods, id],
        );
        res.send({ success: true, data: rows });
      } catch (error) {
        console.error(`[${moduleKey}-detail] logs ${id} failed:`, error);
        res.send({
          success: false,
          data: null,
          errorCode: '500',
          errorMessage: '获取操作日志失败',
        });
      }
    },
  );

  return router;
}

/** 总包合同详情 /api/main */
const mainContractDetailRouter = createContractDetailRouter({
  moduleKey: 'main',
  table: 'main_contracts',
  logModules: MAIN_LOG_MODULES,
  counts: {
    sub: { table: 'sub_contracts', column: 'main_contract_id' },
    receive: { table: 'receipts', column: 'main_contract_id' },
    out: { table: 'invoice_out', column: 'main_contract_id' },
    // 担保含名下分包担保，与列表 / summary 同源
    bond: {
      build: (id) => ({
        sql: `SELECT COUNT(*) AS total FROM bonds b WHERE ${mainBondsScopeSql('b', '?')}`,
        params: [id, id],
      }),
    },
    // 附件按归档白名单统计，与「合同资料」Tab 同源
    file: {
      build: (id) => ({
        sql: `SELECT COUNT(*) AS total FROM files f WHERE f.main_contract_id = ? AND f.file_module IN (${MAIN_ARCHIVE_FILE_MODULE_SQL})`,
        params: [id],
      }),
    },
  },
  summary: buildMainSummary,
});

/** 分包合同详情 /api/sub */
const subContractDetailRouter = createContractDetailRouter({
  moduleKey: 'sub',
  table: 'sub_contracts',
  logModules: SUB_LOG_MODULES,
  counts: {
    pay: { table: 'payments', column: 'sub_contract_id' },
    in: { table: 'invoice_in', column: 'sub_contract_id' },
    bond: { table: 'bonds', column: 'sub_contract_id' },
    file: {
      build: (id) => ({
        sql: `SELECT COUNT(*) AS total FROM files f WHERE f.sub_contract_id = ? AND f.file_module IN (${SUB_ARCHIVE_FILE_MODULE_SQL})`,
        params: [id],
      }),
    },
  },
  summary: buildSubSummary,
});

export { mainContractDetailRouter, subContractDetailRouter };
export default mainContractDetailRouter;
