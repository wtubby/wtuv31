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

/**
 * 读取只读（display）字段展示的文本：
 * display 字段的 Form.Item 没有 name，label 的 for 指向不到控件，
 * 因此从 label 向上找到第一个包含 input 的容器再取其值。
 */
function displayInputValue(label: string): string {
  const target = Array.from(document.querySelectorAll('label')).find(
    (node) => (node.textContent ?? '').trim().replace(/[:：]/g, '') === label,
  );
  if (!target) return '';
  let node: HTMLElement | null = target.parentElement;
  while (node && !node.querySelector('input')) {
    node = node.parentElement;
  }
  const input = node?.querySelector('input');
  return input ? (input as HTMLInputElement).value : '';
}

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

  it('固定表格密度时使用紧凑样式并隐藏密度切换', async () => {
    const { container } = render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="总包合同"
            apiBase="/api/main"
            columns={columns}
            fields={fields}
            tableSize="small"
          />
        </AntdApp>
      </ConfigProvider>,
    );

    await screen.findByText('测试总包合同');
    expect(container.querySelector('.ant-table-small')).not.toBeNull();
    expect(container.querySelector('.anticon-column-height')).toBeNull();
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

  it('canEdit=false 时隐藏新建、编辑和删除入口', async () => {
    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="总包合同"
            apiBase="/api/main"
            columns={columns}
            fields={fields}
            canEdit={false}
          />
        </AntdApp>
      </ConfigProvider>,
    );

    expect(await screen.findByText('测试总包合同')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /新建总包合同/ })).toBeNull();
    expect(screen.queryByRole('button', { name: '编辑' })).toBeNull();
    expect(screen.queryByRole('button', { name: '删除' })).toBeNull();
  });

  it('beforeSubmit 返回错误文案时阻止保存请求', async () => {
    const beforeSubmit = vi
      .fn()
      .mockReturnValue('担保约定正在加载，请稍后保存');
    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="总包合同"
            apiBase="/api/main"
            columns={columns}
            fields={fields}
            beforeSubmit={beforeSubmit}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));
    fireEvent.change(await screen.findByLabelText('合同名称'), {
      target: { value: '待保存合同' },
    });
    fireEvent.change(screen.getByLabelText('合同金额'), {
      target: { value: '100' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));

    expect(
      await screen.findByText('担保约定正在加载，请稍后保存'),
    ).toBeTruthy();
    expect(beforeSubmit).toHaveBeenCalledWith({
      record: null,
      values: { contract_name: '待保存合同', contract_amt: 100 },
    });
    expect(
      requestMock.mock.calls.some(
        ([url, options]) => url === '/api/main' && options?.method === 'POST',
      ),
    ).toBe(false);
  });

  it('数值字段通过 min 约束避免提交越界值', async () => {
    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="总包合同"
            apiBase="/api/main"
            columns={columns}
            fields={fields.map((field) =>
              field.name === 'contract_amt' ? { ...field, min: 0.01 } : field,
            )}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));
    fireEvent.change(await screen.findByLabelText('合同名称'), {
      target: { value: '金额边界合同' },
    });
    fireEvent.change(screen.getByLabelText('合同金额'), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));

    await waitFor(() => {
      expect(
        document.querySelector('.ant-form-item-explain-error')?.textContent,
      ).toBeTruthy();
    });
    expect(
      requestMock.mock.calls.some(
        ([url, options]) => url === '/api/main' && options?.method === 'POST',
      ),
    ).toBe(false);
  });

  it('关闭有修改的表单时要求确认，继续编辑保留输入', async () => {
    renderPage();
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    const nameInput = (await screen.findByLabelText(
      '合同名称',
    )) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: '尚未保存的名称' } });
    fireEvent.click(screen.getByRole('button', { name: '取 消' }));

    expect(
      (await screen.findAllByText('放弃未保存的修改？')).length,
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '继续编辑' }));

    expect(nameInput.value).toBe('尚未保存的名称');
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

    const ocrButton = await screen.findByRole('button', {
      name: /上传发票识别/,
    });
    expect(
      ocrButton.compareDocumentPosition(screen.getByLabelText('关联总包合同')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    selectOcrFile();

    expect(
      await screen.findByText('识别结果与已填写内容不一致，已按识别结果更新'),
    ).toBeTruthy();
    expect(screen.getAllByText('已识别，请核对')).toHaveLength(2);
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

  it('选项加载失败时显示错误并支持重试', async () => {
    let optionAttempts = 0;
    const optionFields: CrudFieldConfig[] = [
      {
        name: 'main_contract_id',
        label: '关联合同',
        type: 'select',
        required: true,
        optionsUrl: '/api/options/main-contracts',
      },
    ];
    requestMock.mockImplementation(
      async (url: string, options?: { method?: string }) => {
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
        if (url === '/api/options/main-contracts' && method === 'GET') {
          optionAttempts += 1;
          if (optionAttempts === 1) throw new Error('网络失败');
          return {
            success: true,
            data: [{ value: 1, label: '可选合同' }],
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
            fields={optionFields}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');
    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));

    expect(
      await screen.findByText('部分选项加载失败，已保留可用内容，请重试'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    await waitFor(() => expect(optionAttempts).toBe(2));

    fireEvent.mouseDown(screen.getByLabelText('关联合同'));
    expect(await screen.findByText('可选合同')).toBeTruthy();
  });

  it('保存按钮与原生表单提交关联', async () => {
    renderPage();
    await screen.findByText('测试总包合同');
    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));

    const nameInput = await screen.findByLabelText('合同名称');
    fireEvent.change(nameInput, { target: { value: '原生提交合同' } });
    fireEvent.change(screen.getByLabelText('合同金额'), {
      target: { value: '100' },
    });
    const formElement = nameInput.closest('form');
    expect(formElement).toBeTruthy();
    expect(
      screen.getByRole('button', { name: '保 存' }).getAttribute('form'),
    ).toBe(formElement?.id);
    fireEvent.submit(formElement as HTMLFormElement);

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/main',
        expect.objectContaining({
          method: 'POST',
          data: { contract_name: '原生提交合同', contract_amt: 100 },
        }),
      );
    });
  });

  it('异步保存期间重复点击只提交一次', async () => {
    let releaseGuard: (() => void) | undefined;
    const beforeSubmit = vi.fn(
      () =>
        new Promise<null>((resolve) => {
          releaseGuard = () => resolve(null);
        }),
    );
    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="总包合同"
            apiBase="/api/main"
            columns={columns}
            fields={fields}
            beforeSubmit={beforeSubmit}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');
    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));
    fireEvent.change(await screen.findByLabelText('合同名称'), {
      target: { value: '防重复合同' },
    });
    fireEvent.change(screen.getByLabelText('合同金额'), {
      target: { value: '100' },
    });
    const saveButton = screen.getByRole('button', { name: '保 存' });
    fireEvent.click(saveButton);
    fireEvent.click(saveButton);

    await waitFor(() => expect(beforeSubmit).toHaveBeenCalledTimes(1));
    releaseGuard?.();
    await waitFor(() => {
      const postCalls = requestMock.mock.calls.filter(
        ([url, options]) => url === '/api/main' && options?.method === 'POST',
      );
      expect(postCalls).toHaveLength(1);
    });
  });

  it('display 只读字段随合同选择自动带出且不参与提交', async () => {
    const displayFields: CrudFieldConfig[] = [
      {
        name: 'main_contract_id',
        label: '总包合同',
        type: 'select',
        required: true,
        optionsUrl: '/api/options/main-contracts',
        span: 24,
      },
      {
        name: 'payer_name',
        label: '发包单位',
        type: 'display',
        optionsUrl: '/api/options/main-contracts',
        displayFrom: { field: 'main_contract_id', textKey: 'client_name' },
      },
      {
        name: 'payee_name',
        label: '承包单位',
        type: 'display',
        optionsUrl: '/api/options/main-contracts',
        displayFrom: { field: 'main_contract_id', textKey: 'org_name' },
      },
      {
        name: 'contract_amt',
        label: '合同金额',
        type: 'display',
        optionsUrl: '/api/options/main-contracts',
        displayFrom: { field: 'main_contract_id', textKey: 'contract_amt' },
      },
      { name: 'rec_amt', label: '收款金额', type: 'decimal', required: true },
    ];

    requestMock.mockImplementation(
      async (
        url: string,
        options?: { method?: string; data?: Record<string, unknown> },
      ) => {
        const method = options?.method ?? 'GET';
        if (url === '/api/receive' && method === 'GET') {
          return { success: true, data: [], total: 0 };
        }
        if (url === '/api/options/main-contracts' && method === 'GET') {
          return {
            success: true,
            data: [
              {
                value: 23,
                label: '测试总包合同',
                client_name: '合同发包单位',
                org_name: '合同承包单位',
                contract_amt: '27354641.00',
              },
            ],
          };
        }
        if (url === '/api/receive' && method === 'POST') {
          return {
            success: true,
            data: { id: 3, version: 0, ...(options?.data ?? {}) },
          };
        }
        return { success: true, data: [] };
      },
    );

    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="收款"
            apiBase="/api/receive"
            columns={columns}
            fields={displayFields}
          />
        </AntdApp>
      </ConfigProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /新建收款/ }));
    fireEvent.mouseDown(await screen.findByLabelText('总包合同'));
    fireEvent.click(await screen.findByText('测试总包合同'));

    await waitFor(() => {
      expect(displayInputValue('发包单位')).toBe('合同发包单位');
    });
    expect(displayInputValue('承包单位')).toBe('合同承包单位');
    expect(displayInputValue('合同金额')).toBe('27354641.00');

    fireEvent.change(screen.getByLabelText('收款金额'), {
      target: { value: '100' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/receive',
        expect.objectContaining({
          method: 'POST',
          data: { main_contract_id: 23, rec_amt: 100 },
        }),
      );
    });
  });

  it('编辑抽屉打开时按已保存的选中项补一次 onChangeNotice 提示', async () => {
    const noticeFields: CrudFieldConfig[] = [
      {
        name: 'sub_contract_id',
        label: '分包合同',
        type: 'select',
        required: true,
        optionsUrl: '/api/options/sub-contracts',
        onChangeNotice: (option) =>
          option && String(option.bond_summary ?? '').includes('in_force')
            ? null
            : {
                type: 'warning',
                content: '所选分包合同担保均不在担保中，请知悉',
              },
        span: 24,
      },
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
                sub_contract_id: 1,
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
            fields={noticeFields}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: '编辑' }));

    // 回填走 setFieldsValue，不会触发 select 的 onChange，编辑态需主动补一次提示
    expect(
      await screen.findByText('所选分包合同担保均不在担保中，请知悉'),
    ).toBeTruthy();
  });

  it('选合同带出付款方缺省值，且允许改写为实际付款方', async () => {
    const partyFields: CrudFieldConfig[] = [
      {
        name: 'sub_contract_id',
        label: '分包合同',
        type: 'select',
        required: true,
        optionsUrl: '/api/options/sub-contracts',
        clearOnChange: ['payer_name'],
        fillFromOption: {
          payer_name: 'org_name',
        },
        span: 24,
      },
      {
        name: 'payer_name',
        label: '付款方名称',
        type: 'text',
        required: true,
      },
      {
        name: 'pay_amt',
        label: '付款金额',
        type: 'decimal',
        required: true,
      },
    ];

    requestMock.mockImplementation(
      async (
        url: string,
        options?: { method?: string; data?: Record<string, unknown> },
      ) => {
        const method = options?.method ?? 'GET';
        if (url === '/api/pay' && method === 'GET') {
          return { success: true, data: [], total: 0 };
        }
        if (url === '/api/options/sub-contracts' && method === 'GET') {
          return {
            success: true,
            data: [
              {
                value: 19,
                label: '测试分包合同',
                org_name: '测试签约主体',
                vendor_name: '测试分包单位',
              },
            ],
          };
        }
        if (url === '/api/pay' && method === 'POST') {
          return {
            success: true,
            data: { id: 5, version: 0, ...(options?.data ?? {}) },
          };
        }
        return { success: true, data: [] };
      },
    );

    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="付款"
            apiBase="/api/pay"
            columns={columns}
            fields={partyFields}
          />
        </AntdApp>
      </ConfigProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /新建付款/ }));
    fireEvent.mouseDown(await screen.findByLabelText('分包合同'));
    fireEvent.click(await screen.findByText('测试分包合同'));

    // 选合同后带出合同签约主体作为付款方缺省值
    await waitFor(() => {
      expect(
        (screen.getByLabelText('付款方名称') as HTMLInputElement).value,
      ).toBe('测试签约主体');
    });

    // 付款方改为实际出款方（银行代付）后提交
    fireEvent.change(screen.getByLabelText('付款方名称'), {
      target: { value: '验证银行代付' },
    });
    fireEvent.change(screen.getByLabelText('付款金额'), {
      target: { value: '100' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/pay',
        expect.objectContaining({
          method: 'POST',
          data: {
            sub_contract_id: 19,
            payer_name: '验证银行代付',
            pay_amt: 100,
          },
        }),
      );
    });
  });

  it('选收款账户带出账户三项并转为只读，切换账户同步更新', async () => {
    const accountFields: CrudFieldConfig[] = [
      {
        name: 'account_picker',
        label: '收款账户',
        type: 'select',
        optionsUrl: '/api/options/company-accounts',
        fillFromOption: {
          acct_name: 'acct_name',
          acct_no: 'acct_no',
          acct_bank: 'acct_bank',
        },
        clearOnChange: ['acct_name', 'acct_no', 'acct_bank'],
        notSubmit: true,
        span: 24,
      },
      {
        name: 'acct_name',
        label: '账户名称',
        type: 'text',
        readOnly: (values) => Boolean(values.account_picker),
      },
      {
        name: 'acct_no',
        label: '收款账号',
        type: 'text',
        readOnly: (values) => Boolean(values.account_picker),
      },
      {
        name: 'acct_bank',
        label: '开户银行',
        type: 'text',
        readOnly: (values) => Boolean(values.account_picker),
      },
    ];

    const accountOptions = [
      {
        value: 1,
        label: '甲公司 · 尾号 1111 · 甲银行',
        acct_name: '甲公司',
        acct_no: '622200001111',
        acct_bank: '甲银行',
      },
      {
        value: 2,
        label: '乙公司 · 尾号 2222 · 乙银行',
        acct_name: '乙公司',
        acct_no: '622200002222',
        acct_bank: '乙银行',
      },
    ];

    requestMock.mockImplementation(
      async (
        url: string,
        options?: { method?: string; data?: Record<string, unknown> },
      ) => {
        const method = options?.method ?? 'GET';
        if (url === '/api/pay' && method === 'GET') {
          return { success: true, data: [], total: 0 };
        }
        if (url === '/api/options/company-accounts' && method === 'GET') {
          return { success: true, data: accountOptions };
        }
        return { success: true, data: [] };
      },
    );

    render(
      <ConfigProvider>
        <AntdApp>
          <CrudPage<Row>
            title="付款"
            apiBase="/api/pay"
            columns={columns}
            fields={accountFields}
          />
        </AntdApp>
      </ConfigProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /新建付款/ }));

    // 选账户：账户三项自动带出并转为只读
    fireEvent.mouseDown(await screen.findByLabelText('收款账户'));
    fireEvent.click(await screen.findByText('甲公司 · 尾号 1111 · 甲银行'));

    await waitFor(() => {
      expect(
        (screen.getByLabelText('账户名称') as HTMLInputElement).value,
      ).toBe('甲公司');
    });
    expect((screen.getByLabelText('收款账号') as HTMLInputElement).value).toBe(
      '622200001111',
    );
    expect((screen.getByLabelText('开户银行') as HTMLInputElement).value).toBe(
      '甲银行',
    );
    expect(
      (screen.getByLabelText('账户名称') as HTMLInputElement).readOnly,
    ).toBe(true);

    // 切换到另一个账户：账户三项随新账户同步更新
    fireEvent.mouseDown(screen.getByLabelText('收款账户'));
    fireEvent.click(await screen.findByText('乙公司 · 尾号 2222 · 乙银行'));

    await waitFor(() => {
      expect(
        (screen.getByLabelText('账户名称') as HTMLInputElement).value,
      ).toBe('乙公司');
    });
    expect((screen.getByLabelText('收款账号') as HTMLInputElement).value).toBe(
      '622200002222',
    );
    expect((screen.getByLabelText('开户银行') as HTMLInputElement).value).toBe(
      '乙银行',
    );
  });

  it('editOnly 字段仅编辑态显示：默认只读快照，开启修订后才能修改并随 PUT 提交', async () => {
    const partyFields: CrudFieldConfig[] = [
      {
        name: 'edit_party_names',
        label: '修订双方名称',
        type: 'switch',
        editOnly: true,
        notSubmit: true,
        span: 24,
      },
      {
        name: 'org_id',
        label: '签约主体',
        type: 'select',
        required: true,
        optionsUrl: '/api/options/orgs',
        fillFromOption: { org_name: 'label' },
      },
      {
        name: 'contract_name',
        label: '合同名称',
        type: 'text',
        required: true,
        span: 24,
      },
      {
        name: 'org_name',
        label: '签约主体名称',
        type: 'text',
        required: true,
        editOnly: true,
        readOnly: (values) => !values.edit_party_names,
        submitWhen: (values) => Boolean(values.edit_party_names),
      },
      {
        name: 'contract_amt',
        label: '合同金额',
        type: 'decimal',
        required: true,
      },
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
                org_id: 1,
                org_name: '旧组织名称',
                contract_name: '测试总包合同',
                contract_amt: '100.00',
              },
            ],
            total: 1,
          };
        }
        if (url === '/api/options/orgs' && method === 'GET') {
          return {
            success: true,
            data: [
              { value: 1, label: '现组织名称' },
              { value: 2, label: '新组织名称' },
            ],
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
            fields={partyFields}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');

    // 新建态：editOnly 字段不渲染，也不随 POST 提交
    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));
    await screen.findByLabelText('合同名称');
    expect(screen.queryByLabelText('签约主体名称')).toBeNull();
    fireEvent.mouseDown(await screen.findByLabelText('签约主体'));
    fireEvent.click(await screen.findByText('现组织名称'));
    fireEvent.change(screen.getByLabelText('合同名称'), {
      target: { value: '新建合同' },
    });
    fireEvent.change(screen.getByLabelText('合同金额'), {
      target: { value: '100' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));
    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/main',
        expect.objectContaining({
          method: 'POST',
          data: { org_id: 1, contract_name: '新建合同', contract_amt: 100 },
        }),
      );
    });

    // 编辑态（未开启修订）：名称默认只读快照，保存时不提交名称字段
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    const orgNameInput = (await screen.findByLabelText(
      '签约主体名称',
    )) as HTMLInputElement;
    expect(orgNameInput.value).toBe('旧组织名称');
    expect(orgNameInput.readOnly).toBe(true);
    fireEvent.change(screen.getByLabelText('合同金额'), {
      target: { value: '200' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));
    await waitFor(() => {
      const putCall = requestMock.mock.calls.find(
        ([url, options]) => url === '/api/main/1' && options?.method === 'PUT',
      );
      expect(putCall?.[1]?.data).toEqual({
        org_id: 1,
        contract_name: '测试总包合同',
        contract_amt: 200,
        version: 3,
      });
    });

    // 开启修订后：名称可修改并随 PUT 提交
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    const orgNameInput2 = (await screen.findByLabelText(
      '签约主体名称',
    )) as HTMLInputElement;
    fireEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(orgNameInput2.readOnly).toBe(false));
    fireEvent.change(orgNameInput2, {
      target: { value: '修订后组织名称' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保 存' }));

    await waitFor(() => {
      expect(requestMock).toHaveBeenCalledWith(
        '/api/main/1',
        expect.objectContaining({
          method: 'PUT',
          data: {
            org_id: 1,
            org_name: '修订后组织名称',
            contract_name: '测试总包合同',
            contract_amt: 100,
            version: 3,
          },
        }),
      );
    });
  }, 45000);

  it('字段 extra 按记录动态渲染，disabledOnEdit 按记录禁用选择器', async () => {
    const hintFields: CrudFieldConfig[] = [
      {
        name: 'org_id',
        label: '签约主体',
        type: 'select',
        required: true,
        optionsUrl: '/api/options/orgs',
        disabledOnEdit: (record) => Boolean(record?.org_locked),
        extra: ({ record }) => (
          <span data-testid="org-extra">
            {record
              ? `快照:${String(record.org_name ?? '')}`
              : '新建提示：保存后固化名称'}
          </span>
        ),
      },
      {
        name: 'contract_name',
        label: '合同名称',
        type: 'text',
        required: true,
      },
      {
        name: 'contract_amt',
        label: '合同金额',
        type: 'decimal',
        required: true,
      },
    ];
    requestMock.mockImplementation(
      async (url: string, options?: { method?: string }) => {
        const method = options?.method ?? 'GET';
        if (url === '/api/main' && method === 'GET') {
          return {
            success: true,
            data: [
              {
                id: 1,
                version: 3,
                org_id: 1,
                org_name: '旧快照名',
                org_locked: 1,
                contract_name: '测试总包合同',
                contract_amt: '100.00',
              },
            ],
            total: 1,
          };
        }
        if (url === '/api/options/orgs' && method === 'GET') {
          return { success: true, data: [{ value: 1, label: '现组织名' }] };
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
            fields={hintFields}
          />
        </AntdApp>
      </ConfigProvider>,
    );
    await screen.findByText('测试总包合同');

    fireEvent.click(screen.getByRole('button', { name: /新建总包合同/ }));
    expect(await screen.findByTestId('org-extra')).toHaveProperty(
      'textContent',
      '新建提示：保存后固化名称',
    );
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }));

    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    expect(await screen.findByTestId('org-extra')).toHaveProperty(
      'textContent',
      '快照:旧快照名',
    );
    expect(
      screen
        .getByLabelText('签约主体')
        .closest('.ant-select')
        ?.classList.contains('ant-select-disabled'),
    ).toBe(true);
  }, 45000);
});
