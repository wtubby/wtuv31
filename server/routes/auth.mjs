import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from '../constants/session.mjs';
import { MODULES } from '../constants/users.mjs';
import { query, queryOne } from '../db.mjs';
import { destroySession } from '../middleware/auth.mjs';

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
      canView: true,
      canEdit: true,
    }));
  }
  const rows = await query(
    'SELECT module_key, can_view, can_edit FROM user_permissions WHERE user_id = ?',
    [user.id],
  );
  const map = new Map(rows.map((row) => [row.module_key, row]));
  return MODULES.map((module) => {
    const row = map.get(module.key);
    const canEdit = Boolean(row?.can_edit);
    return {
      moduleKey: module.key,
      canView: Boolean(row?.can_view) || canEdit,
      canEdit,
    };
  });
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
    title: row.role,
    email: '',
    avatar: row.avatar
      ? `/api/account/avatar?v=${encodeURIComponent(String(row.version ?? 0))}`
      : '',
    signature: '',
    group: '',
    tags: [],
    notifyCount: 0,
    unreadCount: 0,
    country: '',
    phone: '',
    address: '',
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
  const userId = req.session?.userId;
  if (!userId) {
    res.status(401).send({
      success: false,
      data: { isLogin: false },
      errorCode: '401',
      errorMessage: '请先登录！',
    });
    return;
  }

  try {
    const user = await queryOne(
      `SELECT ${USER_COLUMNS} FROM users WHERE id = ? LIMIT 1`,
      [userId],
    );

    // 用户被删除或禁用时，直接作废当前会话
    if (user?.status !== 'active') {
      await destroySession(req, res);
      res.status(401).send({
        success: false,
        data: { isLogin: false },
        errorCode: '401',
        errorMessage: '账号不存在或已停用',
      });
      return;
    }

    // token_version 变更（改密/管理员重置密码）后，旧会话立即失效
    if (
      Number(req.session.tokenVersion ?? 0) !== Number(user.token_version ?? 0)
    ) {
      await destroySession(req, res);
      res.status(401).send({
        success: false,
        data: { isLogin: false },
        errorCode: '401',
        errorMessage: '登录状态已变更，请重新登录',
      });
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
router.post('/login/outLogin', (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      console.error('[logout] session destroy failed:', error);
    }
    res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
    res.send({ success: true, data: {} });
  });
});

export default router;
