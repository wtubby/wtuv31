import { PlusOutlined } from '@ant-design/icons';
import type { DescriptionsProps, TableProps } from 'antd';
import {
  App,
  Button,
  Card,
  DatePicker,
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
import type { Dayjs } from 'dayjs';
import { type Key, useCallback, useEffect, useState } from 'react';
import { request } from '@/api/request';
import type { EnumDict } from '@/constants/enums';
import { enumColor, enumText } from '@/constants/enums';
import { createAccountRules } from '@/utils/account';
import { formatCurrencyOrDash } from '@/utils/format';
import ContractTabSummary from './ContractTabSummary';
import { useContractWrite } from './useContractWrite';

/** 数据来源：接口、合同外键、下拉选项与状态字典 */
export interface CashFlowSourceConfig {
  /** 接口前缀：/api/receive 或 /api/pay */
  apiBase: string;
  /** 关联合同字段：main_contract_id 或 sub_contract_id */
  contractField: 'main_contract_id' | 'sub_contract_id';
  /** 账户台账选项接口（我方组织账户 / 分包单位账户） */
  accountsUrl: (contractId: number) => string;
  /** 合同付款方缺省值接口（返回 { payer_name }） */
  partiesUrl: (contractId: number) => string;
  /** 状态字典 */
  statusDict: EnumDict;
  /** 已完成状态值（收款 received / 付款 paid） */
  completedStatus: 'received' | 'paid';
}

/** 字段映射：两表列名差异只体现在这里 */
export interface CashFlowFieldsConfig {
  /** 申请/请款日期列（两表同名） */
  applyDate: 'apply_date';
  /** 实际日期列：到账日期 rec_date / 付款日期 pay_date */
  date: 'rec_date' | 'pay_date';
  /** 金额列：收款 rec_amt / 付款 pay_amt */
  amount: 'rec_amt' | 'pay_amt';
  /** 第一行名称列（两表均为 payer_name）：第一行显示该字段，第二行显示收款账户名称 acct_name */
  party: 'payer_name';
}

/** 界面文案 */
export interface CashFlowLabelsConfig {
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
  /** 新增表单：付款方输入项 label */
  partyInputLabel: string;
  /** 新增表单：付款方输入项 placeholder */
  partyInputPlaceholder: string;
}

/** 行为开关 */
export interface CashFlowBehaviorConfig {
  /** 新增表单中申请/请款日期是否必填 */
  applyDateRequired: boolean;
  /** 列表与确认弹窗是否展示申请/请款日期 */
  showApplyDate: boolean;
  /** 新增表单金额是否允许负数（付款支持退回冲账） */
  allowNegativeAmount: boolean;
  /** 实际日期早于申请日期时的提示文案 */
  dateBeforeMessage: string;
}

export interface CashFlowTabConfig {
  source: CashFlowSourceConfig;
  fields: CashFlowFieldsConfig;
  labels: CashFlowLabelsConfig;
  behavior: CashFlowBehaviorConfig;
}

export interface CashFlowTabProps {
  config: CashFlowTabConfig;
  contractId: number;
  canEdit: boolean;
  onChanged: () => void;
  refreshToken?: number;
  /** 在途金额（全量，不随多选变化） */
  appliedAmt?: string | null;
  /** 核算基准（比例分母） */
  baseAmt?: string | null;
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

/**
 * 合同详情内的收/付款记录 Tab：
 * 收款与付款共用同一套渲染与交互，全部差异由 config（数据源 / 字段映射 / 文案 / 行为开关）声明
 */
const CashFlowTab: React.FC<CashFlowTabProps> = ({
  config,
  contractId,
  canEdit,
  onChanged,
  refreshToken,
  appliedAmt,
  baseAmt,
}) => {
  const { source, fields, labels, behavior } = config;
  const { message } = App.useApp();
  const write = useContractWrite(message, onChanged);
  const [rows, setRows] = useState<CashFlowRow[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm] = Form.useForm<CreateFormValues>();
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  // 已从台账选定账户：账户三项为只读快照
  const accountPicked = Boolean(Form.useWatch('account_picker', createForm));

  const load = useCallback(async () => {
    if (!contractId) return;
    setLoading(true);
    try {
      const res = await request<{ success: boolean; data: CashFlowRow[] }>(
        source.apiBase,
        {
          method: 'GET',
          params: {
            current: 1,
            pageSize: 100,
            [source.contractField]: contractId,
          },
        },
      );
      const list = res.data ?? [];
      setRows(list);
      // 默认全选当前列表
      setSelectedRowKeys(list.map((row) => row.id));
    } catch {
      setRows([]);
      setSelectedRowKeys([]);
    } finally {
      setLoading(false);
    }
  }, [source.apiBase, source.contractField, contractId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const openCreate = () => {
    createForm.resetFields();
    setCreateOpen(true);
    request<{ success: boolean; data: AccountOption[] }>(
      source.accountsUrl(contractId),
      { method: 'GET' },
    )
      .then((res) => setAccounts(res.data ?? []))
      .catch(() => setAccounts([]));
    // 预填合同付款方作为缺省值，用户可改为实际付款方（如第三方代付/银行代付）
    request<{ success: boolean; data: ContractParties | null }>(
      source.partiesUrl(contractId),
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
    const ok = await write(source.apiBase, {
      method: 'POST',
      data: {
        [source.contractField]: contractId,
        [fields.applyDate]: values.apply_date?.format('YYYY-MM-DD'),
        [fields.date]: values[fields.date]?.format('YYYY-MM-DD'),
        [fields.amount]: values.amount,
        payer_name: values.payer_name,
        acct_name: values.acct_name || undefined,
        acct_no: values.acct_no || undefined,
        acct_bank: values.acct_bank || undefined,
        remarks: values.remarks || undefined,
      },
      successText: `${labels.recordLabel}已新增`,
    });
    setCreating(false);
    if (ok) {
      setCreateOpen(false);
      createForm.resetFields();
    }
  };

  // 已完成合计与完成比例按当前多选记录汇总（仅统计已完成状态），比例分母为核算基准
  const selectedKeySet = new Set(selectedRowKeys.map((key) => String(key)));
  const selectedCompletedAmt = rows.reduce((sum, row) => {
    if (
      !selectedKeySet.has(String(row.id)) ||
      row.status !== source.completedStatus
    ) {
      return sum;
    }
    const amount = Number(row[fields.amount]);
    return Number.isFinite(amount) ? sum + amount : sum;
  }, 0);
  const baseNum = Number(baseAmt);
  const selectedPct =
    baseAmt === null || baseAmt === undefined || !(baseNum > 0)
      ? null
      : Number(((selectedCompletedAmt / baseNum) * 100).toFixed(2));

  const summaryItems: DescriptionsProps['items'] = [
    {
      key: 'total',
      label: labels.totalLabel,
      children: formatCurrencyOrDash(selectedCompletedAmt),
    },
    {
      key: 'applied',
      label: labels.appliedLabel,
      children: formatCurrencyOrDash(appliedAmt),
    },
    {
      key: 'base',
      label: '核算基准',
      children: formatCurrencyOrDash(baseAmt),
    },
    {
      key: 'pct',
      label: labels.pctLabel,
      children: selectedPct === null ? '-' : `${selectedPct.toFixed(2)}%`,
    },
  ];

  const columns: TableProps<CashFlowRow>['columns'] = [
    ...(behavior.showApplyDate
      ? [
          {
            title: labels.applyDateLabel,
            dataIndex: fields.applyDate,
            width: 96,
            align: 'center',
            render: (_: unknown, record: CashFlowRow) =>
              record[fields.applyDate] ?? '-',
          } as NonNullable<TableProps<CashFlowRow>['columns']>[number],
        ]
      : []),
    {
      title: labels.dateLabel,
      dataIndex: fields.date,
      width: 96,
      align: 'center',
      render: (_, record) => record[fields.date] ?? '-',
    },
    {
      title: labels.amountLabel,
      dataIndex: fields.amount,
      width: 120,
      align: 'right',
      render: (_, record) => {
        const value = record[fields.amount];
        if (value === null || value === undefined) return '-';
        return (
          <Typography.Text type={Number(value) < 0 ? 'danger' : undefined}>
            {value}
          </Typography.Text>
        );
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 72,
      align: 'center',
      render: (_, record) => (
        <Tag color={enumColor(source.statusDict, record.status)}>
          {enumText(source.statusDict, record.status, record.status ?? '-')}
        </Tag>
      ),
    },
    {
      title: labels.partyLabel,
      dataIndex: fields.party,
      width: 150,
      render: (_, record) => (
        // 第一行对方名称，第二行收款账户名称（户名）
        <Flex vertical style={{ minWidth: 0 }}>
          <Typography.Text ellipsis>
            {record[fields.party] || '-'}
          </Typography.Text>
          <Typography.Text type="secondary" ellipsis>
            {record.acct_name || '-'}
          </Typography.Text>
        </Flex>
      ),
    },
    {
      title: '收款账户',
      dataIndex: 'acct_name',
      width: 190,
      render: (_, record) => (
        // 第一行开户银行，第二行账号
        <Flex vertical style={{ minWidth: 0 }}>
          <Typography.Text ellipsis>{record.acct_bank || '-'}</Typography.Text>
          <Typography.Text
            type="secondary"
            ellipsis={record.acct_no ? { tooltip: record.acct_no } : false}
          >
            {record.acct_no || '-'}
          </Typography.Text>
        </Flex>
      ),
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 140,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
  ];

  return (
    <Flex vertical gap={12}>
      <ContractTabSummary
        items={summaryItems}
        extra={
          canEdit ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              {labels.createText}
            </Button>
          ) : null
        }
      />

      <Card variant="borderless" styles={{ body: { padding: 16 } }}>
        <Table<CashFlowRow>
          rowKey="id"
          size="small"
          loading={loading}
          dataSource={rows}
          columns={columns}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys),
            columnWidth: 40,
          }}
          scroll={{ x: 'max-content' }}
          pagination={
            rows.length > 10 ? { pageSize: 10, showSizeChanger: false } : false
          }
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={`暂无${labels.recordLabel}`}
              />
            ),
          }}
        />
      </Card>

      <Modal
        title={labels.createText}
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
              name={fields.applyDate}
              label={labels.applyDateLabel}
              rules={
                behavior.applyDateRequired
                  ? [
                      {
                        required: true,
                        message: `请选择${labels.applyDateLabel}`,
                      },
                    ]
                  : []
              }
              style={{ flex: 1, minWidth: 200 }}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name={fields.date}
              label={`${labels.dateLabel}（可选）`}
              dependencies={[fields.applyDate]}
              rules={[
                ({ getFieldValue }) => ({
                  validator: (_, value) => {
                    const applyDate = getFieldValue(fields.applyDate);
                    return value &&
                      applyDate &&
                      value.isBefore(applyDate, 'day')
                      ? Promise.reject(new Error(behavior.dateBeforeMessage))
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
              label={labels.amountLabel}
              rules={[
                { required: true, message: `请输入${labels.amountLabel}` },
                ...(behavior.allowNegativeAmount
                  ? [
                      {
                        validator: (_: unknown, value: unknown) =>
                          Number(value) === 0
                            ? Promise.reject(
                                new Error(`${labels.amountLabel}不能为 0`),
                              )
                            : Promise.resolve(),
                      },
                    ]
                  : []),
              ]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <InputNumber
                style={{ width: '100%' }}
                min={behavior.allowNegativeAmount ? undefined : 0.01}
                precision={2}
                placeholder={`请输入${labels.amountLabel}`}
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
              label={labels.partyInputLabel}
              rules={[
                {
                  required: true,
                  message: `请填写${labels.partyInputLabel}`,
                },
              ]}
              style={{ flex: 1, minWidth: 200 }}
            >
              <Input
                maxLength={200}
                placeholder={labels.partyInputPlaceholder}
              />
            </Form.Item>
          </Flex>
          <Flex gap={12} wrap>
            <Form.Item
              name="acct_name"
              label="账户名称"
              dependencies={['acct_no', 'acct_bank']}
              rules={createAccountRules()}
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
