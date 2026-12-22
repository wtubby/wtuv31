import type { App } from 'antd';
import type { AxiosRequestConfig } from 'axios';
import axios from 'axios';

export interface FeedbackApis {
  message: ReturnType<typeof App.useApp>['message'];
}

let feedbackApis: FeedbackApis | null = null;

/** 登录失效去重标记：事件广播与错误提示各最多一次，避免并发 401 重复处理 */
let unauthorizedBroadcasted = false;
let unauthorizedNotified = false;

/** 显式复位登录失效去重标记（登录成功 / 刷新用户信息成功后调用） */
export function resetUnauthorizedNotice() {
  unauthorizedBroadcasted = false;
  unauthorizedNotified = false;
}

/** 广播登录失效事件（一次失效周期只广播一次，由 AuthProvider 清理登录态） */
function dispatchUnauthorized() {
  if (typeof window === 'undefined' || unauthorizedBroadcasted) return;
  unauthorizedBroadcasted = true;
  window.dispatchEvent(new CustomEvent('wtu:unauthorized'));
}

/** 广播权限变更事件（由 AuthProvider 节流刷新当前用户权限） */
function dispatchForbidden() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('wtu:forbidden'));
}

/**
 * 广播登录失效事件并按去重规则弹出提示。
 * 供绕过 request 的 fetch 直连请求（上传/预览/OCR 等）在 HTTP 401 时复用。
 */
export function notifyUnauthorized() {
  dispatchUnauthorized();
  if (typeof window === 'undefined') return;
  // 已在登录页时静默处理，仅保留事件广播
  if (window.location.pathname === '/login') return;
  if (unauthorizedNotified) return;
  unauthorizedNotified = true;
  showMessage('登录已失效，请重新登录', 'error', 'auth-unauthorized');
}

/** 统一处理直连 fetch 的登录失效 / 权限变更响应（上传、预览、OCR 等） */
export function checkAuthResponse(res: Response) {
  if (res.status === 401) {
    notifyUnauthorized();
  } else if (res.status === 403) {
    dispatchForbidden();
  }
}

/**
 * 由 App 内的桥接组件注入 message 实例，
 * 让请求错误提示能够消费 ConfigProvider 上下文（主题、locale 等）。
 */
export function setFeedbackApis(apis: FeedbackApis | null) {
  feedbackApis = apis;
}

/** 后端统一响应信封 */
export interface ApiResult<T = unknown> {
  success: boolean;
  data: T;
  errorCode?: string | number;
  errorMessage?: string;
}

export class BizError extends Error {
  errorCode?: string | number;
  errorMessage?: string;

  constructor(payload: ApiResult) {
    super(payload.errorMessage || '请求失败');
    this.name = 'BizError';
    this.errorCode = payload.errorCode;
    this.errorMessage = payload.errorMessage;
  }
}

function getHttpStatusMessage(status: number): string {
  if (status === 403) return '当前账号没有执行此操作的权限';
  if (status === 404) return '请求的数据不存在或已被删除';
  if (status === 409) return '数据已被他人修改，请刷新后重试';
  if (status === 422) return '提交的内容不符合要求，请检查后重试';
  if (status === 429) return '操作过于频繁，请稍后重试';
  if (status >= 500) return '服务暂时不可用，请稍后重试';
  return `请求失败（HTTP ${status}），请稍后重试`;
}

function showMessage(
  text: string,
  type: 'error' | 'warning' = 'error',
  key?: string,
) {
  if (!feedbackApis) {
    if (typeof console !== 'undefined') {
      console.error('[request]', text);
    }
    return;
  }
  const content = key ? { content: text, key } : text;
  if (type === 'warning') {
    feedbackApis.message.warning(content);
  } else {
    feedbackApis.message.error(content);
  }
}

interface RequestOptions {
  method?: string;
  params?: Record<string, any>;
  data?: unknown;
  headers?: Record<string, string>;
  skipErrorHandler?: boolean;
  responseType?: AxiosRequestConfig['responseType'];
}

export const http = axios.create({
  withCredentials: true,
  timeout: 60000,
});

function isEnvelope(value: unknown): value is ApiResult {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    typeof (value as { success?: unknown }).success === 'boolean'
  );
}

/**
 * 统一请求函数，保持与旧 Umi request 一致的调用方式：
 * request<T>(url, { method, params, data, skipErrorHandler })
 * - 业务失败：{ success: false, errorCode, errorMessage } 抛出 BizError 并统一提示
 * - HTTP 401：广播 wtu:unauthorized 事件，由 AuthProvider 清理登录态
 * - 403（HTTP 或业务 errorCode）：广播 wtu:forbidden 事件，由 AuthProvider 刷新权限
 */
export async function request<T = unknown>(
  url: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    params,
    data,
    headers,
    skipErrorHandler = false,
    responseType,
  } = options;

  try {
    const response = await http.request<unknown>({
      url,
      method,
      params,
      data,
      headers,
      responseType,
    });
    const body = response.data;
    if (isEnvelope(body) && body.success === false) {
      const error = new BizError(body);
      if (!skipErrorHandler) {
        showMessage(error.errorMessage || '请求失败');
      }
      if (String(body.errorCode) === '403') {
        dispatchForbidden();
      }
      throw error;
    }
    return body as T;
  } catch (error) {
    if (error instanceof BizError) {
      throw error;
    }

    const axiosError = axios.isAxiosError(error) ? error : null;
    const response = axiosError?.response;
    if (response) {
      if (response.status === 401) {
        if (skipErrorHandler) {
          dispatchUnauthorized();
        } else {
          notifyUnauthorized();
        }
      } else if (response.status === 403) {
        dispatchForbidden();
        if (!skipErrorHandler) {
          const serverMessage = (
            response.data as Partial<ApiResult> | undefined
          )?.errorMessage;
          showMessage(serverMessage || getHttpStatusMessage(response.status));
        }
      } else if (!skipErrorHandler) {
        const serverMessage = (response.data as Partial<ApiResult> | undefined)
          ?.errorMessage;
        showMessage(serverMessage || getHttpStatusMessage(response.status));
      }
    } else if (!skipErrorHandler) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        showMessage('网络不可用，请检查网络连接后重试');
      } else if (axiosError?.code === 'ECONNABORTED') {
        showMessage('请求超时，请检查网络后重试');
      } else if (axiosError?.request) {
        showMessage('无法连接服务器，请检查网络或服务状态后重试');
      } else {
        showMessage('请求发生异常，请稍后重试');
      }
    }
    throw error;
  }
}

/**
 * 以 multipart 表单直连上传（携带会话 Cookie），统一解析业务信封并校验成功。
 * 供头像、文件、业务附件、OCR 识别等绕过 axios 的上传接口复用。
 */
export async function uploadFormData<T>(
  url: string,
  formData: FormData,
  fallbackMessage = '上传失败',
): Promise<ApiResult<T>> {
  const res = await fetch(url, {
    method: 'POST',
    body: formData,
    credentials: 'include',
  });
  checkAuthResponse(res);
  let json: ApiResult<T>;
  try {
    json = (await res.json()) as ApiResult<T>;
  } catch {
    throw new Error(`${fallbackMessage}（HTTP ${res.status}）`);
  }
  if (!res.ok || !json.success) {
    throw new Error(
      json.errorMessage || `${fallbackMessage}（HTTP ${res.status}）`,
    );
  }
  return json;
}
