import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  DATA_SCOPE_VALUES,
  MODULE_KEYS,
  MODULES,
  ROLE_OPTIONS,
  ROLE_VALUES,
  STATUS_VALUES,
} from '../constants/users.mjs';
import { pool, query, queryOne } from '../db.mjs';
import { requireAdmin, requireAuth } from '../middleware/auth.mjs';
import { escapeLikeKeyword } from '../utils/normalize.mjs';
import { writeOpLog } from '../utils/opLog.mjs';

const router = Router();

// 用户管理仅管理员可用
router.use(requireAuth, requireAdmin);

const USER_SELECT = `SELECT u.id, u.username, u.full_name, u.role, u.status, u.org_id, u.data_scope,
  u.last_login_at, u.version, u.creator_id, u.created_at, u.updated_at, o.name AS org_name
  FROM users u LEFT JOIN orgs o ON o.id = u.org_id`;

const hasOwn = (obj, key) => Object.hasOwn(obj, key);

/** 业务错误统一以 HTTP 200 + success:false 返回，前端 errorThrower 弹 errorMessage */
function fail(res, errorMessage, errorCode = '400') {
  res.send({ success: false, data: null, errorCode, errorMessage });
}

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** 组织 ID 规范化：空表示 null；非法返回 NaN */
function normalizeOrgId(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : Number.NaN;
}

async function findUserById(conn, id) {
  const [rows] = await conn.query(`${USER_SELECT} WHERE u.id = ? LIMIT 1`, [
    id,
  ]);
  return rows[0];
}

/** 写入 op_logs 的用户快照（不含密码） */
function userSnapshot(user) {
  return {
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    role: user.role,
    status: user.status,
    org_id: user.org_id,
    data_scope: user.data_scope,
  };
}

/** 全量读取用户模块权限（补齐 13 个模块，未配置的视为无权限） */
async function readPermissions(conn, userId) {
  const [rows] = await conn.query(
    'SELECT module_key, can_view, can_edit FROM user_permissions WHERE user_id = ?',
    [userId],
  );
  const map = new Map(rows.map((row) => [row.module_key, row]));
  return MODULES.map((module) => {
    const row = map.get(module.key);
    return {
      moduleKey: module.key,
      canView: Boolean(row?.can_view),
      canEdit: Boolean(row?.can_edit),
    };
  });
}

