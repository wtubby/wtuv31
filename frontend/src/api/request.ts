import type { App } from 'antd';
import type { AxiosRequestConfig } from 'axios';
import axios from 'axios';

export interface FeedbackApis {
  message: ReturnType<typeof App.useApp>['message'];
  notification: ReturnType<typeof App.useApp>['notification'];
}

let feedbackApis: FeedbackApis | null = null;

/** 登录失效提示的全局去重标记，避免并发 401 弹出多条相同提示 */
let unauthorizedNotified = false;

/** 登录成功后（或任意请求成功）复位去重标记，供测试与重新登录时调用 */
export function resetUnauthorizedNotice() {
  unauthorizedNotified = false;
}

function shouldNotifyUnauthorized(): boolean {
  if (typeof window === 'undefined') return false;
  // 已在登录页时静默处理，仅保留事件广播
  if (window.location.pathname === '/login') return false;
  if (unauthorizedNotified) return false;
  unauthorizedNotified = true;
  return true;
}

function dispatchUnauthorized() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('wtu:unauthorized'));
  }
}

/**
 * 广播登录失效事件并按去重规则弹出提示。
 * 供绕过 request 的 fetch 直连请求（上传/预览/OCR 等）在 HTTP 401 时复用。
 */
export function notifyUnauthorized() {
  dispatchUnauthorized();
  if (shouldNotifyUnauthorized()) {
    showMessage('登录已失效，请重新登录', 'error', 'auth-unauthorized');
  }
}

/**
 * 由 App 内的桥接组件注入 message/notification 实例，
 * 让请求错误提示能够消费 ConfigProvider 上下文（主题、locale 等）。
 */
export function setFeedbackApis(apis: FeedbackApis | null) {
  feedbackApis = apis;
}

export enum ErrorShowType {
  SILENT = 0,
  WARN_MESSAGE = 1,
  ERROR_MESSAGE = 2,
  NOTIFICATION = 3,
  REDIRECT = 9,
}

export interface ResponseStructure {
  success: boolean;
  data: unknown;
  errorCode?: string | number;
  errorMessage?: string;
  showType?: ErrorShowType;
}

export class BizError extends Error {
  errorCode?: string | number;
  errorMessage?: string;
  showType?: ErrorShowType;
  info: {
    errorCode?: string | number;
    errorMessage?: string;
    showType?: ErrorShowType;
    data: unknown;
  };

  constructor(payload: ResponseStructure) {
    super(payload.errorMessage || '请求失败');
    this.name = 'BizError';
    this.errorCode = payload.errorCode;
    this.errorMessage = payload.errorMessage;
    this.showType = payload.showType;
    this.info = {
      errorCode: payload.errorCode,
      errorMessage: payload.errorMessage,
      showType: payload.showType,
      data: payload.data,
    };
  }
}

function showBizError(error: BizError) {
  const { errorMessage, errorCode, showType } = error.info;
  const text = errorMessage || '请求失败';
  switch (showType) {
    case ErrorShowType.SILENT:
      break;
    case ErrorShowType.WARN_MESSAGE:
      feedbackApis?.message.warning(text);
      break;
    case ErrorShowType.ERROR_MESSAGE:
      feedbackApis?.message.error(text);
      break;
    case ErrorShowType.NOTIFICATION:
      feedbackApis?.notification.open({
        title: errorCode ?? '提示',
        description: text,
      });
      break;
    case ErrorShowType.REDIRECT:
      window.location.href = '/login';
      break;
    default:
      feedbackApis?.message.error(text);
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

export interface RequestOptions {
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

function isEnvelope(value: unknown): value is ResponseStructure {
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
        showBizError(error);
      }
      throw error;
    }
    // 请求成功说明会话有效，允许下次登录失效重新提示
    unauthorizedNotified = false;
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
      } else if (!skipErrorHandler) {
        const serverMessage = (
          response.data as Partial<ResponseStructure> | undefined
        )?.errorMessage;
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

export default request;
