import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedbackApis } from './request';
import {
  BizError,
  ErrorShowType,
  http,
  request,
  setFeedbackApis,
} from './request';

const message = {
  error: vi.fn(),
  warning: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  loading: vi.fn(),
  open: vi.fn(),
  destroy: vi.fn(),
};

const notification = {
  open: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  destroy: vi.fn(),
};

describe('api/request', () => {
  let requestSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    setFeedbackApis({
      message,
      notification,
    } as unknown as FeedbackApis);
    requestSpy = vi.spyOn(http, 'request');
  });

  afterEach(() => {
    requestSpy.mockRestore();
    setFeedbackApis(null);
  });

  it('成功响应直接返回响应体', async () => {
    requestSpy.mockResolvedValue({
      data: { success: true, data: { id: 1 } },
    } as never);

    const res = await request<{ success: boolean; data: { id: number } }>(
      '/api/main',
      { method: 'GET', params: { current: 1, pageSize: 10 } },
    );

    expect(res.data.id).toBe(1);
    expect(message.error).not.toHaveBeenCalled();
    expect(requestSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/main',
        method: 'GET',
        params: { current: 1, pageSize: 10 },
      }),
    );
  });

  it('业务失败抛出 BizError 并统一提示 errorMessage', async () => {
    requestSpy.mockResolvedValue({
      data: {
        success: false,
        data: null,
        errorCode: '409',
        errorMessage: '数据已被其他操作修改，请刷新后重试',
      },
    } as never);

    await expect(
      request('/api/main/1', { method: 'PUT' }),
    ).rejects.toBeInstanceOf(BizError);
    expect(message.error).toHaveBeenCalledWith(
      '数据已被其他操作修改，请刷新后重试',
    );
  });

  it('skipErrorHandler 时业务失败不弹提示', async () => {
    requestSpy.mockResolvedValue({
      data: {
        success: false,
        data: null,
        errorCode: '400',
        errorMessage: '静默错误',
      },
    } as never);

    await expect(
      request('/api/currentUser', { skipErrorHandler: true }),
    ).rejects.toBeInstanceOf(BizError);
    expect(message.error).not.toHaveBeenCalled();
  });

  it('showType=NOTIFICATION 时使用 notification.open 展示', async () => {
    requestSpy.mockResolvedValue({
      data: {
        success: false,
        data: null,
        errorCode: '500',
        errorMessage: '服务异常',
        showType: ErrorShowType.NOTIFICATION,
      },
    } as never);

    await expect(request('/api/main')).rejects.toBeInstanceOf(BizError);
    expect(notification.open).toHaveBeenCalledWith({
      title: '500',
      description: '服务异常',
    });
  });

  it('HTTP 401 广播 wtu:unauthorized 并提示重新登录', async () => {
    const unauthorizedSpy = vi.fn();
    window.addEventListener('wtu:unauthorized', unauthorizedSpy);

    const axiosError = Object.assign(new Error('Unauthorized'), {
      isAxiosError: true,
      response: { status: 401, data: {} },
      config: {},
      toJSON: () => ({}),
    });
    expect(axios.isAxiosError(axiosError)).toBe(true);
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(unauthorizedSpy).toHaveBeenCalledTimes(1);
    expect(message.error).toHaveBeenCalledWith('登录已失效，请重新登录');

    window.removeEventListener('wtu:unauthorized', unauthorizedSpy);
  });

  it('HTTP 500 优先提示服务端 errorMessage', async () => {
    const axiosError = Object.assign(new Error('Server Error'), {
      isAxiosError: true,
      response: { status: 500, data: { errorMessage: '数据库连接失败' } },
      config: {},
      toJSON: () => ({}),
    });
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(message.error).toHaveBeenCalledWith('数据库连接失败');
  });
});
