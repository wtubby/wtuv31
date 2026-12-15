import type {
  PermissionItem,
  UserFormValues,
  UserItem,
  UserMeta,
  UserQueryParams,
} from '@/pages/users/data';
import { request } from './request';

/** 用户列表 GET /api/users */
export async function queryUsers(params: UserQueryParams) {
  return request<{ success: boolean; data: UserItem[]; total: number }>(
    '/api/users',
    {
      method: 'GET',
      params,
    },
  );
}

/** 角色 / 模块 / 组织等下拉数据 GET /api/users/meta */
export async function queryUserMeta() {
  return request<{ success: boolean; data: UserMeta }>('/api/users/meta', {
    method: 'GET',
  });
}

/** 新建用户 POST /api/users */
export async function createUser(data: UserFormValues) {
  return request<{ success: boolean; data: UserItem }>('/api/users', {
    method: 'POST',
    data,
  });
}

/** 编辑用户 PUT /api/users/:id */
export async function updateUser(
  id: number,
  data: Partial<UserFormValues> & { version: number },
) {
  return request<{ success: boolean; data: UserItem }>(`/api/users/${id}`, {
    method: 'PUT',
    data,
  });
}

/** 删除用户 DELETE /api/users/:id */
export async function deleteUser(id: number, version: number) {
  return request<{ success: boolean; data: Record<string, never> }>(
    `/api/users/${id}`,
    {
      method: 'DELETE',
      params: { version },
    },
  );
}

/** 读取用户模块权限 GET /api/users/:id/permissions */
export async function queryUserPermissions(id: number) {
  return request<{
    success: boolean;
    data: { userId: number; permissions: PermissionItem[] };
  }>(`/api/users/${id}/permissions`, {
    method: 'GET',
  });
}

/** 保存用户模块权限 PUT /api/users/:id/permissions */
export async function updateUserPermissions(
  id: number,
  permissions: PermissionItem[],
) {
  return request<{
    success: boolean;
    data: { userId: number; permissions: PermissionItem[] };
  }>(`/api/users/${id}/permissions`, {
    method: 'PUT',
    data: { permissions },
  });
}
