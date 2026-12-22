import { notifyUnauthorized, request } from './request';

export interface OcrInvoiceResult {
  inv_no: string | null;
  inv_date: string | null;
  inv_amt: number | null;
  tax_rate: number | null;
  buyer_name: string | null;
  seller_name: string | null;
  remarks: string | null;
}

interface OcrApiResponse<T> {
  success: boolean;
  data: T;
  errorCode?: string;
  errorMessage?: string;
}

/** OCR 开关 GET /api/ocr/status（仅返回是否启用） */
export async function queryOcrStatus() {
  return request<OcrApiResponse<{ enabled: boolean }>>('/api/ocr/status', {
    method: 'GET',
    skipErrorHandler: true,
  });
}

/** 发票识别 POST /api/ocr/invoice（multipart: file + biz） */
export async function recognizeInvoiceOcr(
  file: File,
  biz: 'in' | 'out',
): Promise<OcrInvoiceResult> {
  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('biz', biz);
  const res = await fetch('/api/ocr/invoice', {
    method: 'POST',
    body: formData,
    credentials: 'include',
  });
  if (res.status === 401) {
    notifyUnauthorized();
  }
  let json: OcrApiResponse<OcrInvoiceResult>;
  try {
    json = (await res.json()) as OcrApiResponse<OcrInvoiceResult>;
  } catch {
    throw new Error(`发票识别失败（HTTP ${res.status}）`);
  }
  if (!res.ok || !json.success) {
    throw new Error(json.errorMessage || `发票识别失败（HTTP ${res.status}）`);
  }
  return json.data;
}
