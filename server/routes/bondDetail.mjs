import { Router } from 'express';
import { pool } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import {
  BOND_JOIN_COLUMN_SQL,
  BOND_JOIN_SQL,
  bondStatusSql,
} from '../utils/contractSql.mjs';
import { fail, parseId } from '../utils/http.mjs';
import { buildChanges, buildSnapshot, writeOpLog } from '../utils/opLog.mjs';
import {
  forbidden,
  isOrgInScope,
  requireModulePermission,
} from '../utils/permissions.mjs';
import { isValidDate, validateAccountFields } from '../utils/validation.mjs';

/**
 * 担保（bonds）详情聚合与业务流程路由：
 * - GET  /:id/detail  记录详情 + 续保链（含联查合同/单位名称与 renewed_to_id）
 * - GET  /:id/logs    续保链上全部记录的操作日志
 * - POST /:id/register 登记（待登记 → 担保中）
 * - POST /:id/refund   退还（仅限现金担保：担保中/已脱保 → 已退还）
 * - POST /:id/renew    续登记保函（原记录终止并派生为已过期，新建一条担保中记录）
 *
 * 挂载顺序：先于通用 CRUD 路由挂载到 /api/bond，未命中的 /、/:id 仍由通用 CRUD 处理。
 */

const router = Router();
const guard = [requireAuth, requireModulePermission('bond')];

/** 担保记录统一查询（联查定义与 business.mjs 通用 CRUD 共用，并补充派生状态与续保后向关联） */
const BOND_SELECT_SQL = `SELECT t.*,
    ${BOND_JOIN_COLUMN_SQL},
    COALESCE(mc.finish_date, smc.finish_date) AS contract_finish_date,
    (${bondStatusSql('t')}) AS __computed_status,
    (SELECT b2.id FROM bonds b2 WHERE b2.renewed_from_id = t.id ORDER BY b2.id ASC LIMIT 1) AS renewed_to_id
  FROM bonds t
  ${BOND_JOIN_SQL}`;

function applyComputedBondStatus(row) {
  if (!row) return row;
  if (Object.hasOwn(row, '__computed_status')) {
    row.status = row.__computed_status;
    delete row.__computed_status;
  }
  return row;
}

const LOG_FIELD_NAMES = [
  'org_id',
  'main_contract_id',
  'sub_contract_id',
  'type',
  'plan_amt',
  'plan_form',
  'actual_form',
  'actual_amt',
  'status',
  'issuer',
  'bond_no',
  'payee_acct_name',
  'payee_acct_no',
  'payee_acct_bank',
  'payer_acct_name',
  'payer_acct_no',
  'payer_acct_bank',
  'start_date',
  'end_date',
  'close_date',
  'refund_amt',
  'renewed_from_id',
  'remarks',
];

function textOf(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function optionalText(value) {
  const text = textOf(value);
  return text ? text : null;
}

function tooLong(value, max, label) {
  return value && value.length > max ? `${label}不能超过 ${max} 个字符` : null;
}

function pickLogFields(row) {
  const out = {};
  for (const field of LOG_FIELD_NAMES) {
    out[field] = row[field] ?? null;
  }
  return out;
}

async function queryRows(executor, sql, params = []) {
  const [rows] = await executor.query(sql, params);
  return rows;
}

async function fetchBond(executor, id) {
  const rows = await queryRows(
    executor,
    `${BOND_SELECT_SQL} WHERE t.id = ? LIMIT 1`,
    [id],
  );
  return applyComputedBondStatus(rows[0] ?? null);
}

/** 续保链 id 列表：先向上追到链首，再向下广度展开，按记录先后（id 升序）返回 */
async function getChainIds(executor, startId) {
  let rootId = startId;
  const visitedUp = new Set([startId]);
  for (;;) {
    const rows = await queryRows(
      executor,
      'SELECT renewed_from_id FROM bonds WHERE id = ? LIMIT 1',
      [rootId],
    );
    const prevId = rows[0]?.renewed_from_id;
    if (!prevId || visitedUp.has(Number(prevId))) break;
    visitedUp.add(Number(prevId));
    rootId = Number(prevId);
  }
  const ids = [];
  const seen = new Set();
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (seen.has(current)) continue;
    seen.add(current);
    ids.push(current);
    const children = await queryRows(
      executor,
      'SELECT id FROM bonds WHERE renewed_from_id = ? ORDER BY id ASC',
      [current],
    );
    for (const child of children) {
      queue.push(Number(child.id));
    }
  }
  if (!seen.has(startId)) ids.push(startId);
  return ids;
}

