import { type ApiResult, request, uploadFormData } from './request';

interface OcrInvoiceResult {
  inv_no: string | null;
  inv_date: string | null;
  inv_amt: number | null;
  tax_rate: number | null;
  buyer_name: string | null;
  seller_name: string | null;
  remarks: string | null;
}

/** OCR 开关 GET /api/ocr/status（仅返回是否启用） */
export async function queryOcrStatus() {
  return request<ApiResult<{ enabled: boolean }>>('/api/ocr/status', {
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
  const json = await uploadFormData<OcrInvoiceResult>(
    '/api/ocr/invoice',
    formData,
    '发票识别失败',
  );
  return json.data;
}
