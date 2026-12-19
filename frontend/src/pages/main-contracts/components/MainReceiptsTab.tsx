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
import { enumColor, enumText, RECEIPT_STATUS } from '@/constants/enums';
import { formatCurrencyOrDash } from '@/utils/format';

export interface MainReceiptsTabProps {
  mainContractId: number;
  canEdit: boolean;
  onChanged: () => void;
  refreshToken?: number;
  receivedAmt?: string | null;
  appliedAmt?: string | null;
  baseAmt?: string | null;
  receivedPct?: number | null;
}

interface ReceiptRow {
  id: number;
  version: number;
  apply_date?: string | null;
  rec_date?: string | null;
  rec_amt?: string | number | null;
  status: string;
  payer_name?: string | null;
  payee_name?: string | null;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  remarks?: string | null;
}

interface OrgAccountOption {
  value: number | string;
  label: string;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
}

interface ConfirmFormValues {
  rec_date: Dayjs;
}

interface CreateFormValues {
  apply_date: Dayjs;
  rec_date?: Dayjs;
  rec_amt: number;
  account_picker?: number | string;
  acct_name?: string;
  acct_no?: string;
  acct_bank?: string;
  remarks?: string;
}

/** 总包收款记录 Tab：列表 + 行内确认到账 + 新增收款 */
const MainReceiptsTab: React.FC<MainReceiptsTabProps> = ({
  mainContractId,
  canEdit,
  onChanged,
  refreshToken,
  receivedAmt,
  appliedAmt,
  baseAmt,
  receivedPct,
}) => {
  const { message } = App.useApp();
  const write = useContractWrite(message, onChanged);
  const [rows, setRows] = useState<ReceiptRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<ReceiptRow | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmForm] = Form.useForm<ConfirmFormValues>();
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm] = Form.useForm<CreateFormValues>();
  const [orgAccounts, setOrgAccounts] = useState<OrgAccountOption[]>([]);

  const load = useCallback(async () => {
    if (!mainContractId) return;
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: ReceiptRow[] }>(
        '/api/receive',
        {
          method: 'GET',
          params: {
            current: 1,
            pageSize: 100,
            main_contract_id: mainContractId,
          },
        },
      );
      setRows(res.data ?? []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [mainContractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const openConfirm = (row: ReceiptRow) => {
    setConfirmTarget(row);
    confirmForm.setFieldsValue({ rec_date: dayjs() });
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
    const ok = await write(`/api/receive/${confirmTarget.id}`, {
      method: 'PUT',
      data: {
        version: confirmTarget.version,
        rec_date: values.rec_date.format('YYYY-MM-DD'),
      },
      successText: '已确认到账',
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
    request<{ success: boolean; data: OrgAccountOption[] }>(
      `/api/options/org-accounts/${mainContractId}`,
      { method: 'GET' },
    )
      .then((res) => setOrgAccounts(res.data ?? []))
      .catch(() => setOrgAccounts([]));
  };

  const handleAccountChange = (value: number | string | undefined) => {
    const option = orgAccounts.find((item) => item.value === value);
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
    const ok = await write('/api/receive', {
      method: 'POST',
      data: {
        main_contract_id: mainContractId,
        apply_date: values.apply_date.format('YYYY-MM-DD'),
        rec_date: values.rec_date
          ? values.rec_date.format('YYYY-MM-DD')
          : undefined,
        rec_amt: values.rec_amt,
        acct_name: values.acct_name || undefined,
        acct_no: values.acct_no || undefined,
        acct_bank: values.acct_bank || undefined,
        remarks: values.remarks || undefined,
      },
      successText: '收款记录已新增',
    });
    setCreating(false);
    if (ok) {
      setCreateOpen(false);
      createForm.resetFields();
    }
  };

  const summaryItems: DescriptionsProps['items'] = [
    {
      key: 'received',
      label: '已到账合计',
      children: formatCurrencyOrDash(receivedAmt),
    },
    {
      key: 'applied',
      label: '在途请款',
      children: formatCurrencyOrDash(appliedAmt),
    },
    {
      key: 'base',
      label: '核算基准',
      children: formatCurrencyOrDash(baseAmt),
    },
    {
      key: 'pct',
      label: '到账比例',
      children:
        receivedPct === null || receivedPct === undefined
          ? '-'
          : `${receivedPct.toFixed(2)}%`,
    },
  ];

  const columns: TableProps<ReceiptRow>['columns'] = [
    {
      title: '请款日期',
      dataIndex: 'apply_date',
      width: 100,
      render: (_, record) => record.apply_date ?? '-',
    },
    {
      title: '到账日期',
      dataIndex: 'rec_date',
      width: 100,
      render: (_, record) => record.rec_date ?? '-',
    },
    {
      title: '收款金额',
      dataIndex: 'rec_amt',
      width: 120,
      align: 'right',
      render: (_, record) => record.rec_amt ?? '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 88,
      render: (_, record) => (
        <Tag color={enumColor(RECEIPT_STATUS, record.status)}>
          {enumText(RECEIPT_STATUS, record.status, record.status ?? '-')}
        </Tag>
      ),
    },
    {
      title: '付款方',
      dataIndex: 'payer_name',
      width: 150,
      ellipsis: true,
      render: (_, record) => record.payer_name || '-',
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
            render: (_: unknown, record: ReceiptRow) =>
              record.status === 'applied' ? (
                <Button
                  type="link"
                  size="small"
                  icon={<CheckCircleOutlined />}
                  onClick={() => openConfirm(record)}
                >
                  确认到账
                </Button>
              ) : (
                '-'
              ),
          } as NonNullable<TableProps<ReceiptRow>['columns']>[number],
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
              新增收款
            </Button>
          ) : null}
        </Flex>
      </Card>

      <Card variant="borderless" styles={{ body: { padding: 16 } }}>
        <Table<ReceiptRow>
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
                description="暂无收款记录"
              />
            ),
          }}
        />
      </Card>

      <Modal
        title="确认到账"
        open={Boolean(confirmTarget)}
        confirmLoading={confirming}
        okText="确认到账"
        cancelText="取消"
        onOk={handleConfirm}
        onCancel={() => setConfirmTarget(null)}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Form form={confirmForm} layout="vertical">
          <Form.Item label="请款日期">
            <Input value={confirmTarget?.apply_date ?? '-'} disabled />
          </Form.Item>
          <Form.Item label="收款金额">
            <Input value={confirmTarget?.rec_amt ?? '-'} disabled />
          </Form.Item>
          <Form.Item
            name="rec_date"
            label="实际到账日期"
            rules={[{ required: true, message: '请选择实际到账日期' }]}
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
        title="新增收款"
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
              label="请款日期"
              rules={[{ required: true, message: '请选择请款日期' }]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="rec_date"
              label="到账日期（可选）"
              style={{ flex: 1, minWidth: 200 }}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Flex>
          <Flex gap={12} wrap>
            <Form.Item
              name="rec_amt"
              label="收款金额"
              rules={[{ required: true, message: '请输入收款金额' }]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <InputNumber
                style={{ width: '100%' }}
                min={0.01}
                precision={2}
                placeholder="请输入收款金额"
              />
            </Form.Item>
            <Form.Item
              name="account_picker"
              label="收款账户（选择后自动填充）"
              style={{ flex: 1, minWidth: 200 }}
            >
              <Select
                allowClear
                options={orgAccounts}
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

export default MainReceiptsTab;
