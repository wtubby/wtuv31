import { notifyUnauthorized, request } from './request';

export interface ChangePasswordPayload {
  oldPassword: string;
  newPassword: string;
}

interface UploadAvatarResponse {
  success: boolean;
  data: { avatar: string };
  errorCode?: string;
  errorMessage?: string;
}

/** 修改当前用户密码 PUT /api/account/password */
export async function updatePassword(data: ChangePasswordPayload) {
  return request<{ success: boolean; data: Record<string, never> }>(
    '/api/account/password',
    {
      method: 'PUT',
      data,
    },
  );
}

/** 上传当前用户头像 POST /api/account/avatar（multipart/form-data，使用 fetch 携带会话 Cookie） */
export async function uploadAvatar(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/account/avatar', {
    method: 'POST',
    body: formData,
    credentials: 'include',
  });
  if (res.status === 401) {
    notifyUnauthorized();
  }
  let json: UploadAvatarResponse;
  try {
    json = (await res.json()) as UploadAvatarResponse;
  } catch {
    throw new Error(`上传失败（HTTP ${res.status}）`);
  }
  if (!res.ok || !json.success) {
    throw new Error(json.errorMessage || `上传失败（HTTP ${res.status}）`);
  }
  return json;
}
