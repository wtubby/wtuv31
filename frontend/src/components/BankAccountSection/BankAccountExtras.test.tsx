import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App as AntdApp, ConfigProvider, Form, Input } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirstBankAccountFields } from './BankAccountExtras';

vi.mock('@/api/bankAccounts', () => ({
  createBankAccount: vi.fn(),
  queryBankAccounts: vi.fn(),
  updateBankAccount: vi.fn(),
  deleteBankAccount: vi.fn(),
}));

const ENTITY_NAME = '测试电力建设有限公司';

function Harness() {
  const [form] = Form.useForm();
  return (
    <ConfigProvider>
      <AntdApp>
        <Form form={form} preserve={false}>
          <Form.Item name="name" label="组织全称">
            <Input />
          </Form.Item>
          <FirstBankAccountFields form={form} entityLabel="组织" />
        </Form>
      </AntdApp>
    </ConfigProvider>
  );
}

/** 打开「同时添加首个银行账号」开关 */
function enableFirstBankAccount() {
  fireEvent.click(screen.getByRole('switch'));
}

describe('FirstBankAccountFields 首个银行账号', () => {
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
  });

  afterEach(() => {
    cleanup();
  });

  it('账户名称自动带出组织名称', async () => {
    render(<Harness />);

    fireEvent.change(screen.getByLabelText('组织全称'), {
      target: { value: ENTITY_NAME },
    });
    enableFirstBankAccount();

    const acctInput = (await screen.findByLabelText(
      '账户名称',
    )) as HTMLInputElement;
    await waitFor(() => {
      expect(acctInput.value).toBe(ENTITY_NAME);
    });
  });

  it('用户手动修改账户名称后不再被组织名称覆盖', async () => {
    render(<Harness />);

    fireEvent.change(screen.getByLabelText('组织全称'), {
      target: { value: ENTITY_NAME },
    });
    enableFirstBankAccount();

    const acctInput = (await screen.findByLabelText(
      '账户名称',
    )) as HTMLInputElement;
    await waitFor(() => {
      expect(acctInput.value).toBe(ENTITY_NAME);
    });

    fireEvent.change(acctInput, { target: { value: '自定义账户名称' } });
    fireEvent.change(screen.getByLabelText('组织全称'), {
      target: { value: '改名后的组织' },
    });

    await waitFor(() => {
      expect(acctInput.value).toBe('自定义账户名称');
    });
  });
});
