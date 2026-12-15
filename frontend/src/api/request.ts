import type { App } from 'antd';
import type { AxiosRequestConfig } from 'axios';
import axios from 'axios';

export interface FeedbackApis {
  message: ReturnType<typeof App.useApp>['message'];
  notification: ReturnType<typeof App.useApp>['notification'];
}

let feedbackApis: FeedbackApis | null = null;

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

function showMessage(text: string, type: 'error' | 'warning' = 'error') {
  if (!feedbackApis) {
    if (typeof console !== 'undefined') {
      console.error('[request]', text);
    }
    return;
  }
  if (type === 'warning') {
    feedbackApis.message.warning(text);
  } else {
    feedbackApis.message.error(text);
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
    return body as T;
  } catch (error) {
    if (error instanceof BizError) {
      throw error;
    }

    const axiosError = axios.isAxiosError(error) ? error : null;
    const response = axiosError?.response;
    if (response) {
      if (response.status === 401) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('wtu:unauthorized'));
        }
        if (!skipErrorHandler) {
          showMessage('登录已失效，请重新登录');
        }
      } else if (!skipErrorHandler) {
        const serverMessage = (
          response.data as Partial<ResponseStructure> | undefined
        )?.errorMessage;
        showMessage(serverMessage || `Response status:${response.status}`);
      }
    } else if (!skipErrorHandler) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        showMessage('网络不可用，请检查网络连接后重试。');
      } else if (axiosError?.request) {
        showMessage('None response! Please retry.');
      } else {
        showMessage('Request error, please retry.');
      }
    }
    throw error;
  }
}

export default request;
