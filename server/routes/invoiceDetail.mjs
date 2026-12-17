import { Router } from 'express';
import { query, queryOne } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  forbidden,
  isOrgInScope,
  requireModulePermission,
} from '../utils/permissions.mjs';

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function fail(res, errorMessage, errorCode = '400', httpStatus = 200) {
  res.status(httpStatus).send({
    success: false,
    data: null,
    errorCode,
    errorMessage,
  });
}

/** 总包合同状态自动计算（与业务模块列表口径一致） */
const MAIN_STATUS_EXPR = `CASE
  WHEN mc.sign_date IS NULL THEN 'unsigned'
  WHEN mc.settle_amt > 0
    AND (SELECT COALESCE(SUM(r.rec_amt), 0) FROM receipts r WHERE r.main_contract_id = mc.id) = mc.settle_amt
    AND (SELECT COALESCE(SUM(io2.inv_amt), 0) FROM invoice_out io2 WHERE io2.main_contract_id = mc.id) = mc.settle_amt THEN 'finalized'
  WHEN mc.finish_date IS NOT NULL THEN 'completed'
  ELSE 'in_progress'
END`;

/** 分包合同状态自动计算（与业务模块列表口径一致） */
const SUB_STATUS_EXPR = `CASE
  WHEN sc.sign_date IS NULL THEN 'unsigned'
  WHEN sc.settle_amt > 0
    AND (SELECT COALESCE(SUM(p.pay_amt), 0) FROM payments p WHERE p.sub_contract_id = sc.id) = sc.settle_amt
    AND (SELECT COALESCE(SUM(ii2.inv_amt), 0) FROM invoice_in ii2 WHERE ii2.sub_contract_id = sc.id) = sc.settle_amt THEN 'finalized'
  WHEN mc.finish_date IS NOT NULL THEN 'completed'
  ELSE 'in_progress'
END`;

const OUT_CONFIG = {
  moduleKey: 'out',
  table: 'invoice_out',
  invoiceAlias: 'io',
  invoiceSql: `SELECT io.*, mc.contract_name AS main_contract_name, o.name AS org_name
    FROM invoice_out io
    LEFT JOIN main_contracts mc ON mc.id = io.main_contract_id
    LEFT JOIN orgs o ON o.id = io.org_id`,
  contractSql: `SELECT mc.id, mc.contract_name, mc.org_id, mc.client_id,
      mc.contract_amt, mc.settle_amt, mc.settle_date,
      COALESCE(mc.client_name, c.name) AS client_name,
      COALESCE(o.name, mc.org_name) AS org_name,
      (SELECT COALESCE(SUM(io2.inv_amt), 0) FROM invoice_out io2 WHERE io2.main_contract_id = mc.id) AS total_invoiced,
      (${MAIN_STATUS_EXPR}) AS status
    FROM main_contracts mc
    LEFT JOIN orgs o ON o.id = mc.org_id
    LEFT JOIN company c ON c.id = mc.client_id
    WHERE mc.id = ? LIMIT 1`,
  contractOf: (row) => row.main_contract_id,
};

const IN_CONFIG = {
  moduleKey: 'in',
  table: 'invoice_in',
  invoiceAlias: 'ii',
  invoiceSql: `SELECT ii.*, sc.contract_name AS sub_contract_name, o.name AS org_name
    FROM invoice_in ii
    LEFT JOIN sub_contracts sc ON sc.id = ii.sub_contract_id
    LEFT JOIN orgs o ON o.id = ii.org_id`,
  contractSql: `SELECT sc.id, sc.contract_name, sc.org_id, sc.vendor_id, sc.main_contract_id,
      sc.contract_amt, sc.settle_amt, sc.settle_date,
      COALESCE(c.name, sc.vendor_name) AS vendor_name,
      COALESCE(o.name, sc.org_name) AS org_name,
      (SELECT COALESCE(SUM(ii2.inv_amt), 0) FROM invoice_in ii2 WHERE ii2.sub_contract_id = sc.id) AS total_invoiced,
      (${SUB_STATUS_EXPR}) AS status
    FROM sub_contracts sc
    LEFT JOIN main_contracts mc ON mc.id = sc.main_contract_id
    LEFT JOIN orgs o ON o.id = sc.org_id
    LEFT JOIN company c ON c.id = sc.vendor_id
    WHERE sc.id = ? LIMIT 1`,
  contractOf: (row) => row.sub_contract_id,
};

/**
 * 发票详情聚合路由工厂（进项 / 销项共用）：
 * - GET /:id/detail 返回发票记录 + 所属合同信息（金额、状态、累计开票等）
 * - GET /:id/logs 返回该发票的操作日志
 */
function createInvoiceDetailRouter(config) {
  const router = Router();
  const {
    moduleKey,
    table,
    invoiceAlias,
    invoiceSql,
    contractSql,
    contractOf,
  } = config;
  const guard = [requireAuth, requireModulePermission(moduleKey)];

  router.get('/:id/detail', ...guard, async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, '发票ID不合法');
      return;
    }
    try {
      const row = await queryOne(
        `${invoiceSql} WHERE ${invoiceAlias}.id = ? LIMIT 1`,
        [id],
      );
      if (!row) {
        fail(res, '发票不存在', '404', 404);
        return;
      }
      if (!isOrgInScope(req.currentUser, row.org_id)) {
        forbidden(res, '无权访问该发票数据');
        return;
      }
      const contractId = contractOf(row);
      const contract = contractId
        ? await queryOne(contractSql, [contractId])
        : null;
      res.send({ success: true, data: { ...row, contract: contract ?? null } });
    } catch (error) {
      console.error(`[${moduleKey}-detail] detail ${id} failed:`, error);
      fail(res, '获取发票详情失败', '500');
    }
  });

  router.get('/:id/logs', ...guard, async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, '发票ID不合法');
      return;
    }
    try {
      const invoice = await queryOne(
        `SELECT id, org_id FROM ${table} WHERE id = ? LIMIT 1`,
        [id],
      );
      if (!invoice) {
        fail(res, '发票不存在', '404', 404);
        return;
      }
      if (!isOrgInScope(req.currentUser, invoice.org_id)) {
        forbidden(res, '无权访问该发票数据');
        return;
      }
      const rows = await query(
        `SELECT l.id, l.org_id, l.module, l.record_id, l.record_label, l.action,
                l.operator_id, l.operator_name, l.changes, l.created_at
         FROM op_logs l
         WHERE l.module = ? AND l.record_id = ?
         ORDER BY l.id DESC
         LIMIT 200`,
        [moduleKey, id],
      );
      res.send({ success: true, data: rows });
    } catch (error) {
      console.error(`[${moduleKey}-detail] logs ${id} failed:`, error);
      fail(res, '获取操作日志失败', '500');
    }
  });

  return router;
}

export const outInvoiceDetailRouter = createInvoiceDetailRouter(OUT_CONFIG);
export const inInvoiceDetailRouter = createInvoiceDetailRouter(IN_CONFIG);