async function fetchChainRows(executor, startId) {
  const ids = await getChainIds(executor, startId);
  const rows = await queryRows(
    executor,
    `${BOND_SELECT_SQL} WHERE t.id IN (?) ORDER BY t.id ASC`,
    [ids],
  );
  return rows.map(applyComputedBondStatus);
}

/** 校验版本号并返回 { version } 或错误响应 */
function parseVersion(body, res) {
  const version = Number(body.version);
  if (!Number.isInteger(version) || version < 0) {
    fail(res, '缺少版本号');
    return null;
  }
  return version;
}

/**
 * 事务内通用前置：锁定记录、校验数据范围与乐观锁版本号。
 * 返回 { existing } 或 null（已回滚并响应）。
 */
async function lockBondForWrite(conn, req, res, id, version) {
  const [rows] = await conn.query(
    'SELECT * FROM bonds WHERE id = ? FOR UPDATE',
    [id],
  );
  const existing = rows[0];
  if (!existing) {
    await conn.rollback();
    fail(res, '担保记录不存在', '404');
    return null;
  }
  if (!isOrgInScope(req.currentUser, existing.org_id)) {
    await conn.rollback();
    forbidden(res, '无权操作该组织的数据');
    return null;
  }
  if (Number(existing.version) !== version) {
    await conn.rollback();
    fail(res, '数据已被其他操作修改，请刷新后重试', '409');
    return null;
  }
  return existing;
}

async function writeBondUpdateLog(conn, req, existing, next) {
  const changes = buildChanges(pickLogFields(existing), pickLogFields(next));
  if (Object.keys(changes).length === 0) return;
  await writeOpLog(conn, {
    orgId: existing.org_id ?? null,
    module: 'bond',
    recordId: existing.id,
    recordLabel: existing.type ?? null,
    action: 'update',
    operator: req.currentUser,
    changes,
  });
}

/* ------------------------------- 详情与日志 ------------------------------- */

router.get('/:id/detail', ...guard, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '担保ID不合法');
    return;
  }
  try {
    const record = await fetchBond(pool, id);
    if (!record) {
      fail(res, '担保记录不存在', '404', 404);
      return;
    }
    if (!isOrgInScope(req.currentUser, record.org_id)) {
      forbidden(res, '无权访问该担保数据');
      return;
    }
    const chain = await fetchChainRows(pool, id);
    res.send({ success: true, data: { record, chain } });
  } catch (error) {
    console.error(`[bond-detail] detail ${id} failed:`, error);
    fail(res, '获取担保详情失败', '500');
  }
});

router.get('/:id/logs', ...guard, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '担保ID不合法');
    return;
  }
  try {
    const rows = await queryRows(
      pool,
      'SELECT id, org_id FROM bonds WHERE id = ? LIMIT 1',
      [id],
    );
    const record = rows[0];
    if (!record) {
      fail(res, '担保记录不存在', '404', 404);
      return;
    }
    if (!isOrgInScope(req.currentUser, record.org_id)) {
      forbidden(res, '无权访问该担保数据');
      return;
    }
    const chainIds = await getChainIds(pool, id);
    const logs = await queryRows(
      pool,
      `SELECT l.id, l.org_id, l.module, l.record_id, l.record_label, l.action,
              l.operator_id, l.operator_name, l.changes, l.created_at
         FROM op_logs l
         WHERE l.module = 'bond' AND l.record_id IN (?)
         ORDER BY l.id DESC
         LIMIT 200`,
      [chainIds],
    );
    res.send({ success: true, data: logs });
  } catch (error) {
    console.error(`[bond-detail] logs ${id} failed:`, error);
    fail(res, '获取操作日志失败', '500');
  }
});

/* ------------------------------- 登记 ------------------------------- */

