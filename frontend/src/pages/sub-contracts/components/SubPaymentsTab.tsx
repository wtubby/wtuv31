import { CheckCircleOutlined, PlusOutlined } from '@ant-design/icons';
import type { DescriptionsProps, TableProps } from 'antd';
import {
  App,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Table,
  Tag,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';
import { useContractWrite } from '@/components/contract-detail/useContractWrite';
import { enumColor, enumText, PAYMENT_STATUS } from '@/constants/enums';
import { formatCurrencyOrDash } from '@/utils/format';

export interface SubPaymentsTabProps {
  subContractId: number;
  canEdit: boolean;
  onChanged: () => void;
  refreshToken?: number;
  paidAmt?: string | null;
  appliedAmt?: string | null;
  baseAmt?: string | null;
  paidPct?: number | null;
}

interface PaymentRow {
  id: number;
  version: number;
  apply_date?: string | null;
  pay_date?: string | null;
  pay_amt?: string | number | null;
  status: string;
  payer_name?: string | null;
  payee_name?: string | null;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  remarks?: string | null;
}

interface CompanyAccountOption {
  value: number | string;
  label: string;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
}

interface ConfirmFormValues {
  pay_date: Dayjs;
}

interface CreateFormValues {
  apply_date?: Dayjs;
  pay_date?: Dayjs;
  pay_amt: number;
  account_picker?: number | string;
  acct_name?: string;
  acct_no?: string;
  acct_bank?: string;
  remarks?: string;
}

/** 分包付款记录 Tab：列表 + 行内确认付款 + 新增付款 */
const SubPaymentsTab: React.FC<SubPaymentsTabProps> = ({
  subContractId,
  canEdit,
  onChanged,
  refreshToken,
  paidAmt,
  appliedAmt,
  baseAmt,
  paidPct,
}) => {
  const { message } = App.useApp();
  const write = useContractWrite(message, onChanged);
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<PaymentRow | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmForm] = Form.useForm<ConfirmFormValues>();
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm] = Form.useForm<CreateFormValues>();
  const [companyAccounts, setCompanyAccounts] = useState<
    CompanyAccountOption[]
  >([]);

  const load = useCallback(async () => {
    if (!subContractId) return;
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: PaymentRow[] }>(
        '/api/pay',
        {
          method: 'GET',
          params: {
            current: 1,
            pageSize: 100,
            sub_contract_id: subContractId,
          },
        },
      );
      setRows(res.data ?? []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [subContractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const openConfirm = (row: PaymentRow) => {
    setConfirmTarget(row);
    confirmForm.setFieldsValue({ pay_date: dayjs() });
  };

  const handleConfirm = async () => {
    if (!confirmTarget) return;
    let values: ConfirmFormValues;
    try {
      values = await confirmForm.validateFields();
    } catch {
      return;
    }
    setConfirming(true);
    const ok = await write(`/api/pay/${confirmTarget.id}`, {
      method: 'PUT',
      data: {
        version: confirmTarget.version,
        pay_date: values.pay_date.format('YYYY-MM-DD'),
      },
      successText: '已确认付款',
    });
    setConfirming(false);
    if (ok) {
      setConfirmTarget(null);
      confirmForm.resetFields();
    }
  };

  const openCreate = () => {
    createForm.resetFields();
    setCreateOpen(true);
    request<{ success: boolean; data: CompanyAccountOption[] }>(
      `/api/options/company-accounts/${subContractId}`,
      { method: 'GET' },
    )
      .then((res) => setCompanyAccounts(res.data ?? []))
      .catch(() => setCompanyAccounts([]));
  };

  const handleAccountChange = (value: number | string | undefined) => {
    const option = companyAccounts.find((item) => item.value === value);
    if (!option) return;
    createForm.setFieldsValue({
      acct_name: option.acct_name ?? undefined,
      acct_no: option.acct_no ?? undefined,
      acct_bank: option.acct_bank ?? undefined,
    });
  };

  const handleCreate = async () => {
    let values: CreateFormValues;
    try {
      values = await createForm.validateFields();
    } catch {
      return;
    }
    setCreating(true);
    const ok = await write('/api/pay', {
      method: 'POST',
      data: {
        sub_contract_id: subContractId,
        apply_date: values.apply_date
          ? values.apply_date.format('YYYY-MM-DD')
          : undefined,
        pay_date: values.pay_date
          ? values.pay_date.format('YYYY-MM-DD')
          : undefined,
        pay_amt: values.pay_amt,
        acct_name: values.acct_name || undefined,
        acct_no: values.acct_no || undefined,
        acct_bank: values.acct_bank || undefined,
        remarks: values.remarks || undefined,
      },
      successText: '付款记录已新增',
    });
    setCreating(false);
    if (ok) {
      setCreateOpen(false);
      createForm.resetFields();
    }
  };

  const summaryItems: DescriptionsProps['items'] = [
    {
      key: 'paid',
      label: '已付款合计',
      children: formatCurrencyOrDash(paidAmt),
    },
    {
      key: 'applied',
      label: '在途申请',
      children: formatCurrencyOrDash(appliedAmt),
    },
    {
      key: 'base',
      label: '核算基准',
      children: formatCurrencyOrDash(baseAmt),
    },
    {
      key: 'pct',
      label: '付款比例',
      children:
        paidPct === null || paidPct === undefined
          ? '-'
          : `${paidPct.toFixed(2)}%`,
    },
  ];

  const columns: TableProps<PaymentRow>['columns'] = [
    {
      title: '申请日期',
      dataIndex: 'apply_date',
      width: 100,
      render: (_, record) => record.apply_date ?? '-',
    },
    {
      title: '付款日期',
      dataIndex: 'pay_date',
      width: 100,
      render: (_, record) => record.pay_date ?? '-',
    },
    {
      title: '付款金额',
      dataIndex: 'pay_amt',
      width: 120,
      align: 'right',
      render: (_, record) => record.pay_amt ?? '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 88,
      render: (_, record) => (
        <Tag color={enumColor(PAYMENT_STATUS, record.status)}>
          {enumText(PAYMENT_STATUS, record.status, record.status ?? '-')}
        </Tag>
      ),
    },
    {
      title: '收款方',
      dataIndex: 'payee_name',
      width: 150,
      ellipsis: true,
      render: (_, record) => record.payee_name || '-',
    },
    {
      title: '收款账户',
      dataIndex: 'acct_name',
      width: 190,
      render: (_, record) => {
        const lines = [
          record.acct_name,
          record.acct_bank,
          record.acct_no,
        ].filter(Boolean);
        if (lines.length === 0) return '-';
        return (
          <Flex vertical>
            {record.acct_name ? (
              <Typography.Text ellipsis>{record.acct_name}</Typography.Text>
            ) : null}
            {record.acct_bank ? (
              <Typography.Text type="secondary" ellipsis>
                {record.acct_bank}
              </Typography.Text>
            ) : null}
            {record.acct_no ? (
              <Typography.Text type="secondary" ellipsis>
                {String(record.acct_no).length > 4
                  ? `尾号 ${String(record.acct_no).slice(-4)}`
                  : String(record.acct_no)}
              </Typography.Text>
            ) : null}
          </Flex>
        );
      },
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 140,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
    ...(canEdit
      ? [
          {
            title: '操作',
            key: 'actions',
            width: 100,
            render: (_: unknown, record: PaymentRow) =>
              record.status === 'applied' ? (
                <Button
                  type="link"
                  size="small"
                  icon={<CheckCircleOutlined />}
                  onClick={() => openConfirm(record)}
                >
                  确认付款
                </Button>
              ) : (
                '-'
              ),
          } as NonNullable<TableProps<PaymentRow>['columns']>[number],
        ]
      : []),
  ];

  const confirmApplyDate = confirmTarget?.apply_date
    ? dayjs(confirmTarget.apply_date)
    : null;

  return (
    <Flex vertical gap={12}>
      <Card variant="borderless" styles={{ body: { padding: '12px 16px' } }}>
        <Flex justify="space-between" align="center" gap={12} wrap>
          <Descriptions
            size="small"
            colon={false}
            column={{ xs: 1, sm: 2, lg: 4 }}
            items={summaryItems}
          />
          {canEdit ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新增付款
            </Button>
          ) : null}
        </Flex>
      </Card>

      <Card variant="borderless" styles={{ body: { padding: 16 } }}>
        <Table<PaymentRow>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          columns={columns}
          scroll={{ x: 'max-content' }}
          pagination={
            rows.length > 10 ? { pageSize: 10, showSizeChanger: false } : false
          }
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="暂无付款记录"
              />
            ),
          }}
        />
      </Card>

      <Modal
        title="确认付款"
        open={Boolean(confirmTarget)}
        confirmLoading={confirming}
        okText="确认付款"
        cancelText="取消"
        onOk={handleConfirm}
        onCancel={() => setConfirmTarget(null)}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Form form={confirmForm} layout="vertical">
          <Form.Item label="申请日期">
            <Input value={confirmTarget?.apply_date ?? '-'} disabled />
          </Form.Item>
          <Form.Item label="付款金额">
            <Input value={confirmTarget?.pay_amt ?? '-'} disabled />
          </Form.Item>
          <Form.Item
            name="pay_date"
            label="实际付款日期"
            rules={[{ required: true, message: '请选择实际付款日期' }]}
          >
            <DatePicker
              style={{ width: '100%' }}
              disabledDate={(current) =>
                confirmApplyDate
                  ? current.isBefore(confirmApplyDate, 'day')
                  : false
              }
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="新增付款"
        open={createOpen}
        width={640}
        confirmLoading={creating}
        okText="保存"
        cancelText="取消"
        onOk={handleCreate}
        onCancel={() => setCreateOpen(false)}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Form form={createForm} layout="vertical">
          <Flex gap={12} wrap>
            <Form.Item
              name="apply_date"
              label="申请日期（可选）"
              style={{ flex: 1, minWidth: 200 }}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="pay_date"
              label="付款日期（可选）"
              style={{ flex: 1, minWidth: 200 }}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Flex>
          <Flex gap={12} wrap>
            <Form.Item
              name="pay_amt"
              label="付款金额"
              rules={[{ required: true, message: '请输入付款金额' }]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <InputNumber
                style={{ width: '100%' }}
                min={0.01}
                precision={2}
                placeholder="请输入付款金额"
              />
            </Form.Item>
            <Form.Item
              name="account_picker"
              label="收款账户（选择后自动填充）"
              style={{ flex: 1, minWidth: 200 }}
            >
              <Select
                allowClear
                options={companyAccounts}
                placeholder="选择银行账户"
                onChange={(value) => handleAccountChange(value)}
              />
            </Form.Item>
          </Flex>
          <Flex gap={12} wrap>
            <Form.Item
              name="acct_name"
              label="账户名称"
              style={{ flex: 1, minWidth: 200 }}
            >
              <Input />
            </Form.Item>
            <Form.Item
              name="acct_no"
              label="收款账号"
              style={{ flex: 1, minWidth: 200 }}
            >
              <Input />
            </Form.Item>
            <Form.Item
              name="acct_bank"
              label="开户银行"
              style={{ flex: 1, minWidth: 200 }}
            >
              <Input />
            </Form.Item>
          </Flex>
          <Form.Item name="remarks" label="备注">
            <Input.TextArea rows={2} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </Flex>
  );
};

export default SubPaymentsTab;