/** 列表 GET /api/users */
router.get('/', async (req, res) => {
  try {
    const current = Math.max(Number.parseInt(req.query.current, 10) || 1, 1);
    const pageSize = Math.min(
      Math.max(Number.parseInt(req.query.pageSize, 10) || 10, 1),
      100,
    );
    const { keyword, role, status, org_id: rawOrgId } = req.query;

    const where = [];
    const params = [];
    if (keyword) {
      where.push('(u.username LIKE ? OR u.full_name LIKE ?)');
      const kw = escapeLikeKeyword(keyword);
      params.push(kw, kw);
    }
    if (role) {
      where.push('u.role = ?');
      params.push(String(role));
    }
    if (status) {
      where.push('u.status = ?');
      params.push(String(status));
    }
    if (rawOrgId !== undefined && rawOrgId !== '') {
      const orgId = Number(rawOrgId);
      if (Number.isInteger(orgId) && orgId > 0) {
        where.push('u.org_id = ?');
        params.push(orgId);
      }
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = await queryOne(
      `SELECT COUNT(*) AS total FROM users u ${whereSql}`,
      params,
    );
    const rows = await query(
      `${USER_SELECT} ${whereSql} ORDER BY u.id ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, (current - 1) * pageSize],
    );

    res.send({
      success: true,
      data: rows,
      total: Number(countRow?.total ?? 0),
    });
  } catch (error) {
    console.error('[users] list failed:', error);
    fail(res, '查询用户列表失败', '500');
  }
});

/** 下拉/枚举数据 GET /api/users/meta */
router.get('/meta', async (_req, res) => {
  try {
    const orgs = await query(
      'SELECT id AS value, name AS label FROM orgs WHERE is_active = 1 ORDER BY id ASC',
    );
    res.send({
      success: true,
      data: {
        roles: ROLE_OPTIONS,
        modules: MODULES,
        orgs,
      },
    });
  } catch (error) {
    console.error('[users] meta failed:', error);
    fail(res, '获取基础数据失败', '500');
  }
});

/** 新建用户 POST /api/users */
router.post('/', async (req, res) => {
  const body = req.body ?? {};
  const username =
    typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const fullName =
    typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const role = typeof body.role === 'string' ? body.role : 'user';
  const status = typeof body.status === 'string' ? body.status : 'active';
  const dataScope =
    typeof body.data_scope === 'string' ? body.data_scope : 'self_org';
  const orgId = normalizeOrgId(body.org_id);

  if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(username)) {
    fail(res, '用户名需为 3-50 位字母、数字、下划线、点或短横线');
    return;
  }
  if (password.length < 6 || password.length > 50) {
    fail(res, '密码长度需为 6-50 位');
    return;
  }
  if (!fullName || fullName.length > 50) {
    fail(res, '请输入真实姓名（不超过 50 字）');
    return;
  }
  if (!ROLE_VALUES.includes(role)) {
    fail(res, '角色不合法');
    return;
  }
  if (!STATUS_VALUES.includes(status)) {
    fail(res, '状态不合法');
    return;
  }
  if (!DATA_SCOPE_VALUES.includes(dataScope)) {
    fail(res, '数据范围不合法');
    return;
  }
  if (Number.isNaN(orgId)) {
    fail(res, '所属组织不合法');
    return;
  }

  const conn = await pool.getConnection();
  try {
    if (orgId !== null) {
      const [orgRows] = await conn.query(
        'SELECT id FROM orgs WHERE id = ? LIMIT 1',
        [orgId],
      );
      if (!orgRows.length) {
        fail(res, '所选组织不存在');
        return;
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await conn.beginTransaction();
    try {
      const [result] = await conn.query(
        `INSERT INTO users
           (username, password, role, full_name, status, org_id, data_scope, version, creator_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, NOW(), NOW())`,
        [
          username,
          passwordHash,
          role,
          fullName,
          status,
          orgId,
          dataScope,
          req.currentUser.id,
        ],
      );
      const created = await findUserById(conn, result.insertId);
      await writeOpLog(conn, {
        module: 'user',
        recordId: created.id,
        recordLabel: created.username,
        action: 'create',
        operator: req.currentUser,
        changes: userSnapshot(created),
      });
      await conn.commit();
      res.send({ success: true, data: created });
    } catch (error) {
      await conn.rollback();
      if (error.code === 'ER_DUP_ENTRY') {
        fail(res, '用户名已存在');
        return;
      }
      throw error;
    }
  } catch (error) {
    console.error('[users] create failed:', error);
    fail(res, '创建用户失败', '500');
  } finally {
    conn.release();
  }
});

/** 编辑用户 PUT /api/users/:id（支持部分字段更新 + version 乐观锁） */
router.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '用户ID无效');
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
      'SELECT id, username, full_name, role, status, org_id, data_scope, version FROM users WHERE id = ? FOR UPDATE',
      [id],
    );
    const existing = rows[0];
    if (!existing) {
      await conn.rollback();
      fail(res, '用户不存在', '404');
      return;
    }
    if (Number(existing.version) !== version) {
      await conn.rollback();
      fail(res, '数据已被其他操作修改，请刷新后重试', '409');
      return;
    }

    const updates = [];
    const values = [];
    const changes = {};

    if (hasOwn(body, 'full_name')) {
      const fullName =
        typeof body.full_name === 'string' ? body.full_name.trim() : '';
      if (!fullName || fullName.length > 50) {
        await conn.rollback();
        fail(res, '请输入真实姓名（不超过 50 字）');
        return;
      }
      if (fullName !== existing.full_name) {
        updates.push('full_name = ?');
        values.push(fullName);
        changes.full_name = { from: existing.full_name, to: fullName };
      }
    }

    let nextRole = existing.role;
    if (hasOwn(body, 'role')) {
      if (!ROLE_VALUES.includes(body.role)) {
        await conn.rollback();
        fail(res, '角色不合法');
        return;
      }
      nextRole = body.role;
      if (nextRole !== existing.role) {
        updates.push('role = ?');
        values.push(nextRole);
        changes.role = { from: existing.role, to: nextRole };
      }
    }

    let nextStatus = existing.status;
    if (hasOwn(body, 'status')) {
      if (!STATUS_VALUES.includes(body.status)) {
        await conn.rollback();
        fail(res, '状态不合法');
        return;
      }
      nextStatus = body.status;
      if (nextStatus !== existing.status) {
        updates.push('status = ?');
        values.push(nextStatus);
        changes.status = { from: existing.status, to: nextStatus };
      }
    }

    if (hasOwn(body, 'data_scope')) {
      if (!DATA_SCOPE_VALUES.includes(body.data_scope)) {
        await conn.rollback();
        fail(res, '数据范围不合法');
        return;
      }
      if (body.data_scope !== existing.data_scope) {
        updates.push('data_scope = ?');
        values.push(body.data_scope);
        changes.data_scope = {
          from: existing.data_scope,
          to: body.data_scope,
        };
      }
    }

    if (hasOwn(body, 'org_id')) {
      const orgId = normalizeOrgId(body.org_id);
      if (Number.isNaN(orgId)) {
        await conn.rollback();
        fail(res, '所属组织不合法');
        return;
      }
      if (orgId !== null) {
        const [orgRows] = await conn.query(
          'SELECT id FROM orgs WHERE id = ? LIMIT 1',
          [orgId],
        );
        if (!orgRows.length) {
          await conn.rollback();
          fail(res, '所选组织不存在');
          return;
        }
      }
      if (orgId !== existing.org_id) {
        updates.push('org_id = ?');
        values.push(orgId);
        changes.org_id = { from: existing.org_id, to: orgId };
      }
    }

    if (
      hasOwn(body, 'password') &&
      body.password !== null &&
      body.password !== undefined &&
      body.password !== ''
    ) {
      const password = String(body.password);
      if (password.length < 6 || password.length > 50) {
        await conn.rollback();
        fail(res, '密码长度需为 6-50 位');
        return;
      }
      const passwordHash = await bcrypt.hash(password, 10);
      updates.push('password = ?', 'token_version = token_version + 1');
      values.push(passwordHash);
      // 管理员重置密码：仅保留脱敏审计，不落明文与 hash
      changes.password = { from: '***', to: '已重置' };
    }

    // 安全保护：不能禁用自己；系统至少保留一个启用的管理员
    if (existing.id === req.currentUser.id && nextStatus === 'disabled') {
      await conn.rollback();
      fail(res, '不能禁用当前登录账号');
      return;
    }
    if (
      existing.role === 'admin' &&
      (nextRole !== 'admin' || nextStatus !== 'active')
    ) {
      const [[{ cnt }]] = await conn.query(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND status = 'active' AND id <> ?",
        [id],
      );
      if (Number(cnt) === 0) {
        await conn.rollback();
        fail(res, '系统至少保留一个启用的管理员');
        return;
      }
    }

    if (updates.length === 0) {
      const current = await findUserById(conn, id);
      await conn.rollback();
      res.send({ success: true, data: current });
      return;
    }

    const [result] = await conn.query(
      `UPDATE users SET ${updates.join(', ')}, version = version + 1, updated_at = NOW() WHERE id = ? AND version = ?`,
      [...values, id, version],
    );
    if (result.affectedRows === 0) {
      await conn.rollback();
      fail(res, '数据已被其他操作修改，请刷新后重试', '409');
      return;
    }

    const updated = await findUserById(conn, id);
    await writeOpLog(conn, {
      module: 'user',
      recordId: id,
      recordLabel: updatingLabel(existing, updated),
      action: 'update',
      operator: req.currentUser,
      changes,
    });
    await conn.commit();
    res.send({ success: true, data: updated });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[users] update failed:', error);
    fail(res, '更新用户失败', '500');
  } finally {
    conn.release();
  }
});

function updatingLabel(existing, updated) {
  return updated?.username || existing?.username || null;
}

/** 删除用户 DELETE /api/users/:id?version=x */
router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '用户ID无效');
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
      'SELECT id, username, full_name, role, status, org_id, data_scope, version FROM users WHERE id = ? FOR UPDATE',
      [id],
    );
    const existing = rows[0];
    if (!existing) {
      await conn.rollback();
      fail(res, '用户不存在', '404');
      return;
    }
    if (existing.id === req.currentUser.id) {
      await conn.rollback();
      fail(res, '不能删除当前登录账号');
      return;
    }
    if (existing.role === 'admin' && existing.status === 'active') {
      const [[{ cnt }]] = await conn.query(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND status = 'active' AND id <> ?",
        [id],
      );
      if (Number(cnt) === 0) {
        await conn.rollback();
        fail(res, '系统至少保留一个启用的管理员');
        return;
      }
    }
    const [[{ createdCount }]] = await conn.query(
      'SELECT COUNT(*) AS createdCount FROM users WHERE creator_id = ?',
      [id],
    );
    if (Number(createdCount) > 0) {
      await conn.rollback();
      fail(res, '该用户是其他账号的创建人，无法删除，请改为禁用');
      return;
    }

    await writeOpLog(conn, {
      module: 'user',
      recordId: existing.id,
      recordLabel: existing.username,
      action: 'delete',
      operator: req.currentUser,
      changes: userSnapshot(existing),
    });

    const deleteSql =
      version === null
        ? 'DELETE FROM users WHERE id = ?'
        : 'DELETE FROM users WHERE id = ? AND version = ?';
    const deleteParams = version === null ? [id] : [id, version];
    try {
      const [result] = await conn.query(deleteSql, deleteParams);
      if (result.affectedRows === 0) {
        await conn.rollback();
        fail(res, '数据已被其他操作修改，请刷新后重试', '409');
        return;
      }
    } catch (error) {
      if (error.code === 'ER_ROW_IS_REFERENCED_2') {
        await conn.rollback();
        fail(res, '该用户已被业务数据引用，无法删除，请改为禁用');
        return;
      }
      throw error;
    }

    await conn.commit();
    res.send({ success: true, data: {} });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[users] delete failed:', error);
    fail(res, '删除用户失败', '500');
  } finally {
    conn.release();
  }
});

/** 读取用户模块权限 GET /api/users/:id/permissions */
router.get('/:id/permissions', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '用户ID无效');
    return;
  }
  try {
    const user = await queryOne(
      'SELECT id, username FROM users WHERE id = ? LIMIT 1',
      [id],
    );
    if (!user) {
      fail(res, '用户不存在', '404');
      return;
    }
    const permissions = await readPermissions(pool, id);
    res.send({ success: true, data: { userId: id, permissions } });
  } catch (error) {
    console.error('[users] get permissions failed:', error);
    fail(res, '查询用户权限失败', '500');
  }
});

/** 保存用户模块权限 PUT /api/users/:id/permissions */
router.put('/:id/permissions', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    fail(res, '用户ID无效');
    return;
  }
  const { permissions } = req.body ?? {};
  if (!Array.isArray(permissions)) {
    fail(res, '权限数据格式不正确');
    return;
  }

  const incoming = new Map();
  for (const item of permissions) {
    if (!item || !MODULE_KEYS.includes(item.moduleKey)) {
      fail(res, `模块标识不合法：${item?.moduleKey ?? ''}`);
      return;
    }
    const canEdit = Boolean(item.canEdit);
    // 可编辑隐含可查看
    incoming.set(item.moduleKey, {
      canView: Boolean(item.canView) || canEdit,
      canEdit,
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT id, username, role FROM users WHERE id = ? FOR UPDATE',
      [id],
    );
    const user = rows[0];
    if (!user) {
      await conn.rollback();
      fail(res, '用户不存在', '404');
      return;
    }

    const [existingRows] = await conn.query(
      'SELECT id, module_key, can_view, can_edit FROM user_permissions WHERE user_id = ?',
      [id],
    );
    const existingMap = new Map(
      existingRows.map((row) => [row.module_key, row]),
    );

    const before = await readPermissions(conn, id);
    const beforeMap = new Map(before.map((item) => [item.moduleKey, item]));
    const after = [];
    const permissionDiff = {};

    for (const module of MODULES) {
      const next = incoming.get(module.key) ?? {
        canView: false,
        canEdit: false,
      };
      after.push({
        moduleKey: module.key,
        canView: next.canView,
        canEdit: next.canEdit,
      });
      const prev = beforeMap.get(module.key) ?? {
        canView: false,
        canEdit: false,
      };
      if (prev.canView !== next.canView || prev.canEdit !== next.canEdit) {
        permissionDiff[module.key] = {
          from: {
            can_view: Boolean(prev.canView),
            can_edit: Boolean(prev.canEdit),
          },
          to: {
            can_view: Boolean(next.canView),
            can_edit: Boolean(next.canEdit),
          },
        };
      }
      const existing = existingMap.get(module.key);
      const nextView = next.canView ? 1 : 0;
      const nextEdit = next.canEdit ? 1 : 0;

      if (existing) {
        if (
          Number(existing.can_view) !== nextView ||
          Number(existing.can_edit) !== nextEdit
        ) {
          await conn.query(
            'UPDATE user_permissions SET can_view = ?, can_edit = ?, version = version + 1, updated_at = NOW() WHERE id = ?',
            [nextView, nextEdit, existing.id],
          );
        }
      } else if (nextView || nextEdit) {
        await conn.query(
          `INSERT INTO user_permissions
             (user_id, module_key, can_view, can_edit, version, creator_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, 0, ?, NOW(), NOW())`,
          [id, module.key, nextView, nextEdit, req.currentUser.id],
        );
      }
    }

    if (Object.keys(permissionDiff).length > 0) {
      await writeOpLog(conn, {
        module: 'user',
        recordId: id,
        recordLabel: user.username,
        action: 'update',
        operator: req.currentUser,
        changes: { permissions: permissionDiff },
      });
    }
    await conn.commit();
    res.send({ success: true, data: { userId: id, permissions: after } });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[users] save permissions failed:', error);
    fail(res, '保存用户权限失败', '500');
  } finally {
    conn.release();
  }
});

export default router;
