import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrudFieldConfig } from './index';
import CrudPage from './index';

const { requestMock, ocrStatusMock, recognizeOcrMock } = vi.hoisted(() => ({
  requestMock: vi.fn(),
  ocrStatusMock: vi.fn(),
  recognizeOcrMock: vi.fn(),
}));

vi.mock('@/api/request', () => ({
  request: requestMock,
}));

vi.mock('@/api/ocr', () => ({
  queryOcrStatus: ocrStatusMock,
  recognizeInvoiceOcr: recognizeOcrMock,
}));

interface Row {
  id: number;
  version: number;
  contract_name: string;
  contract_amt: string;
  [key: string]: unknown;
}

const fields: CrudFieldConfig[] = [
  {
    name: 'contract_name',
    label: '合同名称',
    type: 'text',
    required: true,
    span: 24,
  },
  {
    name: 'contract_amt',
    label: '合同金额',
    type: 'decimal',
    required: true,
  },
];

const columns = [
  { title: '合同名称', dataIndex: 'contract_name', search: false },
  { title: '合同金额', dataIndex: 'contract_amt', search: false },
];

function renderPage() {
  return render(
    <ConfigProvider>
      <AntdApp>
        <CrudPage<Row>
          title="总包合同"
          apiBase="/api/main"
          columns={columns}
          fields={fields}
        />
      </AntdApp>
    </ConfigProvider>,
  );
}

