/** 业务功能模块，与数据库 user_permissions.module_key 一一对应 */
export const MODULES = [
  { key: 'main', label: '总包合同' },
  { key: 'sub', label: '分包合同' },
  { key: 'receive', label: '收款管理' },
  { key: 'pay', label: '付款管理' },
  { key: 'in', label: '进项发票' },
  { key: 'out', label: '销项发票' },
  { key: 'bond', label: '担保管理' },
  { key: 'company', label: '单位管理' },
  { key: 'org', label: '组织管理' },
  { key: 'user', label: '用户管理' },
  { key: 'system', label: '系统管理' },
  { key: 'file', label: '文件管理' },
  { key: 'log', label: '日志设置' },
] as const;

export type ModuleKey = (typeof MODULES)[number]['key'];

export const MODULE_KEYS: string[] = MODULES.map((item) => item.key);

/** 仅管理员可访问的模块（与后端 adminOnly 保持一致） */
export const ADMIN_ONLY_MODULE_KEYS = ['user', 'system', 'log'] as const;
const ADMIN_ONLY_MODULE_SET = new Set<string>(ADMIN_ONLY_MODULE_KEYS);

export interface ModulePermission {
  moduleKey: string;
  canView: boolean;
  canEdit: boolean;
}

export interface ModuleAccessContext {
  role: string | null | undefined;
  permissions: ModulePermission[] | null | undefined;
}

/** 判断当前用户是否能访问指定业务模块 */
export function resolveModuleAccess(
  ctx: ModuleAccessContext,
  moduleKey: string,
): boolean {
  if (!ctx.role) return false;
  if (ctx.role === 'admin') return true;
  if (ADMIN_ONLY_MODULE_SET.has(moduleKey)) return false;
  if (!ctx.permissions) return false;
  return ctx.permissions.some(
    (item) => item.moduleKey === moduleKey && (item.canView || item.canEdit),
  );
}

/** 判断当前用户是否能编辑指定业务模块（按 can_edit 控制写操作按钮可见性） */
export function resolveModuleEdit(
  ctx: ModuleAccessContext,
  moduleKey: string,
): boolean {
  if (!ctx.role) return false;
  if (ctx.role === 'admin') return true;
  if (ADMIN_ONLY_MODULE_SET.has(moduleKey)) return false;
  if (!ctx.permissions) return false;
  return ctx.permissions.some(
    (item) => item.moduleKey === moduleKey && item.canEdit,
  );
}
