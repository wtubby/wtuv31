import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { MODULES } from '../constants/users.mjs';
import { query, queryOne } from '../db.mjs';
import { destroySession, validateSession } from '../middleware/auth.mjs';
import {
  buildModulePermissions,
  fullPermission,
} from '../utils/permissions.mjs';

const router = Router();

/** 防会话固定：登录换发新的 session，避免复用未认证时的旧 ID */
function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

/** 读取用户模块权限（管理员默认全部可见/可编辑，其余查 user_permissions） */
async function loadUserPermissions(user) {
  if (user.role === 'admin') {
    return MODULES.map((module) => ({
      moduleKey: module.key,
      ...fullPermission(),
    }));
  }
  const rows = await query(
    'SELECT module_key, can_view, can_edit FROM user_permissions WHERE user_id = ?',
    [user.id],
  );
  return buildModulePermissions(rows);
}

/** users 表中可安全下发给前端的字段 */
const USER_COLUMNS = [
  'id',
  'username',
  'role',
  'full_name',
  'avatar',
  'status',
  'org_id',
  'data_scope',
  'last_login_at',
  'token_version',
  'version',
].join(', ');

/** 把 users 行转换成前端 API.CurrentUser 结构 */
function toCurrentUser(row) {
  return {
    name: row.full_name || row.username,
    userid: String(row.id),
    access: row.role,
    avatar: row.avatar
      ? `/api/account/avatar?v=${encodeURIComponent(String(row.version ?? 0))}`
      : '',
  };
}

/** 登录 POST /api/login/account */
router.post('/login/account', async (req, res) => {
  const { username, password, type } = req.body ?? {};
  try {
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      !username ||
      !password
    ) {
      res.send({
        status: 'error',
        type,
        currentAuthority: 'guest',
      });
      return;
    }

    const user = await queryOne(
      `SELECT ${USER_COLUMNS}, password FROM users WHERE username = ? LIMIT 1`,
      [username],
    );

    const passwordMatched =
      user && (await bcrypt.compare(password, user.password));

    if (user?.status !== 'active' || !passwordMatched) {
      res.send({
        status: 'error',
        type,
        currentAuthority: 'guest',
      });
      return;
    }

    await regenerateSession(req);
    req.session.userId = user.id;
    req.session.tokenVersion = Number(user.token_version ?? 0);
    req.session.loginAt = Date.now();
    await query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [
      user.id,
    ]);

    res.send({
      status: 'ok',
      type,
      currentAuthority: user.role,
    });
  } catch (error) {
    console.error('[login] failed:', error);
    res.status(500).send({
      status: 'error',
      type,
      currentAuthority: 'guest',
    });
  }
});

/** 当前用户 GET /api/currentUser */
router.get('/currentUser', async (req, res) => {
  try {
    const user = await validateSession(req, res, USER_COLUMNS);
    if (!user) {
      return;
    }

    const permissions = await loadUserPermissions(user);
    res.send({
      success: true,
      data: { ...toCurrentUser(user), permissions },
    });
  } catch (error) {
    console.error('[currentUser] failed:', error);
    res.status(500).send({
      success: false,
      data: null,
      errorCode: '500',
      errorMessage: '读取当前用户失败',
    });
  }
});

/** 退出登录 POST /api/login/outLogin */
router.post('/login/outLogin', async (req, res) => {
  await destroySession(req, res);
  res.send({ success: true, data: {} });
});

export default router;
