import { request, uploadFormData } from './request';

interface ChangePasswordPayload {
  oldPassword: string;
  newPassword: string;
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
  return uploadFormData<{ avatar: string }>('/api/account/avatar', formData);
}
