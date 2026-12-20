import { query } from '../db.mjs';

const TOKEN_URL = 'https://aip.baidubce.com/oauth/2.0/token';
const VAT_INVOICE_URL = 'https://aip.baidubce.com/rest/2.0/ocr/v1/vat_invoice';

const IMAGE_EXT_SET = new Set(['jpg', 'jpeg', 'png', 'bmp']);
export const OCR_EXT_SET = new Set(['jpg', 'jpeg', 'png', 'bmp', 'pdf', 'ofd']);

/** OCR 业务错误（统一信封由路由层输出） */
export function ocrError(message, errorCode = 'OCR_FAILED', httpStatus = 200) {
  const error = new Error(message);
  error.isBiz = true;
  error.errorCode = errorCode;
  error.httpStatus = httpStatus;
  return error;
}

/** 读取 sys_settings 中的 OCR 开关与凭据 */
export async function loadOcrSettings() {
  const rows = await query(
    `SELECT setting_key, setting_value FROM sys_settings
     WHERE setting_key IN ('is_ocr_enabled', 'ocr_api_key', 'ocr_secret_key')`,
  );
  const map = new Map(
    rows.map((row) => [row.setting_key, row.setting_value ?? null]),
  );
  const flag = String(map.get('is_ocr_enabled') ?? '').toLowerCase();
  const apiKey = String(map.get('ocr_api_key') ?? '').trim();
  const secretKey = String(map.get('ocr_secret_key') ?? '').trim();
  const enabled =
    (flag === 'true' || flag === '1') && Boolean(apiKey) && Boolean(secretKey);
  return { enabled, apiKey, secretKey };
}

/** access_token 内存缓存：key 为 apiKey:secretKey，设置变更后自动失效 */
const tokenCache = new Map();

async function fetchJson(url, options, timeoutMs = 15000) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    throw ocrError('发票识别服务返回异常，请稍后重试', 'OCR_FAILED', 200);
  }
  if (!res.ok && !json) {
    throw ocrError(`发票识别服务请求失败（HTTP ${res.status}）`);
  }
  return json;
}

async function getAccessToken(
  apiKey,
  secretKey,
  { forceRefresh = false } = {},
) {
  const cacheKey = `${apiKey}:${secretKey}`;
  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.token;
  }
  const url = `${TOKEN_URL}?grant_type=client_credentials&client_id=${encodeURIComponent(apiKey)}&client_secret=${encodeURIComponent(secretKey)}`;
  const json = await fetchJson(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: '{}',
  });
  if (!json?.access_token) {
    const msg = json?.error_description || json?.error || '获取识别令牌失败';
    throw ocrError(
      `发票识别鉴权失败：${msg}，请检查识别 API Key / Secret Key 配置`,
    );
  }
  const expiresIn = Number(json.expires_in) || 2592000;
  // 提前 5 分钟刷新，避免边界过期
  const expiresAt = Date.now() + Math.max(expiresIn - 300, 60) * 1000;
  tokenCache.set(cacheKey, { token: json.access_token, expiresAt });
  return json.access_token;
}

function clearAccessToken(apiKey, secretKey) {
  tokenCache.delete(`${apiKey}:${secretKey}`);
}

const OCR_ERROR_MESSAGES = {
  17: '今日发票识别调用量已达限额，请明天再试或联系管理员',
  18: '发票识别请求过于频繁，请稍后重试',
  19: '发票识别调用总量已达限额',
  100: '发票识别参数错误',
  110: '发票识别令牌无效，请检查 API Key 配置',
  111: '发票识别令牌已过期，请重试',
  216200: '发票图片为空，请重新选择文件',
  216201: '发票图片格式错误，请上传 jpg/png/bmp 图片、PDF 或 OFD',
  216202: '发票图片大小不符合要求',
  216203: '发票图片尺寸不符合要求（最短边不小于 15px，最长边不超过 4096px）',
  216630: '发票识别失败，请确认上传的是有效的增值税发票',
  282000: '发票识别服务内部错误，请稍后重试',
  282003: '发票识别缺少必要参数',
  282810: '发票图片质量太差，无法识别',
};

function mapOcrError(json) {
  const code = Number(json?.error_code);
  const known = OCR_ERROR_MESSAGES[code];
  if (known) return ocrError(known, `OCR_${code}`);
  const msg = json?.error_msg ? `：${json.error_msg}` : '';
  return ocrError(`发票识别失败（错误码 ${json?.error_code ?? '未知'}${msg}）`);
}