router.post('/:id/register', ...guard, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '担保ID不合法');
    return;
  }
  const body = req.body ?? {};
  const version = parseVersion(body, res);
  if (version === null) return;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const existing = await lockBondForWrite(conn, req, res, id, version);
    if (!existing) return;

    if (existing.actual_form) {
      await conn.rollback();
      fail(res, '仅待登记的担保可以办理登记');
      return;
    }
    const actualForm = body.actual_form;
    if (actualForm !== 'cash' && actualForm !== 'letter') {
      await conn.rollback();
      fail(res, '请选择实际缴纳形式');
      return;
    }
    if (existing.plan_form === 'cash' && actualForm !== 'cash') {
      await conn.rollback();
      fail(res, '合同约定形式为现金，实际缴纳形式必须为现金');
      return;
    }
    if (existing.plan_form === 'letter' && actualForm !== 'letter') {
      await conn.rollback();
      fail(res, '合同约定形式为保函，实际缴纳形式必须为保函');
      return;
    }
    const actualAmt = Number(body.actual_amt);
    if (
      body.actual_amt === undefined ||
      body.actual_amt === null ||
      body.actual_amt === '' ||
      !Number.isFinite(actualAmt) ||
      actualAmt < 0
    ) {
      await conn.rollback();
      fail(res, '请填写正确的实际缴纳金额');
      return;
    }
    const startDate = textOf(body.start_date);
    if (!startDate) {
      await conn.rollback();
      fail(res, '请选择生效日期');
      return;
    }
    if (!isValidDate(startDate)) {
      await conn.rollback();
      fail(res, '生效日期格式不正确');
      return;
    }
    const endDate = optionalText(body.end_date);
    if (endDate && !isValidDate(endDate)) {
      await conn.rollback();
      fail(res, '到期日期格式不正确');
      return;
    }
    if (endDate && endDate < startDate) {
      await conn.rollback();
      fail(res, '到期日期不能早于生效日期');
      return;
    }
    if (actualForm === 'letter' && !endDate) {
      await conn.rollback();
      fail(res, '保函登记必须填写到期日期');
      return;
    }

    const issuer = optionalText(body.issuer);
    const bondNo = optionalText(body.bond_no);
    if (actualForm === 'letter' && !issuer) {
      await conn.rollback();
      fail(res, '请填写开立机构');
      return;
    }
    const lengthError =
      tooLong(issuer, 100, '开立机构') ?? tooLong(bondNo, 64, '保函编号');
    if (lengthError) {
      await conn.rollback();
      fail(res, lengthError);
      return;
    }

    let payerName = null;
    let payerNo = null;
    let payerBank = null;
    if (actualForm === 'cash') {
      payerName = optionalText(body.payer_acct_name);
      payerNo = optionalText(body.payer_acct_no);
      payerBank = optionalText(body.payer_acct_bank);
      const lengthError =
        tooLong(payerName, 200, '缴纳方账户名') ??
        tooLong(payerNo, 30, '缴纳方账号') ??
        tooLong(payerBank, 200, '缴纳方开户银行');
      if (lengthError) {
        await conn.rollback();
        fail(res, lengthError);
        return;
      }
      const accountError = validateAccountFields(
        {
          payer_acct_name: payerName,
          payer_acct_no: payerNo,
          payer_acct_bank: payerBank,
        },
        {
          prefix: 'payer_acct_',
          party: '缴纳方',
          accountLabel: '缴纳方账户名',
        },
      );
      if (accountError) {
        await conn.rollback();
        fail(res, accountError.error);
        return;
      }
    }

    const nextRemarks = Object.hasOwn(body, 'remarks')
      ? optionalText(body.remarks)
      : existing.remarks;
    const remarksError = tooLong(nextRemarks, 500, '备注');
    if (remarksError) {
      await conn.rollback();
      fail(res, remarksError);
      return;
    }

    const next = {
      ...existing,
      actual_form: actualForm,
      actual_amt: actualAmt,
      issuer: actualForm === 'letter' ? issuer : null,
      bond_no: actualForm === 'letter' ? bondNo : null,
      payer_acct_name: payerName,
      payer_acct_no: payerNo,
      payer_acct_bank: payerBank,
      payee_acct_name: null,
      payee_acct_no: null,
      payee_acct_bank: null,
      start_date: startDate,
      end_date: endDate,
      close_date: null,
      refund_amt: null,
      status: 'in_force',
      remarks: nextRemarks,
    };
    await conn.query(
      `UPDATE bonds
          SET actual_form = ?, actual_amt = ?, issuer = ?, bond_no = ?,
              payer_acct_name = ?, payer_acct_no = ?, payer_acct_bank = ?,
              payee_acct_name = NULL, payee_acct_no = NULL, payee_acct_bank = NULL,
              start_date = ?, end_date = ?, close_date = NULL, refund_amt = NULL,
              status = 'in_force', remarks = ?, version = version + 1, updated_at = NOW()
        WHERE id = ? AND version = ?`,
      [
        actualForm,
        actualAmt,
        next.issuer,
        next.bond_no,
        payerName,
        payerNo,
        payerBank,
        startDate,
        endDate,
        nextRemarks,
        id,
        version,
      ],
    );
    await writeBondUpdateLog(conn, req, existing, next);
    await conn.commit();
    const updated = await fetchBond(pool, id);
    res.send({ success: true, data: updated });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error(`[bond-detail] register ${id} failed:`, error);
    fail(res, '登记担保失败', '500');
  } finally {
    conn.release();
  }
});

