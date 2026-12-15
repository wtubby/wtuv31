import { Router } from 'express';
import { pool, query } from '../db.mjs';
import { requireAuth } from '../middleware/auth.mjs';
import { writeOpLog } from '../utils/opLog.mjs';
import {
  forbidden,
  getModulePermissions,
  isOrgInScope,
} from '../utils/permissions.mjs';

const router = Router();

router.use(requireAuth);

/** 按账号归属校验模块权限（org -> 组织管理，company -> 单位管理）与数据范围 */
async function ensureOwnerAccess(req, res, owner, action) {
  const moduleKey = owner.orgId ? 'org' : 'company';
  const perms = await getModulePermissions(req.currentUser, moduleKey);
  const allowed = action === 'view' ? perms.canView : perms.canEdit;
  if (!allowed) {
    forbidden(
      res,
      `没有「${moduleKey === 'org' ? '组织管理' : '单位管理'}」的${action === 'view' ? '查看' : '编辑'}权限`,
    );
    return false;
  }
  if (owner.orgId && !isOrgInScope(req.currentUser, owner.orgId)) {
    forbidden(res, '无权访问该组织的账号数据');
    return false;
  }
  return true;
}

const ACCOUNT_STATUS = ['active', 'frozen', 'closed'];
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** 业务错误统一以 HTTP 200 + success:false 返回 */
function fail(res, errorMessage, errorCode = '400') {
  res.send({ success: false, data: null, errorCode, errorMessage });
}

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const ACCOUNT_SELECT = `SELECT id, org_id, company_id, acct_name, acct_no, acct_bank,
  is_default, status, remarks, version, creator_id, created_at, updated_at
  FROM bank_accounts`;

function ownerColumnOf(orgId) {
  return orgId ? 'org_id' : 'company_id';
}

/** 解析归属类型：org（我方组织账号）/ company（客商账号） */
function parseOwner(body) {
  const ownerType = body.owner_type;
  const ownerId = parseId(body.owner_id);
  if (ownerType !== 'org' && ownerType !== 'company') {
    return { error: '归属类型不合法' };
  }
  if (!ownerId) {
    return { error: '归属ID不合法' };
  }
  return ownerType === 'org'
    ? { orgId: ownerId, companyId: null }
    : { orgId: null, companyId: ownerId };
}

function normalizeText(raw, { required = false, maxLength, label }) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    if (required) return { error: `请填写${label}` };
    return { value: null };
  }
  const str = String(raw).trim();
  if (maxLength && str.length > maxLength) {
    return { error: `${label}不能超过 ${maxLength} 个字符` };
  }
  return { value: str };
}

function mapDuplicateError(error) {
  if (error?.code !== 'ER_DUP_ENTRY') return null;
  const msg = String(error.sqlMessage || '');
  if (msg.includes('uk_acct_no')) return '该账号已存在';
  if (msg.includes('uk_bank_default_owner')) return '该归属下已存在默认账号';
  return '数据重复，请检查唯一字段';
}

function accountSnapshot(row) {
  return {
    id: row.id,
    org_id: row.org_id,
    company_id: row.company_id,
    acct_name: row.acct_name,
    acct_no: row.acct_no,
    acct_bank: row.acct_bank,
    is_default: row.is_default,
    status: row.status,
    remarks: row.remarks ?? null,
  };
}

function accountLabel(row) {
  return `${row.acct_name} ${row.acct_no}`.slice(0, 200);
}

function logModuleOf(row) {
  return row.org_id ? 'org' : 'company';
}

/** 账号列表 GET /api/bank-accounts?owner_type=org&owner_id=15 */
router.get('/', async (req, res) => {
  try {
    const owner = parseOwner({
      owner_type: req.query.owner_type,
      owner_id: req.query.owner_id,
    });
    if (owner.error) {
      fail(res, owner.error);
      return;
    }
    if (!(await ensureOwnerAccess(req, res, owner, 'view'))) return;
    const column = ownerColumnOf(owner.orgId);
    const ownerId = owner.orgId ?? owner.companyId;
    const rows = await query(
      `${ACCOUNT_SELECT} WHERE \`${column}\` = ? ORDER BY is_default DESC, id ASC`,
      [ownerId],
    );
    res.send({ success: true, data: rows });
  } catch (error) {
    console.error('[bank-accounts] list failed:', error);
    fail(res, '查询账号列表失败', '500');
  }
});

