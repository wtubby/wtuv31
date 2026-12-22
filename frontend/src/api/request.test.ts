import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedbackApis } from './request';
import {
  BizError,
  checkAuthResponse,
  http,
  request,
  resetUnauthorizedNotice,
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

function makeAxiosError(response?: { status: number; data?: unknown }) {
  return Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    ...(response ? { response } : {}),
    config: {},
    toJSON: () => ({}),
  });
}

describe('api/request', () => {
  let requestSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    resetUnauthorizedNotice();
    window.history.pushState({}, '', '/');
    setFeedbackApis({ message } as unknown as FeedbackApis);
    requestSpy = vi.spyOn(http, 'request');
  });

  afterEach(() => {
    requestSpy.mockRestore();
    setFeedbackApis(null);
    resetUnauthorizedNotice();
    window.history.pushState({}, '', '/');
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

  it('业务失败且 errorCode=403 时广播 wtu:forbidden 事件', async () => {
    const forbiddenSpy = vi.fn();
    window.addEventListener('wtu:forbidden', forbiddenSpy);
    requestSpy.mockResolvedValue({
      data: {
        success: false,
        data: null,
        errorCode: '403',
        errorMessage: '没有「文件管理」的查看权限',
      },
    } as never);

    await expect(request('/api/ocr/invoice')).rejects.toBeInstanceOf(BizError);
    expect(forbiddenSpy).toHaveBeenCalledTimes(1);
    expect(message.error).toHaveBeenCalledWith('没有「文件管理」的查看权限');

    window.removeEventListener('wtu:forbidden', forbiddenSpy);
  });

  it('HTTP 401 广播 wtu:unauthorized 并提示重新登录', async () => {
    const unauthorizedSpy = vi.fn();
    window.addEventListener('wtu:unauthorized', unauthorizedSpy);

    const axiosError = makeAxiosError({ status: 401, data: {} });
    expect(axios.isAxiosError(axiosError)).toBe(true);
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(unauthorizedSpy).toHaveBeenCalledTimes(1);
    expect(message.error).toHaveBeenCalledWith({
      content: '登录已失效，请重新登录',
      key: 'auth-unauthorized',
    });

    window.removeEventListener('wtu:unauthorized', unauthorizedSpy);
  });

  it('并发多个 401 只广播一次事件且只提示一次登录失效', async () => {
    const unauthorizedSpy = vi.fn();
    window.addEventListener('wtu:unauthorized', unauthorizedSpy);
    const axiosError = makeAxiosError({ status: 401, data: {} });
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    await expect(request('/api/sub')).rejects.toBe(axiosError);
    await expect(request('/api/pay')).rejects.toBe(axiosError);

    expect(unauthorizedSpy).toHaveBeenCalledTimes(1);
    expect(message.error).toHaveBeenCalledTimes(1);

    window.removeEventListener('wtu:unauthorized', unauthorizedSpy);
  });

  it('已在登录页时 401 不弹提示但仍广播事件', async () => {
    window.history.pushState({}, '', '/login');
    const unauthorizedSpy = vi.fn();
    window.addEventListener('wtu:unauthorized', unauthorizedSpy);

    const axiosError = makeAxiosError({ status: 401, data: {} });
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(unauthorizedSpy).toHaveBeenCalledTimes(1);
    expect(message.error).not.toHaveBeenCalled();

    window.removeEventListener('wtu:unauthorized', unauthorizedSpy);
  });

  it('普通请求成功不复位提示标记，显式重置后才会再次提示', async () => {
    const axiosError = makeAxiosError({ status: 401, data: {} });
    requestSpy.mockRejectedValueOnce(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(message.error).toHaveBeenCalledTimes(1);

    requestSpy.mockResolvedValueOnce({
      data: { success: true, data: null },
    } as never);
    await request('/api/login/account', { method: 'POST' });

    requestSpy.mockRejectedValueOnce(axiosError);
    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(message.error).toHaveBeenCalledTimes(1);

    resetUnauthorizedNotice();
    requestSpy.mockRejectedValueOnce(axiosError);
    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(message.error).toHaveBeenCalledTimes(2);
  });

  it('HTTP 403 广播 wtu:forbidden 并提示无权限', async () => {
    const forbiddenSpy = vi.fn();
    window.addEventListener('wtu:forbidden', forbiddenSpy);
    const axiosError = makeAxiosError({ status: 403, data: {} });
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(forbiddenSpy).toHaveBeenCalledTimes(1);
    expect(message.error).toHaveBeenCalledWith('当前账号没有执行此操作的权限');

    window.removeEventListener('wtu:forbidden', forbiddenSpy);
  });

  it('checkAuthResponse 统一处理直连 fetch 的 401/403', () => {
    const unauthorizedSpy = vi.fn();
    const forbiddenSpy = vi.fn();
    window.addEventListener('wtu:unauthorized', unauthorizedSpy);
    window.addEventListener('wtu:forbidden', forbiddenSpy);

    checkAuthResponse({ status: 401 } as Response);
    checkAuthResponse({ status: 403 } as Response);
    checkAuthResponse({ status: 200 } as Response);

    expect(unauthorizedSpy).toHaveBeenCalledTimes(1);
    expect(forbiddenSpy).toHaveBeenCalledTimes(1);
    expect(message.error).toHaveBeenCalledTimes(1);

    window.removeEventListener('wtu:unauthorized', unauthorizedSpy);
    window.removeEventListener('wtu:forbidden', forbiddenSpy);
  });

  it('HTTP 500 优先提示服务端 errorMessage', async () => {
    const axiosError = makeAxiosError({
      status: 500,
      data: { errorMessage: '数据库连接失败' },
    });
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(message.error).toHaveBeenCalledWith('数据库连接失败');
  });

  it('HTTP 409 无服务端文案时提示刷新后重试', async () => {
    const axiosError = makeAxiosError({ status: 409, data: {} });
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main/1', { method: 'PUT' })).rejects.toBe(
      axiosError,
    );
    expect(message.error).toHaveBeenCalledWith(
      '数据已被他人修改，请刷新后重试',
    );
  });

  it('网络无响应时显示中文连接失败提示', async () => {
    const axiosError = Object.assign(makeAxiosError(), { request: {} });
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(message.error).toHaveBeenCalledWith(
      '无法连接服务器，请检查网络或服务状态后重试',
    );
  });

  it('请求超时时显示中文超时提示', async () => {
    const axiosError = Object.assign(makeAxiosError(), {
      code: 'ECONNABORTED',
      request: {},
    });
    requestSpy.mockRejectedValue(axiosError);

    await expect(request('/api/main')).rejects.toBe(axiosError);
    expect(message.error).toHaveBeenCalledWith('请求超时，请检查网络后重试');
  });
});
