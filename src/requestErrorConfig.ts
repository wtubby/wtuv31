import type { RequestOptions } from '@@/plugin-request/request';
import type { RequestConfig } from '@umijs/max';

import {
  type App,
  message as staticMessage,
  notification as staticNotification,
} from 'antd';

type FeedbackApis = Pick<
  ReturnType<typeof App.useApp>,
  'message' | 'notification'
>;

let feedbackApis: FeedbackApis | null = null;

/**
 * 由 App 内的桥接组件注入 message/notification 实例，
 * 让请求错误提示能够消费 ConfigProvider 上下文（主题、locale 等）。
 * 未注入时（如测试或 App 挂载前）回退到静态 API。
 */
export function setFeedbackApis(apis: FeedbackApis) {
  feedbackApis = apis;
}

const getMessage = () => feedbackApis?.message ?? staticMessage;
const getNotification = () => feedbackApis?.notification ?? staticNotification;

// 错误处理方案： 错误类型
enum ErrorShowType {
  SILENT = 0,
  WARN_MESSAGE = 1,
  ERROR_MESSAGE = 2,
  NOTIFICATION = 3,
  REDIRECT = 9,
}
// 与后端约定的响应数据格式
interface ResponseStructure {
  success: boolean;
  data: unknown;
  errorCode?: number;
  errorMessage?: string;
  showType?: ErrorShowType;
}

/**
 * @name 错误处理
 * pro 自带的错误处理， 可以在这里做自己的改动
 * @doc https://umijs.org/docs/max/request#配置
 */
export const errorConfig: RequestConfig = {
  // 错误处理： umi@3 的错误处理方案。
  errorConfig: {
    // 错误抛出
    errorThrower: (res) => {
      const { success, data, errorCode, errorMessage, showType } =
        res as unknown as ResponseStructure;
      if (!success) {
        const error: any = new Error(errorMessage);
        error.name = 'BizError';
        error.info = { errorCode, errorMessage, showType, data };
        throw error; // 抛出自制的错误
      }
    },
    // 错误接收及处理
    errorHandler: (error: any, opts: any) => {
      if (opts?.skipErrorHandler) throw error;
      // 我们的 errorThrower 抛出的错误。
      if (error.name === 'BizError') {
        const errorInfo: ResponseStructure | undefined = error.info;
        if (errorInfo) {
          const { errorMessage, errorCode } = errorInfo;
          switch (errorInfo.showType) {
            case ErrorShowType.SILENT:
              // do nothing
              break;
            case ErrorShowType.WARN_MESSAGE:
              getMessage().warning(errorMessage);
              break;
            case ErrorShowType.ERROR_MESSAGE:
              getMessage().error(errorMessage);
              break;
            case ErrorShowType.NOTIFICATION:
              getNotification().open({
                title: errorCode,
                description: errorMessage,
              });
              break;
            case ErrorShowType.REDIRECT:
              window.location.href = '/user/login';
              break;
            default:
              getMessage().error(errorMessage);
          }
        }
      } else if (error.response) {
        // Axios 的错误
        // 请求成功发出且服务器也响应了状态码，但状态代码超出了 2xx 的范围
        getMessage().error(`Response status:${error.response.status}`);
      } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
        getMessage().error('网络不可用，请检查网络连接后重试。');
      } else if (error.request) {
        getMessage().error('None response! Please retry.');
      } else {
        getMessage().error('Request error, please retry.');
      }
    },
  },

  // 请求拦截器
  requestInterceptors: [
    (config: RequestOptions) => {
      // 拦截请求配置，进行个性化处理。
      // 示例：为请求附加 token（按需启用）
      // const token = localStorage.getItem('token');
      // if (token) {
      //   config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
      // }
      return config;
    },
  ],

  // 响应拦截器
  responseInterceptors: [],
};
