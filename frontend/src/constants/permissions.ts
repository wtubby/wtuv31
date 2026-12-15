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

export interface ModulePermission {
  moduleKey: string;
  canView: boolean;
  canEdit: boolean;
}
