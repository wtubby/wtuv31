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
import type { EnumDict } from '@/constants/enums';
import { enumColor, enumText } from '@/constants/enums';
import { formatCurrencyOrDash } from '@/utils/format';
import { useContractWrite } from './useContractWrite';

export interface CashFlowTabConfig {
  /** 接口前缀：/api/receive 或 /api/pay */
  apiBase: string;
  /** 关联合同字段：main_contract_id 或 sub_contract_id */
  contractField: 'main_contract_id' | 'sub_contract_id';
  /** 合同 ID */
  contractId: number;
  /** 到账/付款日期字段名 */
  dateField: 'rec_date' | 'pay_date';
  /** 金额字段名 */
  amountField: 'rec_amt' | 'pay_amt';
  /** 对方名称字段：收款=付款方 payer_name；付款=收款方 vendor_name（合同分包单位派生） */
  partyField: 'payer_name' | 'vendor_name';
  /** 状态字典 */
  statusDict: EnumDict;
  /** 账户选项接口（含合同 ID） */
  accountsUrl: string;
  /** 合同付款方缺省值接口（返回 { payer_name }） */
  partiesUrl?: string;
  /** 申请/请款日期是否必填 */
  applyDateRequired: boolean;
  /** 日期先后提示文案 */
  dateBeforeMessage: string;
  /** 记录类型名称（收款记录 / 付款记录） */
  recordLabel: string;
  /** 对方列标题（付款方 / 收款方） */
  partyLabel: string;
  /** 申请日期列标题（请款日期 / 申请日期） */
  applyDateLabel: string;
  /** 实际日期列标题（到账日期 / 付款日期） */
  dateLabel: string;
  /** 金额列标题（收款金额 / 付款金额） */
  amountLabel: string;
  /** 已完成金额合计标签（已到账合计 / 已付款合计） */
  totalLabel: string;
  /** 在途金额标签（在途请款 / 在途申请） */
  appliedLabel: string;
  /** 完成比例标签（到账比例 / 付款比例） */
  pctLabel: string;
  /** 确认动作文案（确认到账 / 确认付款） */
  confirmText: string;
  /** 新增动作文案（新增收款 / 新增付款） */
  createText: string;
}

export interface CashFlowTabProps {
  config: CashFlowTabConfig;
  canEdit: boolean;
  onChanged: () => void;
  refreshToken?: number;
  /** 已完成金额合计 */
  totalAmt?: string | null;
  /** 在途金额 */
  appliedAmt?: string | null;
  /** 核算基准 */
  baseAmt?: string | null;
  /** 完成比例（%） */
  totalPct?: number | null;
}

interface CashFlowRow {
  id: number;
  version: number;
  apply_date?: string | null;
  rec_date?: string | null;
  pay_date?: string | null;
  rec_amt?: string | number | null;
  pay_amt?: string | number | null;
  status: string;
  payer_name?: string | null;
  /** 付款记录的收款方：由分包合同分包单位派生 */
  vendor_name?: string | null;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  remarks?: string | null;
}

interface AccountOption {
  value: number | string;
  label: string;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
}

interface ConfirmFormValues {
  rec_date?: Dayjs;
  pay_date?: Dayjs;
}

interface CreateFormValues {
  apply_date?: Dayjs;
  rec_date?: Dayjs;
  pay_date?: Dayjs;
  amount: number;
  payer_name?: string;
  account_picker?: number | string;
  acct_name?: string;
  acct_no?: string;
  acct_bank?: string;
  remarks?: string;
}

/** 合同付款方缺省值 */
interface ContractParties {
  payer_name?: string | null;
}

