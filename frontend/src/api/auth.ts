import type { ModulePermission } from '@/constants/permissions';
import { request } from './request';

export interface LoginParams {
  username: string;
  password: string;
  type?: string;
}

export interface LoginResult {
  status: 'ok' | 'error';
  type?: string;
  currentAuthority?: string;
}

/** 当前用户（与旧 /api/currentUser 返回结构保持兼容） */
export interface CurrentUser {
  name: string;
  userid: string;
  access: string;
  title?: string;
  email?: string;
  avatar?: string;
  /** 当前用户各业务模块权限（后端 /api/currentUser 下发） */
  permissions?: ModulePermission[];
  [key: string]: unknown;
}

/** 登录 POST /api/login/account */
export async function loginAccount(data: LoginParams) {
  return request<LoginResult>('/api/login/account', {
    method: 'POST',
    data,
    skipErrorHandler: true,
  });
}

/** 当前用户 GET /api/currentUser */
export async function queryCurrentUser() {
  return request<{ success: boolean; data: CurrentUser }>('/api/currentUser', {
    method: 'GET',
    skipErrorHandler: true,
  });
}

/** 退出登录 POST /api/login/outLogin */
export async function logoutAccount() {
  return request<{ success: boolean; data: Record<string, never> }>(
    '/api/login/outLogin',
    { method: 'POST' },
  );
}
