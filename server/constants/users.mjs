/** 用户角色（与 users.role 枚举一致） */
export const ROLE_OPTIONS = [
  { value: 'admin', label: '管理员' },
  { value: 'finance', label: '财务' },
  { value: 'project_manager', label: '项目经理' },
  { value: 'leader', label: '领导' },
  { value: 'user', label: '普通用户' },
];
export const ROLE_VALUES = ROLE_OPTIONS.map((item) => item.value);

export const STATUS_VALUES = ['active', 'disabled'];
export const DATA_SCOPE_VALUES = ['self_org', 'all_orgs'];

/**
 * 业务功能模块（与左侧导航、user_permissions.module_key 一一对应）
 */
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
];
export const MODULE_KEYS = MODULES.map((item) => item.key);
