import { Router } from 'express';
import { query, queryOne } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  mainReceivedAmtSql,
  mainStatusSql,
  subPaidAmtSql,
  subStatusSql,
} from '../utils/contractSql.mjs';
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

/** 总包合同状态自动计算（与业务模块列表口径一致，定义见 contractSql.mjs） */
const MAIN_STATUS_EXPR = mainStatusSql('mc');

/** 分包合同状态自动计算（与业务模块列表口径一致） */
const SUB_STATUS_EXPR = subStatusSql('sc', 'mc');

/** 总包合同详情查询（收款详情 / 付款详情关联的总包合同共用） */
const MAIN_CONTRACT_SQL = `SELECT mc.id, mc.contract_name, mc.org_id, mc.client_id,
      mc.contract_amt, mc.settle_amt, mc.settle_date,
      COALESCE(mc.client_name, c.name) AS client_name,
      COALESCE(o.name, mc.org_name) AS org_name,
      ${mainReceivedAmtSql('mc')} AS total_received,
      (${MAIN_STATUS_EXPR}) AS status
    FROM main_contracts mc
    LEFT JOIN orgs o ON o.id = mc.org_id
    LEFT JOIN company c ON c.id = mc.client_id
    WHERE mc.id = ? LIMIT 1`;

const RECEIPT_CONFIG = {
  moduleKey: 'receive',
  title: '收款',
  table: 'receipts',
  recordSql: `SELECT t.*, mc.contract_name AS main_contract_name, o.name AS org_name
    FROM receipts t
    LEFT JOIN main_contracts mc ON mc.id = t.main_contract_id
    LEFT JOIN orgs o ON o.id = t.org_id`,
  contractSql: MAIN_CONTRACT_SQL,
  contractOf: (row) => row.main_contract_id,
};

const PAYMENT_CONFIG = {
  moduleKey: 'pay',
  title: '付款',
  table: 'payments',
  recordSql: `SELECT t.*, sc.contract_name AS sub_contract_name,
      mc.contract_name AS main_contract_name, o.name AS org_name,
      COALESCE(c.name, sc.vendor_name) AS vendor_name
    FROM payments t
    LEFT JOIN sub_contracts sc ON sc.id = t.sub_contract_id
    LEFT JOIN main_contracts mc ON mc.id = sc.main_contract_id
    LEFT JOIN company c ON c.id = sc.vendor_id
    LEFT JOIN orgs o ON o.id = t.org_id`,
  contractSql: `SELECT sc.id, sc.contract_name, sc.org_id, sc.vendor_id, sc.main_contract_id,
      sc.contract_amt, sc.settle_amt, sc.settle_date,
      COALESCE(c.name, sc.vendor_name) AS vendor_name,
      COALESCE(o.name, sc.org_name) AS org_name,
      ${subPaidAmtSql('sc')} AS total_paid,
      (${SUB_STATUS_EXPR}) AS status
    FROM sub_contracts sc
    LEFT JOIN main_contracts mc ON mc.id = sc.main_contract_id
    LEFT JOIN orgs o ON o.id = sc.org_id
    LEFT JOIN company c ON c.id = sc.vendor_id
    WHERE sc.id = ? LIMIT 1`,
  contractOf: (row) => row.sub_contract_id,
  // 付款挂分包合同，再通过分包合同带出所属总包合同信息
  mainContractSql: MAIN_CONTRACT_SQL,
  mainContractOf: (_row, contract) => contract?.main_contract_id,
};

/**
 * 收付款详情聚合路由工厂（收款 / 付款共用）：
 * - GET /:id/detail 返回记录 + 所属合同信息（金额、状态、累计收付款等）
 * - GET /:id/logs 返回该记录的操作日志
 */
function createCashDetailRouter(config) {
  const router = Router();
  const {
    moduleKey,
    title,
    table,
    recordSql,
    contractSql,
    contractOf,
    mainContractSql,
    mainContractOf,
  } = config;
  const guard = [requireAuth, requireModulePermission(moduleKey)];

  router.get('/:id/detail', ...guard, async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, `${title}ID不合法`);
      return;
    }
    try {
      const row = await queryOne(`${recordSql} WHERE t.id = ? LIMIT 1`, [id]);
      if (!row) {
        fail(res, `${title}不存在`, '404', 404);
        return;
      }
      if (!isOrgInScope(req.currentUser, row.org_id)) {
        forbidden(res, `无权访问该${title}数据`);
        return;
      }
      const contractId = contractOf(row);
      const contract = contractId
        ? await queryOne(contractSql, [contractId])
        : null;
      const mainContractId = mainContractOf
        ? mainContractOf(row, contract)
        : null;
      const mainContract =
        mainContractSql && mainContractId
          ? await queryOne(mainContractSql, [mainContractId])
          : null;
      res.send({
        success: true,
        data: {
          ...row,
          contract: contract ?? null,
          mainContract: mainContract ?? null,
        },
      });
    } catch (error) {
      console.error(`[${moduleKey}-detail] detail ${id} failed:`, error);
      fail(res, `获取${title}详情失败`, '500');
    }
  });

  router.get('/:id/logs', ...guard, async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      fail(res, `${title}ID不合法`);
      return;
    }
    try {
      const record = await queryOne(
        `SELECT id, org_id FROM ${table} WHERE id = ? LIMIT 1`,
        [id],
      );
      if (!record) {
        fail(res, `${title}不存在`, '404', 404);
        return;
      }
      if (!isOrgInScope(req.currentUser, record.org_id)) {
        forbidden(res, `无权访问该${title}数据`);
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

export const receiptDetailRouter = createCashDetailRouter(RECEIPT_CONFIG);
export const paymentDetailRouter = createCashDetailRouter(PAYMENT_CONFIG);
