import { notifyUnauthorized, request } from './request';

export type HostScope = 'MAIN' | 'SUB' | 'BOTH';

export interface FileTagItem {
  tag_key: string;
  tag_name: string;
  host_scope: HostScope;
  sort_no: number;
  is_active: number;
  description?: string | null;
}

export interface FileModuleItem {
  file_module: string;
  host_scope: HostScope;
  host_table: string;
  dir_suffix: string;
  description: string;
}

export interface FilesMeta {
  tags: FileTagItem[];
  modules: FileModuleItem[];
  permissions: {
    can_view: boolean;
    can_edit: boolean;
  };
  upload: {
    max_size_mb: number;
    allowed_ext: string[];
  };
}

export interface FileItem {
  id: number;
  org_id: number;
  file_module: string;
  file_tag: string | null;
  record_id: number | null;
  main_contract_id: number;
  sub_contract_id: number | null;
  orig_filename: string;
  size: number;
  file_type: string;
  file_path: string;
  version: number;
  creator_id: number;
  created_at: string;
  updated_at: string;
  tag_name?: string | null;
  tag_sort_no?: number | null;
  creator_name?: string | null;
  file_module_label?: string | null;
  main_contract_name?: string | null;
  sub_contract_name?: string | null;
}

export interface FileListQuery {
  main_contract_id?: number;
  sub_contract_id?: number;
  file_module?: string;
  record_id?: number;
  file_tag?: string;
  /** 关键字：文件名 / 关联合同名 */
  search?: string;
  /** 传入 current/pageSize 时后端启用分页 */
  current?: number;
  pageSize?: number;
}

export interface FileUpdatePayload {
  file_tag?: string | null;
  version: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  errorCode?: string;
  errorMessage?: string;
}

/** 资料类型与文件模块字典 GET /api/files/meta */
export async function queryFilesMeta() {
  return request<ApiResponse<FilesMeta>>('/api/files/meta', {
    method: 'GET',
  });
}

/** 文件列表 GET /api/files */
export async function queryFiles(params: FileListQuery) {
  return request<ApiResponse<FileItem[]> & { total?: number }>('/api/files', {
    method: 'GET',
    params,
  });
}

/** 修改资料类型 PATCH /api/files/:id */
export async function updateFile(id: number, data: FileUpdatePayload) {
  return request<ApiResponse<FileItem>>(`/api/files/${id}`, {
    method: 'PATCH',
    data,
  });
}

/** 删除文件 DELETE /api/files/:id?version=x */
export async function deleteFile(id: number, version: number) {
  return request<ApiResponse<Record<string, never>>>(`/api/files/${id}`, {
    method: 'DELETE',
    params: { version },
  });
}

/** 上传文件（multipart/form-data），使用 fetch 携带会话 Cookie */
export async function uploadFileRequest(formData: FormData) {
  const res = await fetch('/api/files/upload', {
    method: 'POST',
    body: formData,
    credentials: 'include',
  });
  if (res.status === 401) {
    notifyUnauthorized();
  }
  let json: ApiResponse<FileItem[]>;
  try {
    json = (await res.json()) as ApiResponse<FileItem[]>;
  } catch {
    throw new Error(`上传失败（HTTP ${res.status}）`);
  }
  if (!res.ok || !json.success) {
    throw new Error(json.errorMessage || `上传失败（HTTP ${res.status}）`);
  }
  return json;
}

/** 携带会话 Cookie 获取二进制内容；若后端返回 JSON 业务错误则抛出 errorMessage */
export async function fetchFileBlob(url: string): Promise<Blob> {
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
  });
  if (res.status === 401) {
    notifyUnauthorized();
  }
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || contentType.includes('application/json')) {
    let message = `请求失败（HTTP ${res.status}）`;
    try {
      const json = (await res.json()) as Partial<ApiResponse<unknown>>;
      if (json?.errorMessage) message = json.errorMessage;
    } catch {
      // ignore parse error
    }
    throw new Error(message);
  }
  return res.blob();
}

/** 触发浏览器保存 Blob */
export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'download';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 鉴权获取预览内容 */
export async function fetchPreviewBlob(id: number) {
  return fetchFileBlob(`/api/files/${id}/preview`);
}

/** 鉴权下载并保存文件 */
export async function downloadFile(id: number, filename: string) {
  const blob = await fetchFileBlob(`/api/files/${id}/download`);
  triggerBlobDownload(blob, filename);
}

/** 鉴权一键打包下载 ZIP */
export async function downloadArchive(
  mainContractId: number,
  subContractId?: number | null,
  filename = '资料归档.zip',
) {
  const search = new URLSearchParams();
  search.set('main_contract_id', String(mainContractId));
  if (subContractId !== undefined && subContractId !== null) {
    search.set('sub_contract_id', String(subContractId));
  }
  const blob = await fetchFileBlob(`/api/files/archive?${search.toString()}`);
  triggerBlobDownload(blob, filename);
}