/** 新建账号 POST /api/bank-accounts */
router.post('/', async (req, res) => {
  const body = req.body ?? {};
  const owner = parseOwner(body);
  if (owner.error) {
    fail(res, owner.error);
    return;
  }
  if (!(await ensureOwnerAccess(req, res, owner, 'edit'))) return;
  const acctName = normalizeText(body.acct_name, {
    required: true,
    maxLength: 200,
    label: '账户名称',
  });
  if (acctName.error) {
    fail(res, acctName.error);
    return;
  }
  const acctNo = normalizeText(body.acct_no, {
    required: true,
    maxLength: 30,
    label: '账号',
  });
  if (acctNo.error) {
    fail(res, acctNo.error);
    return;
  }
  const acctBank = normalizeText(body.acct_bank, {
    required: true,
    maxLength: 200,
    label: '开户银行',
  });
  if (acctBank.error) {
    fail(res, acctBank.error);
    return;
  }
  const remarks = normalizeText(body.remarks, {
    maxLength: 500,
    label: '备注',
  });
  if (remarks.error) {
    fail(res, remarks.error);
    return;
  }
  const status =
    body.status === undefined || body.status === null || body.status === ''
      ? 'active'
      : String(body.status);
  if (!ACCOUNT_STATUS.includes(status)) {
    fail(res, '账户状态不合法');
    return;
  }
  const wantDefault = Boolean(body.is_default);
  if (wantDefault && status !== 'active') {
    fail(res, '只有正常状态的账号可设为默认');
    return;
  }

  const column = ownerColumnOf(owner.orgId);
  const ownerId = owner.orgId ?? owner.companyId;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const ownerTable = owner.orgId ? 'orgs' : 'company';
    const [ownerRows] = await conn.query(
      `SELECT id FROM \`${ownerTable}\` WHERE id = ? LIMIT 1`,
      [ownerId],
    );
    if (!ownerRows.length) {
      await conn.rollback();
      fail(res, owner.orgId ? '组织不存在' : '单位不存在', '404');
      return;
    }

    // 锁住该归属下现有账号
    const [existing] = await conn.query(
      `SELECT id, is_default FROM bank_accounts WHERE \`${column}\` = ? FOR UPDATE`,
      [ownerId],
    );
    // 第一个账号自动设为默认
    const isDefault = existing.length === 0 || wantDefault ? 1 : 0;
    if (isDefault && existing.length > 0) {
      // 切换默认：先取消该归属下原有默认账号
      await conn.query(
        `UPDATE bank_accounts SET is_default = 0, version = version + 1, updated_at = NOW()
         WHERE \`${column}\` = ? AND is_default = 1`,
        [ownerId],
      );
    }

    const [result] = await conn.query(
      `INSERT INTO bank_accounts
         (company_id, org_id, acct_name, acct_no, acct_bank, is_default, status, remarks, version, creator_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NOW(), NOW())`,
      [
        owner.companyId,
        owner.orgId,
        acctName.value,
        acctNo.value,
        acctBank.value,
        isDefault,
        status,
        remarks.value,
        req.currentUser.id,
      ],
    );
    const [createdRows] = await conn.query(
      `${ACCOUNT_SELECT} WHERE id = ? LIMIT 1`,
      [result.insertId],
    );
    const created = createdRows[0];
    await writeOpLog(conn, {
      orgId: owner.orgId ?? null,
      module: logModuleOf(created),
      recordId: created.id,
      recordLabel: accountLabel(created),
      action: 'create',
      operator: req.currentUser,
      changes: accountSnapshot(created),
    });
    await conn.commit();
    res.send({ success: true, data: created });
  } catch (error) {
    await conn.rollback().catch(() => {});
    const dupMessage = mapDuplicateError(error);
    if (dupMessage) {
      fail(res, dupMessage);
      return;
    }
    if (error?.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
      fail(res, '账号归属不合法');
      return;
    }
    console.error('[bank-accounts] create failed:', error);
    fail(res, '新建账号失败', '500');
  } finally {
    conn.release();
  }
});

