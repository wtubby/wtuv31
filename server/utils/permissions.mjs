import { MODULES } from '../constants/users.mjs';
import { queryOne } from '../db.mjs';

export const MODULE_LABELS = new Map(
  MODULES.map((item) => [item.key, item.label]),
);

export function isAdmin(user) {
  return user?.role === 'admin';
}

/** 管理员 / 全局权限项 */
export function fullPermission() {
  return { canView: true, canEdit: true };
}

/** 把 user_permissions 行归一为 { canView, canEdit }（有编辑权限视为也可查看） */
export function normalizeModulePermission(row) {
  const canEdit = Boolean(row?.can_edit);
  return {
    canView: Boolean(row?.can_view) || canEdit,
    canEdit,
  };
}

/** 将 user_permissions 查询结果补齐为 13 个模块的权限数组（未配置视为无权限） */
export function buildModulePermissions(rows = []) {
  const map = new Map(rows.map((row) => [row.module_key, row]));
  return MODULES.map((module) => ({
    moduleKey: module.key,
    ...normalizeModulePermission(map.get(module.key)),
  }));
}

/** 统一返回 403 业务错误（HTTP 403 + 标准信封） */
export function forbidden(res, errorMessage) {
  res.status(403).send({
    success: false,
    data: null,
    errorCode: '403',
    errorMessage,
  });
}

/** 用户模块权限：admin 全权，其余用户查 user_permissions */
export async function getModulePermissions(user, moduleKey) {
  if (!user) {
    return { canView: false, canEdit: false };
  }
  if (isAdmin(user)) {
    return fullPermission();
  }
  const row = await queryOne(
    `SELECT can_view, can_edit FROM user_permissions
     WHERE user_id = ? AND module_key = ? LIMIT 1`,
    [user.id, moduleKey],
  );
  return normalizeModulePermission(row);
}

/**
 * 模块权限中间件：
 * - adminOnly=true：仅管理员
 * - 其余按请求方法区分查看（GET/HEAD/OPTIONS）与编辑（写操作）
 */
export function requireModulePermission(moduleKey, options = {}) {
  const { adminOnly = false } = options;
  return async (req, res, next) => {
    try {
      const user = req.currentUser;
      if (!user) {
        res.status(401).send({
          success: false,
          data: null,
          errorCode: '401',
          errorMessage: '请先登录！',
        });
        return;
      }
      if (adminOnly) {
        if (!isAdmin(user)) {
          forbidden(res, '仅管理员可执行此操作');
          return;
        }
        req.modulePermissions = fullPermission();
        next();
        return;
      }
      const action = ['GET', 'HEAD', 'OPTIONS'].includes(
        String(req.method).toUpperCase(),
      )
        ? 'view'
        : 'edit';
      const perms = await getModulePermissions(user, moduleKey);
      const allowed = action === 'view' ? perms.canView : perms.canEdit;
      if (!allowed) {
        const label = MODULE_LABELS.get(moduleKey) || moduleKey;
        forbidden(
          res,
          `没有「${label}」的${action === 'view' ? '查看' : '编辑'}权限`,
        );
        return;
      }
      req.modulePermissions = perms;
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * 数据范围：admin 或 all_orgs 不限制；self_org 只能访问本组织；
 * 未分配组织返回 -1（不可见任何组织数据）。
 */
export function visibleOrgId(user) {
  if (isAdmin(user)) return null;
  if (user?.data_scope === 'all_orgs') return null;
  return user?.org_id ?? -1;
}

export function isOrgInScope(user, orgId) {
  const scope = visibleOrgId(user);
  if (scope === null) return true;
  if (orgId === null || orgId === undefined) return false;
  return Number(orgId) === scope;
}
