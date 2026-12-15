import { request } from './request';

export interface SettingItem {
  id: number;
  version: number;
  setting_key: string;
  setting_value?: string | null;
  value_type: string;
  label?: string | null;
  description?: string | null;
  is_public: number;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface SettingQueryParams {
  current?: number;
  pageSize?: number;
  keyword?: string;
}

/** 系统设置列表 GET /api/system */
export async function querySettings(params: SettingQueryParams = {}) {
  return request<{ success: boolean; data: SettingItem[]; total: number }>(
    '/api/system',
    {
      method: 'GET',
      params: { current: 1, pageSize: 100, ...params },
    },
  );
}

/** 更新单条设置项 PUT /api/system/:id（局部字段 + 乐观锁 version） */
export async function updateSetting(
  id: number,
  data: { setting_value?: string | null; version: number },
) {
  return request<{ success: boolean; data: SettingItem }>(`/api/system/${id}`, {
    method: 'PUT',
    data,
  });
}

export interface PublicSettings {
  system_name: string | null;
  system_logo: string | null;
}

/** 公开系统基础信息 GET /api/app-settings/public（登录前后均可读） */
export async function queryPublicSettings() {
  return request<{ success: boolean; data: PublicSettings }>(
    '/api/app-settings/public',
    {
      method: 'GET',
      skipErrorHandler: true,
    },
  );
}