/** 编辑账号 PUT /api/bank-accounts/:id（支持部分字段 + version 乐观锁） */
router.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '账号ID无效');
    return;
  }
  const body = req.body ?? {};
  const version = Number(body.version);
  if (!Number.isInteger(version) || version < 0) {
    fail(res, '缺少版本号');
    return;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT * FROM bank_accounts WHERE id = ? FOR UPDATE',
      [id],
    );
    const existing = rows[0];
    if (!existing) {
      await conn.rollback();
      fail(res, '账号不存在', '404');
      return;
    }
    if (
      !(await ensureOwnerAccess(
        req,
        res,
        { orgId: existing.org_id, companyId: existing.company_id },
        'edit',
      ))
    ) {
      await conn.rollback();
      return;
    }
    if (Number(existing.version) !== version) {
      await conn.rollback();
      fail(res, '数据已被其他操作修改，请刷新后重试', '409');
      return;
    }

    const updates = [];
    const params = [];
    const changes = {};
    let nextStatus = existing.status;

    const textFields = [
      { name: 'acct_name', label: '账户名称', maxLength: 200, required: true },
      { name: 'acct_no', label: '账号', maxLength: 30, required: true },
      { name: 'acct_bank', label: '开户银行', maxLength: 200, required: true },
      { name: 'remarks', label: '备注', maxLength: 500, required: false },
    ];
    for (const field of textFields) {
      if (!hasOwn(body, field.name)) continue;
      const result = normalizeText(body[field.name], field);
      if (result.error) {
        await conn.rollback();
        fail(res, result.error);
        return;
      }
      if ((existing[field.name] ?? null) !== (result.value ?? null)) {
        updates.push(`\`${field.name}\` = ?`);
        params.push(result.value);
        changes[field.name] = {
          before: existing[field.name] ?? null,
          after: result.value,
        };
      }
    }

    if (hasOwn(body, 'status')) {
      if (!ACCOUNT_STATUS.includes(body.status)) {
        await conn.rollback();
        fail(res, '账户状态不合法');
        return;
      }
      nextStatus = body.status;
      if (nextStatus !== existing.status) {
        updates.push('`status` = ?');
        params.push(nextStatus);
        changes.status = { before: existing.status, after: nextStatus };
      }
    }

    let nextDefault = Number(existing.is_default) === 1 ? 1 : 0;
    if (hasOwn(body, 'is_default')) {
      const wantDefault = Boolean(body.is_default);
      const curDefault = nextDefault === 1;
      if (!wantDefault && curDefault) {
        await conn.rollback();
        fail(res, '不能直接取消默认账号，请将其他账号设为默认');
        return;
      }
      if (wantDefault && !curDefault) {
        if (nextStatus !== 'active') {
          await conn.rollback();
          fail(res, '只有正常状态的账号可设为默认');
          return;
        }
        const ownerColumn = ownerColumnOf(existing.org_id);
        const ownerId = existing.org_id ?? existing.company_id;
        // 切换默认：先取消同归属下其它默认账号
        await conn.query(
          `UPDATE bank_accounts SET is_default = 0, version = version + 1, updated_at = NOW()
           WHERE \`${ownerColumn}\` = ? AND is_default = 1 AND id <> ?`,
          [ownerId, id],
        );
        nextDefault = 1;
        updates.push('`is_default` = ?');
        params.push(1);
        changes.is_default = { before: 0, after: 1 };
      }
    }

    if (nextDefault === 1 && nextStatus !== 'active') {
      await conn.rollback();
      fail(res, '默认账号不能冻结或销户，请先切换默认账号');
      return;
    }

    if (updates.length === 0) {
      const [currentRows] = await conn.query(
        `${ACCOUNT_SELECT} WHERE id = ? LIMIT 1`,
        [id],
      );
      await conn.rollback();
      res.send({ success: true, data: currentRows[0] });
      return;
    }

    const [result] = await conn.query(
      `UPDATE bank_accounts SET ${updates.join(', ')}, version = version + 1, updated_at = NOW()
       WHERE id = ? AND version = ?`,
      [...params, id, version],
    );
    if (result.affectedRows === 0) {
      await conn.rollback();
      fail(res, '数据已被其他操作修改，请刷新后重试', '409');
      return;
    }

    const [updatedRows] = await conn.query(
      `${ACCOUNT_SELECT} WHERE id = ? LIMIT 1`,
      [id],
    );
    const updated = updatedRows[0];
    await writeOpLog(conn, {
      orgId: updated.org_id ?? null,
      module: logModuleOf(updated),
      recordId: id,
      recordLabel: accountLabel(updated),
      action: 'update',
      operator: req.currentUser,
      changes,
    });
    await conn.commit();
    res.send({ success: true, data: updated });
  } catch (error) {
    await conn.rollback().catch(() => {});
    const dupMessage = mapDuplicateError(error);
    if (dupMessage) {
      fail(res, dupMessage);
      return;
    }
    if (error?.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
      fail(res, '账号归属不合法');
      return;
    }
    console.error('[bank-accounts] update failed:', error);
    fail(res, '更新账号失败', '500');
  } finally {
    conn.release();
  }
});

