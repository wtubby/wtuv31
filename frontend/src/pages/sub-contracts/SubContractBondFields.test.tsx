import { cleanup, render, waitFor } from '@testing-library/react';
import { App as AntdApp, ConfigProvider, Form } from 'antd';
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SubContractBondFields } from './SubContractBondFields';

vi.mock('@/api/bonds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/bonds')>();
  return {
    ...actual,
    listBondsBySubContract: vi.fn(() =>
      Promise.resolve([
        {
          id: 10,
          org_id: 1,
          sub_contract_id: 5,
          type: 'performance',
          status: 'pending',
          plan_amt: '8888.00',
          plan_form: 'letter',
          version: 0,
        },
      ]),
    ),
  };
});

function Harness() {
  const [form] = Form.useForm();
  return (
    <Form form={form} initialValues={{ contract_amt: 100000 }} preserve={false}>
      <SubContractBondFields form={form} subContractId={5} />
    </Form>
  );
}

describe('SubContractBondFields 编辑态回填', () => {
  beforeAll(() => {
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

  afterEach(() => cleanup());

  it('应以已有担保的约定金额/形式回填金额字段', async () => {
    render(
      <React.StrictMode>
        <ConfigProvider>
          <AntdApp>
            <Harness />
          </AntdApp>
        </ConfigProvider>
      </React.StrictMode>,
    );

    const amountInput = await waitFor(() => {
      const el = document.querySelector(
        'input[id="bond_performance_plan_amt"]',
      ) as HTMLInputElement | null;
      expect(el).toBeTruthy();
      return el as HTMLInputElement;
    });

    // 金额以库中约定金额为准回填，不被比例反算覆盖
    await waitFor(() => {
      expect(amountInput.value).toBe('8888.00');
    });

    // enabled 开关应打开
    const enabledSwitch = document.querySelector(
      'button[id="bond_performance_enabled"]',
    ) as HTMLButtonElement | null;
    expect(enabledSwitch?.getAttribute('aria-checked')).toBe('true');

    // 比例按金额/合同金额反算（8888 / 100000 = 8.89%）
    const ratioInput = document.querySelector(
      'input[id="bond_performance_ratio"]',
    ) as HTMLInputElement | null;
    expect(ratioInput?.value).toBe('8.89');

    // 形式取库中值 letter（Segmented 选中项带 ant-segmented-item-selected）
    const selectedForm = document.querySelector(
      '.ant-segmented-item-selected',
    ) as HTMLElement | null;
    expect(selectedForm?.textContent).toBe('保函');
  });
});
