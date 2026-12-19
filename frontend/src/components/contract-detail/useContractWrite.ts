import type { App } from 'antd';
import { useCallback } from 'react';
import { BizError, request } from '@/api/request';

type MessageApi = ReturnType<typeof App.useApp>['message'];

export interface ContractWriteOptions {
  method?: 'POST' | 'PUT' | 'DELETE';
  data?: unknown;
  successText?: string;
}

/**
 * 合同详情写操作封装：
 * - 统一 skipErrorHandler，避免 409 同时弹 error 与 warning
 * - 409（HTTP 200 + errorCode='409'）提示「数据已被其他操作修改」并触发刷新
 * - 其他业务错误展示后端 errorMessage
 */
export function useContractWrite(message: MessageApi, onChanged: () => void) {
  return useCallback(
    async (url: string, options: ContractWriteOptions = {}) => {
      try {
        await request(url, {
          method: options.method ?? 'PUT',
          data: options.data,
          skipErrorHandler: true,
        });
        if (options.successText) message.success(options.successText);
        onChanged();
        return true;
      } catch (error) {
        if (error instanceof BizError && String(error.errorCode) === '409') {
          message.warning('数据已被其他操作修改，已自动刷新');
          onChanged();
        } else {
          message.error(error instanceof Error ? error.message : '操作失败');
        }
        return false;
      }
    },
    [message, onChanged],
  );
}
