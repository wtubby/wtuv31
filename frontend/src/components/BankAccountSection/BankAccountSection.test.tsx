import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BankAccountSection from './index';

const { queryBankAccountsMock } = vi.hoisted(() => ({
  queryBankAccountsMock: vi.fn(),
}));

vi.mock('@/api/bankAccounts', () => ({
  queryBankAccounts: queryBankAccountsMock,
  createBankAccount: vi.fn(),
  updateBankAccount: vi.fn(),
  deleteBankAccount: vi.fn(),
}));

const OWNER_NAME = '测试电力建设有限公司';

function renderSection(readOnly = false) {
  return render(
    <ConfigProvider>
      <AntdApp>
        <BankAccountSection
          ownerType="org"
          owner={{ id: 7, name: OWNER_NAME }}
          readOnly={readOnly}
        />
      </AntdApp>
    </ConfigProvider>,
  );
}

/** 打开新建账号弹窗并返回账户名称输入框 */
async function openCreateModal() {
  fireEvent.click(await screen.findByRole('button', { name: /新建账号/ }));
  const nameInput = await screen.findByLabelText('账户名称');
  return nameInput as HTMLInputElement;
}

/** 结束弹窗离场动画：jsdom 不触发 transitionend，需手动补发，否则 destroyOnHidden 不会卸载 Form */
async function finishLeaveMotion() {
  // 等待离场动画推进到 active 步骤（rc-motion 用 rAF 驱动），再补发 transitionend
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  document
    .querySelector('.ant-modal')
    ?.dispatchEvent(new Event('transitionend', { bubbles: true }));
}

describe('BankAccountSection 新建账号', () => {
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
    queryBankAccountsMock.mockResolvedValue({ success: true, data: [] });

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
  });

  afterEach(() => {
    cleanup();
  });

  it('账户名称自动带出归属组织名称', async () => {
    renderSection();
    const nameInput = await openCreateModal();
    await waitFor(() => {
      expect(nameInput.value).toBe(OWNER_NAME);
    });
  });

  it('关闭后再次打开，账户名称仍自动带出归属组织名称', async () => {
    renderSection();
    const firstInput = await openCreateModal();
    await waitFor(() => {
      expect(firstInput.value).toBe(OWNER_NAME);
    });

    // 关闭弹窗：Form 卸载会记录 preserve=false 字段，再次打开时需重新带出
    fireEvent.click(screen.getByRole('button', { name: '取 消' }));
    await finishLeaveMotion();
    await waitFor(() => {
      expect(screen.queryByLabelText('账户名称')).toBeNull();
    });

    const secondInput = await openCreateModal();
    await waitFor(() => {
      expect(secondInput.value).toBe(OWNER_NAME);
    });
  });

  it('账户状态使用分段控制器且默认选中正常', async () => {
    renderSection();
    await openCreateModal();

    const segmented = document.querySelector('.ant-segmented');
    expect(segmented).toBeTruthy();
    expect(segmented?.textContent).toContain('正常');
    expect(segmented?.textContent).toContain('冻结');
    expect(segmented?.textContent).toContain('销户');
    expect(
      document.querySelector('.ant-segmented-item-selected')?.textContent,
    ).toBe('正常');
  });

  it('只读时隐藏写操作并禁用状态切换', async () => {
    queryBankAccountsMock.mockResolvedValue({
      success: true,
      data: [
        {
          id: 11,
          org_id: 7,
          company_id: null,
          acct_name: '基本户',
          acct_no: '62220001',
          acct_bank: '测试银行',
          is_default: 0,
          status: 'active',
          version: 1,
        },
      ],
    });
    renderSection(true);

    expect(await screen.findByText('基本户')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /新建账号/ })).toBeNull();
    expect(screen.queryByRole('button', { name: '编辑' })).toBeNull();
    expect(screen.queryByRole('button', { name: '删除' })).toBeNull();
    expect(screen.queryByRole('button', { name: '设为默认' })).toBeNull();
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('加载失败显示错误而不是空态，重试后恢复', async () => {
    queryBankAccountsMock
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce({ success: true, data: [] });
    renderSection();

    expect(await screen.findByText('银行账号加载失败，请重试')).toBeTruthy();
    expect(screen.queryByText('暂无账号')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重 试' }));
    expect(await screen.findByText('暂无账号')).toBeTruthy();
    expect(queryBankAccountsMock).toHaveBeenCalledTimes(2);
  });
});
