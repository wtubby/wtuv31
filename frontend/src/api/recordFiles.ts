import { fetchFileBlob, triggerBlobDownload } from './files';
import { type ApiResult, request, uploadFormData } from './request';

/** 业务单据类型（与后端 record-files 的 biz 一致） */
export type RecordBiz =
  | 'main'
  | 'sub'
  | 'receive'
  | 'pay'
  | 'in'
  | 'out'
  | 'bond';

export interface RecordFileItem {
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
  version: number;
  created_at: string;
  updated_at?: string;
  tag_name?: string | null;
  creator_name?: string | null;
}

interface RecordFilesMeta {
  upload: {
    max_size_mb: number;
    allowed_ext: string[];
  };
}

interface RecordFileUpdatePayload {
  file_tag?: string | null;
  version: number;
}

/** 记录附件列表 GET /api/record-files?biz=&record_id= */
export async function queryRecordFiles(biz: RecordBiz, recordId: number) {
  return request<ApiResult<RecordFileItem[]>>('/api/record-files', {
    method: 'GET',
    params: { biz, record_id: recordId },
  });
}

/** 上传设置 GET /api/record-files/meta */
export async function queryRecordFilesMeta() {
  return request<ApiResult<RecordFilesMeta>>('/api/record-files/meta', {
    method: 'GET',
  });
}

/** 上传记录附件（multipart/form-data），携带会话 Cookie */
export async function uploadRecordFile(
  biz: RecordBiz,
  recordId: number,
  file: File,
) {
  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('biz', biz);
  formData.append('record_id', String(recordId));
  return uploadFormData<RecordFileItem[]>('/api/record-files/upload', formData);
}

/** 修改资料类型 PATCH /api/record-files/:id */
export async function updateRecordFile(
  id: number,
  data: RecordFileUpdatePayload,
) {
  return request<ApiResult<RecordFileItem>>(`/api/record-files/${id}`, {
    method: 'PATCH',
    data,
  });
}

/** 删除附件 DELETE /api/record-files/:id?version=x */
export async function deleteRecordFile(id: number, version: number) {
  return request<ApiResult<Record<string, never>>>(`/api/record-files/${id}`, {
    method: 'DELETE',
    params: { version },
  });
}

/** 鉴权获取附件预览 Blob */
export async function fetchRecordFilePreview(id: number) {
  return fetchFileBlob(`/api/record-files/${id}/preview`);
}

/** 鉴权下载附件并保存 */
export async function downloadRecordFile(id: number, filename: string) {
  const blob = await fetchFileBlob(`/api/record-files/${id}/download`);
  triggerBlobDownload(blob, filename);
}