async function callVatInvoice(token, field, bodyText) {
  return fetchJson(
    `${VAT_INVOICE_URL}?access_token=${encodeURIComponent(token)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: bodyText,
    },
    25000,
  );
}

function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function parseAmount(raw) {
  const text = cleanText(raw).replace(/[,，¥￥\s]/g, '');
  if (!text) return null;
  const num = Number(text);
  return Number.isFinite(num) ? num : null;
}

function parseInvoiceDate(raw) {
  const text = cleanText(raw);
  if (!text) return null;
  const cn = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})/);
  if (cn) {
    return `${cn[1]}-${cn[2].padStart(2, '0')}-${cn[3].padStart(2, '0')}`;
  }
  const sep = text.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (sep) {
    return `${sep[1]}-${sep[2].padStart(2, '0')}-${sep[3].padStart(2, '0')}`;
  }
  return null;
}

/** 解析税率：单一税率直接取；多行不同税率用 税额/金额 推算 */
function parseTaxRate(words) {
  const rates = new Set();
  const list = Array.isArray(words.CommodityTaxRate)
    ? words.CommodityTaxRate
    : [];
  for (const item of list) {
    const text = cleanText(item?.word);
    if (!text) continue;
    const matched = text.match(/(\d+(?:\.\d+)?)\s*%/);
    if (matched) {
      rates.add(Number(matched[1]));
    } else if (/免税|不征税/.test(text)) {
      rates.add(0);
    }
  }
  if (rates.size === 1) {
    return Array.from(rates)[0];
  }
  const totalAmount = parseAmount(words.TotalAmount);
  const totalTax = parseAmount(words.TotalTax);
  if (
    totalAmount !== null &&
    totalAmount > 0 &&
    totalTax !== null &&
    Number.isFinite(totalTax)
  ) {
    const rate = Number(((totalTax / totalAmount) * 100).toFixed(2));
    if (Number.isFinite(rate)) return rate;
  }
  if (rates.size > 0) {
    return Array.from(rates)[0];
  }
  return null;
}

/** 将百度 words_result 标准化为表单字段（仅返回有值的字段由前端覆盖） */
export function normalizeVatInvoice(words = {}) {
  const invNo = cleanText(words.InvoiceNum) || cleanText(words.InvoiceNumDigit);
  const invDate = parseInvoiceDate(words.InvoiceDate);
  let invAmt = parseAmount(words.AmountInFiguers);
  if (invAmt === null) {
    const totalAmount = parseAmount(words.TotalAmount);
    const totalTax = parseAmount(words.TotalTax);
    if (totalAmount !== null) {
      invAmt = Number((totalAmount + (totalTax ?? 0)).toFixed(2));
    }
  }
  const data = {
    inv_no: invNo || null,
    inv_date: invDate,
    inv_amt: invAmt,
    tax_rate: parseTaxRate(words),
    buyer_name: cleanText(words.PurchaserName) || null,
    seller_name: cleanText(words.SellerName) || null,
    remarks: cleanText(words.Remarks) || null,
  };
  return data;
}

/** 调用百度智能云增值税发票识别并返回标准化字段 */
export async function recognizeInvoice({ buffer, ext }) {
  const settings = await loadOcrSettings();
  if (!settings.enabled) {
    throw ocrError(
      '发票识别未开启，请先在系统设置中启用并配置识别凭据',
      'OCR_DISABLED',
    );
  }
  const lowerExt = String(ext || '').toLowerCase();
  if (!OCR_EXT_SET.has(lowerExt)) {
    throw ocrError('仅支持 jpg/jpeg/png/bmp 图片、PDF 或 OFD 发票文件');
  }
  let field = 'image';
  if (lowerExt === 'pdf') {
    field = 'pdf_file';
  } else if (lowerExt === 'ofd') {
    field = 'ofd_file';
  } else if (!IMAGE_EXT_SET.has(lowerExt)) {
    throw ocrError('仅支持 jpg/jpeg/png/bmp 图片、PDF 或 OFD 发票文件');
  }

  const base64 = buffer.toString('base64');
  const form = new URLSearchParams();
  form.set(field, base64);
  const bodyText = form.toString();
  if (bodyText.length > 8 * 1024 * 1024) {
    throw ocrError(
      '文件过大，发票识别要求 base64 编码并 urlencode 后不超过 8MB',
    );
  }

  let token = await getAccessToken(settings.apiKey, settings.secretKey);
  let json = await callVatInvoice(token, field, bodyText);
  if (Number(json?.error_code) === 110 || Number(json?.error_code) === 111) {
    clearAccessToken(settings.apiKey, settings.secretKey);
    token = await getAccessToken(settings.apiKey, settings.secretKey, {
      forceRefresh: true,
    });
    json = await callVatInvoice(token, field, bodyText);
  }
  if (json?.error_code) {
    throw mapOcrError(json);
  }
  const words = json?.words_result ?? {};
  return normalizeVatInvoice(words);
}