/** 合同详情内的收/付款记录 Tab（收款与付款共用，差异由 config 声明） */
const CashFlowTab: React.FC<CashFlowTabProps> = ({
  config,
  canEdit,
  onChanged,
  refreshToken,
  totalAmt,
  appliedAmt,
  baseAmt,
  totalPct,
}) => {
  const { message } = App.useApp();
  const write = useContractWrite(message, onChanged);
  const [rows, setRows] = useState<CashFlowRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<CashFlowRow | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmForm] = Form.useForm<ConfirmFormValues>();
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm] = Form.useForm<CreateFormValues>();
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  // 已从台账选定账户：账户三项为只读快照
  const accountPicked = Boolean(Form.useWatch('account_picker', createForm));

  const load = useCallback(async () => {
    if (!config.contractId) return;
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: CashFlowRow[] }>(
        config.apiBase,
        {
          method: 'GET',
          params: {
            current: 1,
            pageSize: 100,
            [config.contractField]: config.contractId,
          },
        },
      );
      setRows(res.data ?? []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [config.apiBase, config.contractField, config.contractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const openConfirm = (row: CashFlowRow) => {
    setConfirmTarget(row);
    confirmForm.setFieldsValue({ [config.dateField]: dayjs() });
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
    const ok = await write(`${config.apiBase}/${confirmTarget.id}`, {
      method: 'PUT',
      data: {
        version: confirmTarget.version,
        [config.dateField]: values[config.dateField]?.format('YYYY-MM-DD'),
      },
      successText: config.confirmText,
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
    request<{ success: boolean; data: AccountOption[] }>(config.accountsUrl, {
      method: 'GET',
    })
      .then((res) => setAccounts(res.data ?? []))
      .catch(() => setAccounts([]));
    // 预填合同付款方作为缺省值，用户可改为实际付款方（如第三方代付/银行代付）
    if (config.partiesUrl) {
      request<{ success: boolean; data: ContractParties | null }>(
        config.partiesUrl,
        { method: 'GET' },
      )
        .then((res) => {
          const parties = res.data;
          if (!parties) return;
          createForm.setFieldsValue({
            payer_name: parties.payer_name ?? undefined,
          });
        })
        .catch(() => undefined);
    }
  };

  const handleAccountChange = (value: number | string | undefined) => {
    const option = accounts.find((item) => item.value === value);
    if (!option) {
      // 清空选择时同步清空账户快照（转为未登记账户手工录入）
      createForm.setFieldsValue({
        acct_name: undefined,
        acct_no: undefined,
        acct_bank: undefined,
      });
      return;
    }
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
    const ok = await write(config.apiBase, {
      method: 'POST',
      data: {
        [config.contractField]: config.contractId,
        apply_date: values.apply_date?.format('YYYY-MM-DD'),
        [config.dateField]: values[config.dateField]?.format('YYYY-MM-DD'),
        [config.amountField]: values.amount,
        payer_name: values.payer_name,
        acct_name: values.acct_name || undefined,
        acct_no: values.acct_no || undefined,
        acct_bank: values.acct_bank || undefined,
        remarks: values.remarks || undefined,
      },
      successText: `${config.recordLabel}已新增`,
    });
    setCreating(false);
    if (ok) {
      setCreateOpen(false);
      createForm.resetFields();
    }
  };

  const summaryItems: DescriptionsProps['items'] = [
    {
      key: 'total',
      label: config.totalLabel,
      children: formatCurrencyOrDash(totalAmt),
    },
    {
      key: 'applied',
      label: config.appliedLabel,
      children: formatCurrencyOrDash(appliedAmt),
    },
    {
      key: 'base',
      label: '核算基准',
      children: formatCurrencyOrDash(baseAmt),
    },
    {
      key: 'pct',
      label: config.pctLabel,
      children:
        totalPct === null || totalPct === undefined
          ? '-'
          : `${totalPct.toFixed(2)}%`,
    },
  ];

  const columns: TableProps<CashFlowRow>['columns'] = [
    {
      title: config.applyDateLabel,
      dataIndex: 'apply_date',
      width: 100,
      render: (_, record) => record.apply_date ?? '-',
    },
    {
      title: config.dateLabel,
      dataIndex: config.dateField,
      width: 100,
      render: (_, record) => record[config.dateField] ?? '-',
    },
    {
      title: config.amountLabel,
      dataIndex: config.amountField,
      width: 120,
      align: 'right',
      render: (_, record) => record[config.amountField] ?? '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 88,
      render: (_, record) => (
        <Tag color={enumColor(config.statusDict, record.status)}>
          {enumText(config.statusDict, record.status, record.status ?? '-')}
        </Tag>
      ),
    },
    {
      title: config.partyLabel,
      dataIndex: config.partyField,
      width: 150,
      ellipsis: true,
      render: (_, record) => record[config.partyField] || '-',
    },
    {
      title: '收款账户',
      dataIndex: 'acct_name',
      width: 190,
      render: (_, record) => {
        // 账户户名与已展示的对方名称一致时不再重复展示，仅在与对方不同（例外场景）时出现
        const showAcctName =
          Boolean(record.acct_name) &&
          record.acct_name !== record[config.partyField];
        const hasAccount = Boolean(
          record.acct_name || record.acct_bank || record.acct_no,
        );
        if (!hasAccount) return '-';
        return (
          <Flex vertical>
            {showAcctName ? (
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
            render: (_: unknown, record: CashFlowRow) =>
              record.status === 'applied' ? (
                <Button
                  type="link"
                  size="small"
                  icon={<CheckCircleOutlined />}
                  onClick={() => openConfirm(record)}
                >
                  {config.confirmText}
                </Button>
              ) : (
                '-'
              ),
          } as NonNullable<TableProps<CashFlowRow>['columns']>[number],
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
              {config.createText}
            </Button>
          ) : null}
        </Flex>
      </Card>

      <Card variant="borderless" styles={{ body: { padding: 16 } }}>
        <Table<CashFlowRow>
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
                description={`暂无${config.recordLabel}`}
              />
            ),
          }}
        />
      </Card>

      <Modal
        title={config.confirmText}
        open={Boolean(confirmTarget)}
        confirmLoading={confirming}
        okText={config.confirmText}
        cancelText="取消"
        onOk={handleConfirm}
        onCancel={() => setConfirmTarget(null)}
        destroyOnHidden
        mask={{ closable: false }}
      >
        <Form form={confirmForm} layout="vertical">
          <Form.Item label={config.applyDateLabel}>
            <Input value={confirmTarget?.apply_date ?? '-'} disabled />
          </Form.Item>
          <Form.Item label={config.amountLabel}>
            <Input
              value={confirmTarget?.[config.amountField] ?? '-'}
              disabled
            />
          </Form.Item>
          <Form.Item
            name={config.dateField}
            label={config.dateLabel}
            rules={[{ required: true, message: `请选择${config.dateLabel}` }]}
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
        title={config.createText}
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
              label={config.applyDateLabel}
              rules={
                config.applyDateRequired
                  ? [
                      {
                        required: true,
                        message: `请选择${config.applyDateLabel}`,
                      },
                    ]
                  : []
              }
              style={{ flex: 1, minWidth: 200 }}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name={config.dateField}
              label={`${config.dateLabel}（可选）`}
              dependencies={['apply_date']}
              rules={[
                ({ getFieldValue }) => ({
                  validator: (_, value) => {
                    const applyDate = getFieldValue('apply_date');
                    return value &&
                      applyDate &&
                      value.isBefore(applyDate, 'day')
                      ? Promise.reject(new Error(config.dateBeforeMessage))
                      : Promise.resolve();
                  },
                }),
              ]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Flex>
          <Flex gap={12} wrap>
            <Form.Item
              name="amount"
              label={config.amountLabel}
              rules={[
                { required: true, message: `请输入${config.amountLabel}` },
              ]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <InputNumber
                style={{ width: '100%' }}
                min={0.01}
                precision={2}
                placeholder={`请输入${config.amountLabel}`}
              />
            </Form.Item>
            <Form.Item
              name="account_picker"
              label="收款账户（选择后自动填充）"
              style={{ flex: 1, minWidth: 200 }}
            >
              <Select
                allowClear
                options={accounts}
                placeholder="选择银行账户"
                onChange={(value) => handleAccountChange(value)}
              />
            </Form.Item>
          </Flex>
          <Flex gap={12} wrap>
            <Form.Item
              name="payer_name"
              label="付款方名称"
              rules={[{ required: true, message: '请填写付款方名称' }]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <Input
                maxLength={200}
                placeholder="实际付款方（默认为合同付款方，可改为第三方代付/银行代付）"
              />
            </Form.Item>
          </Flex>
          <Flex gap={12} wrap>
            <Form.Item
              name="acct_name"
              label="账户名称"
              dependencies={['acct_no', 'acct_bank']}
              rules={[
                ({ getFieldValue }) => ({
                  validator: (_, value) => {
                    const acctNo = String(
                      getFieldValue('acct_no') ?? '',
                    ).trim();
                    const acctBank = String(
                      getFieldValue('acct_bank') ?? '',
                    ).trim();
                    if (!String(value ?? '').trim() && (acctNo || acctBank)) {
                      return Promise.reject(
                        new Error('填写收款账号或开户银行时必须填写账户名称'),
                      );
                    }
                    return Promise.resolve();
                  },
                }),
              ]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <Input
                readOnly={accountPicked}
                placeholder="选择收款账户后自动带出；批量代付/现金等可留空"
              />
            </Form.Item>
            <Form.Item
              name="acct_no"
              label="收款账号"
              style={{ flex: 1, minWidth: 200 }}
            >
              <Input
                readOnly={accountPicked}
                placeholder="选择收款账户后自动带出"
              />
            </Form.Item>
            <Form.Item
              name="acct_bank"
              label="开户银行"
              style={{ flex: 1, minWidth: 200 }}
            >
              <Input
                readOnly={accountPicked}
                placeholder="选择收款账户后自动带出"
              />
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

export default CashFlowTab;