/* ------------------------------- 退还 / 解除 ------------------------------- */

router.post('/:id/refund', ...guard, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '担保ID不合法');
    return;
  }
  const body = req.body ?? {};
  const version = parseVersion(body, res);
  if (version === null) return;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const existing = await lockBondForWrite(conn, req, res, id, version);
    if (!existing) return;

    if (!existing.actual_form) {
      await conn.rollback();
      fail(res, '请先登记担保后再办理退还');
      return;
    }
    if (existing.actual_form !== 'cash') {
      await conn.rollback();
      fail(res, '仅现金担保需要办理退还，保函无需退还');
      return;
    }
    if (existing.close_date) {
      await conn.rollback();
      fail(res, '该现金担保已办理退还');
      return;
    }
    const closeDate = textOf(body.close_date);
    if (!closeDate) {
      await conn.rollback();
      fail(res, '请选择实际终止日期');
      return;
    }
    if (!isValidDate(closeDate)) {
      await conn.rollback();
      fail(res, '实际终止日期格式不正确');
      return;
    }
    if (existing.start_date && closeDate < existing.start_date) {
      await conn.rollback();
      fail(res, '实际终止日期不能早于生效日期');
      return;
    }

    const isCash = existing.actual_form === 'cash';
    let refundAmt = null;
    let payeeName = null;
    let payeeNo = null;
    let payeeBank = null;
    if (isCash) {
      refundAmt = Number(body.refund_amt);
      if (
        body.refund_amt === undefined ||
        body.refund_amt === null ||
        body.refund_amt === '' ||
        !Number.isFinite(refundAmt) ||
        refundAmt < 0
      ) {
        await conn.rollback();
        fail(res, '请填写正确的实际退还金额');
        return;
      }
      if (
        existing.actual_amt !== null &&
        existing.actual_amt !== undefined &&
        refundAmt > Number(existing.actual_amt)
      ) {
        await conn.rollback();
        fail(res, '实际退还金额不能超过实际缴纳金额');
        return;
      }
      payeeName = optionalText(body.payee_acct_name);
      payeeNo = optionalText(body.payee_acct_no);
      payeeBank = optionalText(body.payee_acct_bank);
      const lengthError =
        tooLong(payeeName, 200, '收款方账户名') ??
        tooLong(payeeNo, 30, '收款方账号') ??
        tooLong(payeeBank, 200, '收款方开户银行');
      if (lengthError) {
        await conn.rollback();
        fail(res, lengthError);
        return;
      }
      const accountError = validateAccountFields(
        {
          payee_acct_name: payeeName,
          payee_acct_no: payeeNo,
          payee_acct_bank: payeeBank,
        },
        {
          prefix: 'payee_acct_',
          party: '收款方',
          accountLabel: '收款方账户名',
        },
      );
      if (accountError) {
        await conn.rollback();
        fail(res, accountError.error);
        return;
      }
    }

    const nextRemarks = Object.hasOwn(body, 'remarks')
      ? optionalText(body.remarks)
      : existing.remarks;
    const remarksError = tooLong(nextRemarks, 500, '备注');
    if (remarksError) {
      await conn.rollback();
      fail(res, remarksError);
      return;
    }

    const next = {
      ...existing,
      status: 'refunded',
      close_date: closeDate,
      refund_amt: refundAmt,
      payee_acct_name: payeeName,
      payee_acct_no: payeeNo,
      payee_acct_bank: payeeBank,
      remarks: nextRemarks,
    };
    await conn.query(
      `UPDATE bonds
          SET status = 'refunded', close_date = ?, refund_amt = ?,
              payee_acct_name = ?, payee_acct_no = ?, payee_acct_bank = ?,
              remarks = ?, version = version + 1, updated_at = NOW()
        WHERE id = ? AND version = ?`,
      [
        closeDate,
        refundAmt,
        payeeName,
        payeeNo,
        payeeBank,
        nextRemarks,
        id,
        version,
      ],
    );
    await writeBondUpdateLog(conn, req, existing, next);
    await conn.commit();
    const updated = await fetchBond(pool, id);
    res.send({ success: true, data: updated });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error(`[bond-detail] refund ${id} failed:`, error);
    fail(res, '办理退还失败', '500');
  } finally {
    conn.release();
  }
});

