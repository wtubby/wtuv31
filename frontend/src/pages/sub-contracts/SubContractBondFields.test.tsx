import { cleanup, render, waitFor } from '@testing-library/react';
import { App as AntdApp, ConfigProvider, Form } from 'antd';
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createBond,
  deleteBond,
  listBondsBySubContract,
  updateBond,
} from '@/api/bonds';
import {
  SubContractBondFields,
  syncSubContractBonds,
} from './SubContractBondFields';

vi.mock('@/api/bonds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/bonds')>();
  return {
    ...actual,
    createBond: vi.fn(),
    updateBond: vi.fn(),
    deleteBond: vi.fn(),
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

  it('担保现况查询失败时应中止同步且不执行任何写入', async () => {
    vi.mocked(listBondsBySubContract).mockRejectedValueOnce(
      new Error('network error'),
    );

    const result = await syncSubContractBonds(5, 1, {
      bond_performance_enabled: true,
      bond_performance_plan_amt: 1000,
      bond_performance_plan_form: 'letter',
    });

    expect(result.aborted).toBe(true);
    expect(createBond).not.toHaveBeenCalled();
    expect(updateBond).not.toHaveBeenCalled();
    expect(deleteBond).not.toHaveBeenCalled();
  });

  it('关闭合同表单开关时不删除非待登记担保', async () => {
    vi.mocked(listBondsBySubContract).mockResolvedValueOnce([
      {
        id: 11,
        org_id: 1,
        sub_contract_id: 5,
        type: 'performance',
        status: 'in_force',
        plan_amt: '8888.00',
        plan_form: 'letter',
        version: 2,
      },
    ]);

    const result = await syncSubContractBonds(5, 1, {});

    expect(result.protected).toBe(1);
    expect(result.deleted).toBe(0);
    expect(deleteBond).not.toHaveBeenCalled();
  });

  it('非待登记担保应锁定开关与金额并展示提示', async () => {
    vi.mocked(listBondsBySubContract).mockResolvedValueOnce([
      {
        id: 11,
        org_id: 1,
        sub_contract_id: 5,
        type: 'performance',
        status: 'in_force',
        plan_amt: '8888.00',
        plan_form: 'letter',
        version: 2,
      },
    ]);
    render(
      <ConfigProvider>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    );

    await waitFor(() => {
      expect(document.body.textContent).toContain(
        '已登记/流转中，请前往担保管理操作',
      );
    });

    const enabledSwitch = document.querySelector(
      'button[id="bond_performance_enabled"]',
    ) as HTMLButtonElement | null;
    expect(enabledSwitch?.disabled).toBe(true);
    const amountInput = document.querySelector(
      'input[id="bond_performance_plan_amt"]',
    ) as HTMLInputElement | null;
    expect(amountInput?.disabled).toBe(true);
    await waitFor(() => {
      expect(amountInput?.value).toBe('8888.00');
    });
  }, 15000);

  it('同类型存在多条担保记录时应提示并锁定该项', async () => {
    vi.mocked(listBondsBySubContract).mockResolvedValueOnce([
      {
        id: 10,
        org_id: 1,
        sub_contract_id: 5,
        type: 'performance',
        status: 'pending',
        plan_amt: '100.00',
        plan_form: 'any',
        version: 0,
      },
      {
        id: 12,
        org_id: 1,
        sub_contract_id: 5,
        type: 'performance',
        status: 'pending',
        plan_amt: '200.00',
        plan_form: 'any',
        version: 0,
      },
    ]);
    render(
      <ConfigProvider>
        <AntdApp>
          <Harness />
        </AntdApp>
      </ConfigProvider>,
    );

    await waitFor(() => {
      expect(document.body.textContent).toContain(
        '该类型存在多条担保记录，请前往担保管理处理',
      );
    });

    const enabledSwitch = document.querySelector(
      'button[id="bond_performance_enabled"]',
    ) as HTMLButtonElement | null;
    expect(enabledSwitch?.disabled).toBe(true);
    const amountInput = document.querySelector(
      'input[id="bond_performance_plan_amt"]',
    ) as HTMLInputElement | null;
    expect(amountInput?.disabled).toBe(true);
  }, 15000);

  it('同类型存在多条记录时同步不删除也不更新任何一条', async () => {
    vi.mocked(listBondsBySubContract).mockResolvedValueOnce([
      {
        id: 10,
        org_id: 1,
        sub_contract_id: 5,
        type: 'performance',
        status: 'pending',
        plan_amt: '100.00',
        plan_form: 'any',
        version: 0,
      },
      {
        id: 12,
        org_id: 1,
        sub_contract_id: 5,
        type: 'performance',
        status: 'pending',
        plan_amt: '200.00',
        plan_form: 'any',
        version: 0,
      },
    ]);

    const result = await syncSubContractBonds(5, 1, {
      bond_performance_enabled: true,
      bond_performance_plan_amt: 999,
      bond_performance_plan_form: 'letter',
    });

    expect(result.protected).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.deleted).toBe(0);
    expect(updateBond).not.toHaveBeenCalled();
    expect(deleteBond).not.toHaveBeenCalled();
  });
});