describe('CrudPage', () => {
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

    requestMock.mockImplementation(
      async (
        url: string,
        options?: { method?: string; data?: Record<string, unknown> },
      ) => {
        const method = options?.method ?? 'GET';
        if (url === '/api/main' && method === 'GET') {
          return {
            success: true,
            data: [
              {
                id: 1,
                version: 3,
                contract_name: '测试总包合同',
                contract_amt: '100.00',
              },
            ],
            total: 1,
          };
        }
        if (url === '/api/main' && method === 'POST') {
          return {
            success: true,
            data: { id: 2, version: 0, ...(options?.data ?? {}) },
          };
        }
        if (url === '/api/main/1' && method === 'PUT') {
          return {
            success: true,
            data: { id: 1, version: 4, ...(options?.data ?? {}) },
          };
        }
        if (url.startsWith('/api/main/1') && method === 'DELETE') {
          return { success: true, data: {} };
        }
        return { success: true, data: [] };
      },
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('加载列表时携带分页参数并渲染数据', async () => {
    renderPage();

    expect(await screen.findByText('测试总包合同')).toBeTruthy();
    const listCall = requestMock.mock.calls.find(
      ([url, options]) =>
        url === '/api/main' && (options?.method ?? 'GET') === 'GET',
    );
    expect(listCall).toBeTruthy();
    expect(listCall?.[1]?.params).toEqual(
      expect.objectContaining({
        current: expect.any(Number),
        pageSize: expect.any(Number),
      }),
    );
  });

  it('baseParams are merged into list request params', async () => {
    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="main"
            apiBase="/api/main"
            columns={columns}
            fields={fields}
            baseParams={{ main_contract_id: 9 }}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await waitFor(() => {
      const listCall = requestMock.mock.calls.find(
        ([url, options]) =>
          url === '/api/main' && (options?.method ?? 'GET') === 'GET',
      );
      expect(listCall?.[1]?.params).toEqual(
        expect.objectContaining({ main_contract_id: 9 }),
      );
    });
  });

  it('工具栏筛选：切换状态与输入关键字后自动携带查询参数', async () => {
    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="总包合同"
            apiBase="/api/main"
            columns={columns}
            fields={fields}
            toolbarFilters={[
              {
                type: 'segmented',
                name: 'status',
                options: [
                  { label: '未签约', value: 'unsigned' },
                  { label: '执行中', value: 'in_progress' },
                ],
              },
              {
                type: 'keyword',
                name: 'keyword',
                placeholder: '搜索合同名称',
                debounceMs: 0,
              },
            ]}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByText('执行中'));
    await waitFor(() => {
      const listCall = requestMock.mock.calls.find(
        ([url, options]) =>
          url === '/api/main' &&
          (options?.method ?? 'GET') === 'GET' &&
          options?.params?.status === 'in_progress',
      );
      expect(listCall).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText('搜索合同名称'), {
      target: { value: '光伏' },
    });
    await waitFor(() => {
      const listCall = requestMock.mock.calls.find(
        ([url, options]) =>
          url === '/api/main' &&
          (options?.method ?? 'GET') === 'GET' &&
          options?.params?.keyword === '光伏',
      );
      expect(listCall).toBeTruthy();
    });
  });

  it('新建时校验必填并按字段类型转换提交负载', async () => {
    renderPage();
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));
    const nameInput = await screen.findByLabelText('合同名称');
    const amountInput = screen.getByLabelText('合同金额');

    fireEvent.change(nameInput, { target: { value: '新建合同' } });
    fireEvent.change(amountInput, { target: { value: '250.5' } });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/main',
        expect.objectContaining({
          method: 'POST',
          data: { contract_name: '新建合同', contract_amt: 250.5 },
        }),
      );
    });
  });

  it('formMode=drawer 时新建表单以抽屉形式打开', async () => {
    const { baseElement } = render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="总包合同"
            apiBase="/api/main"
            columns={columns}
            fields={fields}
            formMode="drawer"
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));
    await screen.findByLabelText('合同名称');
    expect(baseElement.querySelector('.ant-drawer')).toBeTruthy();
    expect(baseElement.querySelector('.ant-modal')).toBeNull();
  });

  it('编辑提交时携带乐观锁 version', async () => {
    renderPage();
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    const nameInput = await screen.findByLabelText('合同名称');
    expect((nameInput as HTMLInputElement).value).toBe('测试总包合同');
    fireEvent.change(nameInput, { target: { value: '修改后的合同' } });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/main/1',
        expect.objectContaining({
          method: 'PUT',
          data: {
            contract_name: '修改后的合同',
            contract_amt: 100,
            version: 3,
          },
        }),
      );
    });
  });

  it('删除时先弹确认并携带 version 参数', async () => {
    renderPage();
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    fireEvent.click(await screen.findByRole('button', { name: '删 除' }));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/main/1',
        expect.objectContaining({
          method: 'DELETE',
          params: { version: 3 },
        }),
      );
    });
  });

  it('select 字段 suffix 按选中项渲染且 onChangeNotice 仅警告不阻止提交', async () => {
    const selectFields: CrudFieldConfig[] = [
      {
        name: 'sub_contract_id',
        label: '分包合同',
        type: 'select',
        required: true,
        optionsUrl: '/api/options/sub-contracts',
        suffix: (option) => (
          <span data-testid="bond-suffix">
            {option ? String(option.bond_summary ?? '') : ''}
          </span>
        ),
        onChangeNotice: (option) =>
          option && String(option.bond_summary ?? '').includes('in_force')
            ? null
            : {
                type: 'warning',
                content: '所选分包合同担保均不在担保中，请知悉',
              },
        span: 24,
      },
      { name: 'pay_amt', label: '付款金额', type: 'decimal', required: true },
    ];

    requestMock.mockImplementation(
      async (
        url: string,
        options?: { method?: string; data?: Record<string, unknown> },
      ) => {
        const method = options?.method ?? 'GET';
        if (url === '/api/main' && method === 'GET') {
          return {
            success: true,
            data: [
              {
                id: 1,
                version: 3,
                contract_name: '测试总包合同',
                contract_amt: '100.00',
              },
            ],
            total: 1,
          };
        }
        if (url === '/api/options/sub-contracts' && method === 'GET') {
          return {
            success: true,
            data: [
              {
                value: 1,
                label: '已过期合同',
                bond_summary: 'performance:expired',
              },
            ],
          };
        }
        if (url === '/api/main' && method === 'POST') {
          return {
            success: true,
            data: { id: 9, version: 0, ...(options?.data ?? {}) },
          };
        }
        return { success: true, data: [] };
      },
    );

    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="总包合同"
            apiBase="/api/main"
            columns={columns}
            fields={selectFields}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));
    fireEvent.mouseDown(await screen.findByLabelText('分包合同'));
    fireEvent.click(await screen.findByText('已过期合同'));

    // suffix 按选中项渲染担保摘要
    const suffixNode = await screen.findByTestId('bond-suffix');
    expect(suffixNode.textContent).toBe('performance:expired');
    // 选中非担保中合同时弹出警告
    expect(
      await screen.findByText('所选分包合同担保均不在担保中，请知悉'),
    ).toBeTruthy();

    // 警告不阻止保存：补齐金额后正常提交
    fireEvent.change(screen.getByLabelText('付款金额'), {
      target: { value: '100' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/main',
        expect.objectContaining({
          method: 'POST',
          data: { sub_contract_id: 1, pay_amt: 100 },
        }),
      );
    });
  });

  const invoiceFields: CrudFieldConfig[] = [
    {
      name: 'main_contract_id',
      label: '关联总包合同',
      type: 'select',
      required: true,
      optionsUrl: '/api/options/main-contracts',
      fillFromOption: { buyer_name: 'client_name', seller_name: 'org_name' },
      span: 24,
    },
    { name: 'buyer_name', label: '购买方名称', type: 'text', required: true },
    { name: 'seller_name', label: '销售方名称', type: 'text', required: true },
  ];

  function mockInvoiceRequests() {
    requestMock.mockImplementation(
      async (url: string, options?: { method?: string }) => {
        const method = options?.method ?? 'GET';
        if (url === '/api/out' && method === 'GET') {
          return { success: true, data: [], total: 0 };
        }
        if (url === '/api/options/main-contracts' && method === 'GET') {
          return {
            success: true,
            data: [
              {
                value: 1,
                label: '测试合同',
                client_name: '合同购买方',
                org_name: '合同销售方',
              },
            ],
          };
        }
        return { success: true, data: [] };
      },
    );
  }

  function renderInvoicePage() {
    return render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="销项发票"
            apiBase="/api/out"
            columns={columns}
            fields={invoiceFields}
            recordFiles={{ biz: 'out', enableOcr: true }}
          />
        </AntdApp>
      </ConfigProvider>,
    );
  }

  function selectOcrFile() {
    const ocrButton = screen.getByRole('button', { name: /上传发票识别/ });
    const input = ocrButton
      .closest('.ant-upload')
      ?.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    const file = new File(['invoice'], 'invoice.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(input as HTMLInputElement, { target: { files: [file] } });
  }

  it('先选合同后识别发票：双方不一致时以 OCR 为准并提示差异', async () => {
    ocrStatusMock.mockResolvedValue({ success: true, data: { enabled: true } });
    recognizeOcrMock.mockResolvedValue({
      inv_no: null,
      inv_date: null,
      inv_amt: null,
      tax_rate: null,
      buyer_name: '识别购买方',
      seller_name: '合同销售方',
      remarks: null,
    });
    mockInvoiceRequests();
    renderInvoicePage();

    fireEvent.click(
      await screen.findByRole('button', { name: /新建销项发票/ }),
    );
    fireEvent.mouseDown(await screen.findByLabelText('关联总包合同'));
    fireEvent.click(await screen.findByText('测试合同'));

    await waitFor(() => {
      expect(
        (screen.getByLabelText('购买方名称') as HTMLInputElement).value,
      ).toBe('合同购买方');
      expect(
        (screen.getByLabelText('销售方名称') as HTMLInputElement).value,
      ).toBe('合同销售方');
    });

    await screen.findByRole('button', { name: /上传发票识别/ });
    selectOcrFile();

    expect(
      await screen.findByText('识别结果与已填写内容不一致，已按识别结果更新'),
    ).toBeTruthy();
    expect(
      screen.getByText('购买方名称：原「合同购买方」→ 识别「识别购买方」'),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText('购买方名称') as HTMLInputElement).value,
    ).toBe('识别购买方');
    expect(
      (screen.getByLabelText('销售方名称') as HTMLInputElement).value,
    ).toBe('合同销售方');
  });

  it('先识别发票后选合同：保留 OCR 结果不覆盖并提示合同带出差异', async () => {
    ocrStatusMock.mockResolvedValue({ success: true, data: { enabled: true } });
    recognizeOcrMock.mockResolvedValue({
      inv_no: null,
      inv_date: null,
      inv_amt: null,
      tax_rate: null,
      buyer_name: '识别购买方',
      seller_name: '识别销售方',
      remarks: null,
    });
    mockInvoiceRequests();
    renderInvoicePage();

    fireEvent.click(
      await screen.findByRole('button', { name: /新建销项发票/ }),
    );
    await screen.findByRole('button', { name: /上传发票识别/ });
    selectOcrFile();

    await waitFor(() => {
      expect(
        (screen.getByLabelText('购买方名称') as HTMLInputElement).value,
      ).toBe('识别购买方');
      expect(
        (screen.getByLabelText('销售方名称') as HTMLInputElement).value,
      ).toBe('识别销售方');
    });

    fireEvent.mouseDown(await screen.findByLabelText('关联总包合同'));
    fireEvent.click(await screen.findByText('测试合同'));

    expect(
      await screen.findByText(
        '所选合同带出的信息与发票识别结果不一致，已保留识别结果',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        '购买方名称：保留识别值「识别购买方」，合同带出「合同购买方」',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        '销售方名称：保留识别值「识别销售方」，合同带出「合同销售方」',
      ),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText('购买方名称') as HTMLInputElement).value,
    ).toBe('识别购买方');
    expect(
      (screen.getByLabelText('销售方名称') as HTMLInputElement).value,
    ).toBe('识别销售方');
  });
});
