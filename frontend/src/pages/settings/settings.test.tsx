import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SettingItem } from '@/api/settings';
import { AppSettingsProvider } from '@/stores/appSettingsStore';
import SystemPage from './index';

const { querySettingsMock, updateSettingMock, queryPublicSettingsMock } =
  vi.hoisted(() => ({
    querySettingsMock: vi.fn(),
    updateSettingMock: vi.fn(),
    queryPublicSettingsMock: vi.fn(),
  }));

vi.mock('@/api/settings', () => ({
  querySettings: querySettingsMock,
  updateSetting: updateSettingMock,
  queryPublicSettings: queryPublicSettingsMock,
}));

const SETTINGS: SettingItem[] = [
  {
    id: 1,
    version: 3,
    setting_key: 'system_name',
    setting_value: '项目管理系统',
    value_type: 'string',
    label: '系统名称',
    description: '登录页与顶栏展示的名称',
    is_public: 1,
    sort_order: 10,
  },
  {
    id: 2,
    version: 0,
    setting_key: 'system_logo',
    setting_value: null,
    value_type: 'string',
    label: '系统 Logo',
    description: '图片 URL，可空',
    is_public: 1,
    sort_order: 20,
  },
  {
    id: 3,
    version: 2,
    setting_key: 'is_ocr_enabled',
    setting_value: 'true',
    value_type: 'boolean',
    label: '启用发票识别',
    description: '开启后仅在发票上传时调用百度智能云 OCR 增值税发票识别',
    is_public: 0,
    sort_order: 30,
  },
  {
    id: 17,
    version: 0,
    setting_key: 'ocr_api_key',
    setting_value: null,
    value_type: 'string',
    label: '识别 API Key',
    description: '百度智能云增值税发票识别的 API Key，仅发票上传识别时使用',
    is_public: 0,
    sort_order: 35,
  },
  {
    id: 18,
    version: 0,
    setting_key: 'ocr_secret_key',
    setting_value: null,
    value_type: 'string',
    label: '识别 Secret Key',
    description: '百度智能云增值税发票识别的 Secret Key',
    is_public: 0,
    sort_order: 36,
  },
  {
    id: 8,
    version: 0,
    setting_key: 'upload_root',
    setting_value: 'uploads',
    value_type: 'string',
    label: '文件存储根目录',
    description: '上传文件的物理根目录',
    is_public: 0,
    sort_order: 40,
  },
];

function renderPage() {
  return render(
    <ConfigProvider>
      <AntdApp>
        <AppSettingsProvider>
          <SystemPage />
        </AppSettingsProvider>
      </AntdApp>
    </ConfigProvider>,
  );
}

describe('SystemPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    if (!('ResizeObserver' in globalThis)) {
      class ResizeObserverStub {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      Object.defineProperty(globalThis, 'ResizeObserver', {
        writable: true,
        value: ResizeObserverStub,
      });
    }
    querySettingsMock.mockResolvedValue({
      success: true,
      data: SETTINGS,
      total: SETTINGS.length,
    });
    queryPublicSettingsMock.mockResolvedValue({
      success: true,
      data: { system_name: '项目管理系统', system_logo: null },
    });
    updateSettingMock.mockImplementation(
      async (
        id: number,
        data: { setting_value?: string | null; version: number },
      ) => ({
        success: true,
        data: {
          ...(SETTINGS.find((item) => item.id === id) ?? SETTINGS[0]),
          setting_value: data.setting_value,
          version: data.version + 1,
        },
      }),
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('只展示可修改的设置分类，不提供全部参数/新增入口', async () => {
    renderPage();

    expect(
      await screen.findByRole('menuitem', { name: /基础设置/ }),
    ).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /发票识别/ })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /文件上传/ })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /全部参数/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /新建/ })).toBeNull();
    expect(screen.queryByText('删除')).toBeNull();
  });

  it('发票识别分类展示开关与 API 凭据，并支持修改保存', async () => {
    renderPage();
    await screen.findByRole('menuitem', { name: /基础设置/ });

    fireEvent.click(screen.getByRole('menuitem', { name: /发票识别/ }));
    expect(await screen.findByLabelText('启用发票识别')).toBeTruthy();
    const apiKeyInput = screen.getByLabelText('识别 API Key');
    const secretKeyInput = screen.getByLabelText('识别 Secret Key');
    expect((apiKeyInput as HTMLInputElement).type).toBe('password');
    expect((secretKeyInput as HTMLInputElement).type).toBe('password');

    fireEvent.change(apiKeyInput, { target: { value: 'demo-api-key' } });
    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));

    await waitFor(() => {
      expect(updateSettingMock).toHaveBeenCalledWith(17, {
        setting_value: 'demo-api-key',
        version: 0,
      });
    });
    expect(updateSettingMock).toHaveBeenCalledTimes(1);
  });

  it('未修改任何值时提示不调用更新接口', async () => {
    renderPage();
    await screen.findByRole('menuitem', { name: /基础设置/ });
    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));

    await waitFor(() => {
      expect(screen.getByText('当前设置未发生变化')).toBeTruthy();
    });
    expect(updateSettingMock).not.toHaveBeenCalled();
  });
});