/* ------------------------------- 续登记保函 ------------------------------- */

router.post('/:id/renew', ...guard, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '担保ID不合法');
    return;
  }
  const body = req.body ?? {};
  const version = parseVersion(body, res);
  if (version === null) return;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const existing = await lockBondForWrite(conn, req, res, id, version);
    if (!existing) return;

    if (!existing.actual_form) {
      await conn.rollback();
      fail(res, '请先登记保函后再办理续保');
      return;
    }
    if (existing.actual_form !== 'letter') {
      await conn.rollback();
      fail(res, '仅实际缴纳形式为保函的担保可以续登记保函');
      return;
    }
    if (existing.close_date) {
      await conn.rollback();
      fail(res, '该保函已终止，不能重复续登记');
      return;
    }
    const [childRows] = await conn.query(
      'SELECT id FROM bonds WHERE renewed_from_id = ? LIMIT 1',
      [id],
    );
    if (childRows.length > 0) {
      await conn.rollback();
      fail(res, '该保函已有后续续保记录，不能重复续登记');
      return;
    }

    const issuer = optionalText(body.issuer);
    const bondNo = optionalText(body.bond_no);
    if (!issuer) {
      await conn.rollback();
      fail(res, '请填写新保函开立机构');
      return;
    }
    const actualAmt = Number(body.actual_amt);
    if (
      body.actual_amt === undefined ||
      body.actual_amt === null ||
      body.actual_amt === '' ||
      !Number.isFinite(actualAmt) ||
      actualAmt < 0
    ) {
      await conn.rollback();
      fail(res, '请填写正确的新保函实缴金额');
      return;
    }
    const startDate = textOf(body.start_date);
    if (!startDate || !isValidDate(startDate)) {
      await conn.rollback();
      fail(res, '请选择新保函生效日期');
      return;
    }
    const endDate = textOf(body.end_date);
    if (!endDate || !isValidDate(endDate)) {
      await conn.rollback();
      fail(res, '请选择新保函到期日期');
      return;
    }
    if (endDate < startDate) {
      await conn.rollback();
      fail(res, '新保函到期日期不能早于生效日期');
      return;
    }
    const oldCloseDate = textOf(body.old_close_date);
    if (!oldCloseDate || !isValidDate(oldCloseDate)) {
      await conn.rollback();
      fail(res, '请选择原保函终止日期');
      return;
    }
    if (existing.start_date && oldCloseDate < existing.start_date) {
      await conn.rollback();
      fail(res, '原保函终止日期不能早于原保函生效日期');
      return;
    }
    const remarks = optionalText(body.remarks);
    const lengthError =
      tooLong(issuer, 100, '开立机构') ??
      tooLong(bondNo, 64, '保函编号') ??
      tooLong(remarks, 500, '备注');
    if (lengthError) {
      await conn.rollback();
      fail(res, lengthError);
      return;
    }

    // 原保函记录终止日期，状态自动派生为「已过期」（数据库 status 同步写为 expired 兼容）
    const nextOld = {
      ...existing,
      status: 'expired',
      close_date: oldCloseDate,
    };
    await conn.query(
      `UPDATE bonds
          SET status = 'expired', close_date = ?, version = version + 1, updated_at = NOW()
        WHERE id = ? AND version = ?`,
      [oldCloseDate, id, version],
    );
    await writeBondUpdateLog(conn, req, existing, nextOld);

    // 新保函记录：继承合同/主体/类型/约定金额与约定形式，状态直接进入担保中
    const [insertResult] = await conn.query(
      `INSERT INTO bonds
         (org_id, main_contract_id, sub_contract_id, type, plan_amt, plan_form,
          actual_form, actual_amt, status, issuer, bond_no, renewed_from_id,
          start_date, end_date, remarks, version, creator_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'letter', ?, 'in_force', ?, ?, ?, ?, ?, ?, 0, ?, NOW(), NOW())`,
      [
        existing.org_id,
        existing.main_contract_id,
        existing.sub_contract_id,
        existing.type,
        existing.plan_amt,
        existing.plan_form,
        actualAmt,
        issuer,
        bondNo,
        existing.id,
        startDate,
        endDate,
        remarks,
        req.currentUser.id,
      ],
    );
    const newId = insertResult.insertId;
    const newSnapshot = {
      id: newId,
      org_id: existing.org_id,
      main_contract_id: existing.main_contract_id,
      sub_contract_id: existing.sub_contract_id,
      type: existing.type,
      plan_amt: existing.plan_amt,
      plan_form: existing.plan_form,
      actual_form: 'letter',
      actual_amt: actualAmt,
      status: 'in_force',
      issuer,
      bond_no: bondNo,
      renewed_from_id: existing.id,
      start_date: startDate,
      end_date: endDate,
      remarks,
    };
    await writeOpLog(conn, {
      orgId: existing.org_id ?? null,
      module: 'bond',
      recordId: newId,
      recordLabel: existing.type ?? null,
      action: 'create',
      operator: req.currentUser,
      changes: buildSnapshot(newSnapshot),
    });
    await conn.commit();
    const [replaced, created] = await Promise.all([
      fetchBond(pool, id),
      fetchBond(pool, newId),
    ]);
    res.send({ success: true, data: { replaced, created } });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error(`[bond-detail] renew ${id} failed:`, error);
    fail(res, '续登记保函失败', '500');
  } finally {
    conn.release();
  }
});