/** 删除账号 DELETE /api/bank-accounts/:id?version=x */
router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '账号ID无效');
    return;
  }
  const rawVersion = req.query.version;
  const version = rawVersion === undefined ? null : Number(rawVersion);
  if (version !== null && (!Number.isInteger(version) || version < 0)) {
    fail(res, '版本号不合法');
    return;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT * FROM bank_accounts WHERE id = ? FOR UPDATE',
      [id],
    );
    const existing = rows[0];
    if (!existing) {
      await conn.rollback();
      fail(res, '账号不存在', '404');
      return;
    }
    if (
      !(await ensureOwnerAccess(
        req,
        res,
        { orgId: existing.org_id, companyId: existing.company_id },
        'edit',
      ))
    ) {
      await conn.rollback();
      return;
    }
    if (version !== null && Number(existing.version) !== version) {
      await conn.rollback();
      fail(res, '数据已被其他操作修改，请刷新后重试', '409');
      return;
    }

    if (Number(existing.is_default) === 1) {
      const ownerColumn = ownerColumnOf(existing.org_id);
      const ownerId = existing.org_id ?? existing.company_id;
      const [[{ cnt }]] = await conn.query(
        `SELECT COUNT(*) AS cnt FROM bank_accounts WHERE \`${ownerColumn}\` = ?`,
        [ownerId],
      );
      if (Number(cnt) > 1) {
        await conn.rollback();
        fail(res, '默认账号不能删除，请先将其他账号设为默认');
        return;
      }
    }

    await writeOpLog(conn, {
      orgId: existing.org_id ?? null,
      module: logModuleOf(existing),
      recordId: existing.id,
      recordLabel: accountLabel(existing),
      action: 'delete',
      operator: req.currentUser,
      changes: accountSnapshot(existing),
    });

    const deleteSql =
      version === null
        ? 'DELETE FROM bank_accounts WHERE id = ?'
        : 'DELETE FROM bank_accounts WHERE id = ? AND version = ?';
    const [result] = await conn.query(
      deleteSql,
      version === null ? [id] : [id, version],
    );
    if (result.affectedRows === 0) {
      await conn.rollback();
      fail(res, '数据已被其他操作修改，请刷新后重试', '409');
      return;
    }
    await conn.commit();
    res.send({ success: true, data: {} });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[bank-accounts] delete failed:', error);
    fail(res, '删除账号失败', '500');
  } finally {
    conn.release();
  }
});

export default router;
