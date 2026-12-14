export type UserRole =
  | 'admin'
  | 'finance'
  | 'project_manager'
  | 'leader'
  | 'user';

export type UserStatus = 'active' | 'disabled';

export type DataScope = 'self_org' | 'all_orgs';

export interface UserItem {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  status: UserStatus;
  org_id: number | null;
  org_name?: string | null;
  data_scope: DataScope;
  last_login_at: string | null;
  version: number;
  creator_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface RoleOption {
  value: UserRole;
  label: string;
}

export interface ModuleItem {
  key: string;
  label: string;
}

export interface OrgOption {
  value: number;
  label: string;
}

export interface UserMeta {
  roles: RoleOption[];
  modules: ModuleItem[];
  orgs: OrgOption[];
}

export interface PermissionItem {
  moduleKey: string;
  canView: boolean;
  canEdit: boolean;
}

export interface UserFormValues {
  username?: string;
  password?: string;
  full_name: string;
  role: UserRole;
  org_id?: number | null;
  data_scope: DataScope;
  status: UserStatus;
}

export interface UserQueryParams {
  current?: number;
  pageSize?: number;
  keyword?: string;
  role?: string;
  status?: string;
  org_id?: number;
}