/* ------------------------------- 撤销退还（仅现金） ------------------------------- */

router.post('/:id/undo-refund', ...guard, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '担保ID不合法');
    return;
  }
  const body = req.body ?? {};
  const version = parseVersion(body, res);
  if (version === null) return;

  const reason = optionalText(body.reason);
  if (!reason) {
    fail(res, '请填写撤销退还原因');
    return;
  }
  const reasonError = tooLong(reason, 200, '撤销原因');
  if (reasonError) {
    fail(res, reasonError);
    return;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const existing = await lockBondForWrite(conn, req, res, id, version);
    if (!existing) return;

    if (existing.actual_form !== 'cash') {
      await conn.rollback();
      fail(res, '仅现金担保支持撤销退还');
      return;
    }
    if (!existing.close_date) {
      await conn.rollback();
      fail(res, '该现金担保尚未办理退还，无需撤销');
      return;
    }

    const next = {
      ...existing,
      status: 'in_force',
      close_date: null,
      refund_amt: null,
      payee_acct_name: null,
      payee_acct_no: null,
      payee_acct_bank: null,
    };
    await conn.query(
      `UPDATE bonds
          SET status = 'in_force', close_date = NULL, refund_amt = NULL,
              payee_acct_name = NULL, payee_acct_no = NULL, payee_acct_bank = NULL,
              version = version + 1, updated_at = NOW()
        WHERE id = ? AND version = ?`,
      [id, version],
    );
    const changes = buildChanges(pickLogFields(existing), pickLogFields(next));
    changes.undo_reason = { from: null, to: reason };
    await writeOpLog(conn, {
      orgId: existing.org_id ?? null,
      module: 'bond',
      recordId: existing.id,
      recordLabel: existing.type ?? null,
      action: 'update',
      operator: req.currentUser,
      changes,
    });
    await conn.commit();
    const updated = await fetchBond(pool, id);
    res.send({ success: true, data: updated });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error(`[bond-detail] undo-refund ${id} failed:`, error);
    fail(res, '撤销退还失败', '500');
  } finally {
    conn.release();
  }
});

export default router;
