import {
  InfoCircleOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import { Flex, Tag, Tooltip, Typography, theme } from 'antd';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import type {
  CrudFieldConfig,
  CrudOption,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  BOND_STATUS,
  BOND_TYPE,
  enumColor,
  enumText,
  PAYMENT_STATUS,
  PAYMENT_STATUS_OPTIONS,
} from '@/constants/enums';
import PaymentDetailDrawer from './PaymentDetailDrawer';

interface PaymentRow {
  id: number;
  version: number;
  org_name?: string | null;
  sub_contract_name?: string | null;
  pay_date?: string | null;
  apply_date?: string | null;
  pay_amt: string;
  payer_name: string;
  payee_name: string;
  acct_name?: string | null;
  acct_no?: string | null;
  acct_bank?: string | null;
  status: string;
  remarks?: string | null;
  [key: string]: any;
}

/** 担保类型图标，与分包合同列表「担保」列一致 */
const BOND_ICONS: Record<string, ReactNode> = {
  performance: <SafetyCertificateOutlined />,
  migrant_worker: <TeamOutlined />,
};

/** 解析 bond_summary（type:status,...），口径与分包列表一致（按类型取最新一条） */
function parseBondSummary(
  summary?: unknown,
): { type: string; status: string }[] {
  return String(summary ?? '')
    .split(',')
    .filter(Boolean)
    .map((pair) => {
      const [type, status = ''] = pair.split(':');
      return { type, status };
    })
    .filter((item) => Boolean(item.type) && Boolean(BOND_ICONS[item.type]));
}

/** 分包合同选择框右侧的担保状态图标：绿=担保中、红=已过期、灰=其它状态或未登记 */
function BondStatusSuffix({ summary }: { summary?: unknown }) {
  const { token } = theme.useToken();
  const items = parseBondSummary(summary);
  if (items.length === 0) {
    return (
      <Tooltip title="该合同未登记担保">
        <span
          style={{ display: 'inline-flex', color: token.colorTextDisabled }}
        >
          <InfoCircleOutlined />
        </span>
      </Tooltip>
    );
  }
  return (
    <Flex align="center" gap={6}>
      {items.map(({ type, status }) => {
        const color =
          status === 'in_force'
            ? token.colorSuccess
            : status === 'expired'
              ? token.colorError
              : token.colorTextDisabled;
        return (
          <Tooltip
            key={type}
            title={`${enumText(BOND_TYPE, type, type)} · ${enumText(BOND_STATUS, status, status || '-')}`}
          >
            <span style={{ display: 'inline-flex', color, fontSize: 16 }}>
              {BOND_ICONS[type]}
            </span>
          </Tooltip>
        );
      })}
    </Flex>
  );
}

/** 选择分包合同后的担保状态提示：不在担保中仅警告、不阻止保存 */
function noticeBondStatus(option: CrudOption | null) {
  if (!option) {
    return null;
  }
  const items = parseBondSummary(option.bond_summary);
  if (items.length === 0) {
    return {
      type: 'warning' as const,
      content: '所选分包合同未登记担保约定，请知悉',
    };
  }
  if (items.every((item) => item.status !== 'in_force')) {
    const detail = items
      .map(
        (item) =>
          `${enumText(BOND_TYPE, item.type, item.type)}：${enumText(BOND_STATUS, item.status, item.status || '-')}`,
      )
      .join('、');
    return {
      type: 'warning' as const,
      content: `所选分包合同担保均不在担保中（${detail}），请知悉`,
    };
  }
  return null;
}

const fields: CrudFieldConfig[] = [
  // 第一行：申请日期 / 付款日期（付款状态由日期自动判定，不在表单中编辑）
  { name: 'apply_date', label: '申请日期', type: 'date' },
  { name: 'pay_date', label: '付款日期', type: 'date' },
  // 第二行：关联分包合同独占一行；选择后自动带出双方单位、合同金额与收款账户
  {
    name: 'sub_contract_id',
    label: '分包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/sub-contracts',
    // 更换合同时清空已选的收款账号，重新从新单位的账号中选择
    clearOnChange: ['account_picker', 'acct_name', 'acct_no', 'acct_bank'],
    // 选择框右侧显示担保状态图标；担保不在担保中时仅提示、不阻止保存
    suffix: (option) => <BondStatusSuffix summary={option?.bond_summary} />,
    onChangeNotice: noticeBondStatus,
    span: 24,
  },
  // 第三行：付款方 / 收款方（只读，由所选分包合同自动带出）
  {
    name: 'payer_name',
    label: '付款方名称',
    type: 'display',
    optionsUrl: '/api/options/sub-contracts',
    displayFrom: { field: 'sub_contract_id', textKey: 'org_name' },
    placeholder: '选择合同后自动带出',
  },
  {
    name: 'payee_name',
    label: '收款方名称',
    type: 'display',
    optionsUrl: '/api/options/sub-contracts',
    displayFrom: { field: 'sub_contract_id', textKey: 'vendor_name' },
    placeholder: '选择合同后自动带出',
  },
  // 第四行：付款金额 / 合同金额（自动带出，只读）
  {
    name: 'pay_amt',
    label: '付款金额',
    type: 'decimal',
    required: true,
    forbidZero: true,
  },
  {
    name: 'contract_amt',
    label: '合同金额',
    type: 'display',
    optionsUrl: '/api/options/sub-contracts',
    displayFrom: { field: 'sub_contract_id', textKey: 'contract_amt' },
    placeholder: '选择合同后自动带出',
  },
  // 下方：列出所选分包合同分包/供应单位的银行账户供选择
  {
    name: 'account_picker',
    label: '收款账户',
    type: 'select',
    optionsUrlTemplate: '/api/options/company-accounts/{sub_contract_id}',
    placeholder: '选择银行账户自动填充',
    fillFromOption: {
      acct_name: 'acct_name',
      acct_no: 'acct_no',
      acct_bank: 'acct_bank',
    },
    notSubmit: true,
    span: 24,
  },
  { name: 'acct_name', label: '账户名称', type: 'text', maxLength: 200 },
  { name: 'acct_no', label: '收款账号', type: 'text', maxLength: 30 },
  { name: 'acct_bank', label: '开户银行', type: 'text', maxLength: 200 },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

/** 工具栏内联筛选：状态分段 + 关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'status',
    options: PAYMENT_STATUS_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同名称 / 付款方 / 收款方',
  },
];

const PayPage: React.FC = () => {
  const [detail, setDetail] = useState<PaymentRow | null>(null);
  const crudRef = useRef<CrudPageApi<PaymentRow> | null>(null);

  const handleDetailEdit = () => {
    if (detail) {
      crudRef.current?.openEdit(detail);
    }
  };

  const handleDetailDelete = async () => {
    if (!detail) {
      return;
    }
    const ok = await crudRef.current?.remove(detail);
    if (ok) {
      setDetail(null);
    }
  };

  const columns: ProColumns<PaymentRow>[] = [
    {
      title: '申请日期',
      dataIndex: 'apply_date',
      width: 100,
      sorter: true,
      search: false,
      render: (_, record) => record.apply_date ?? '-',
    },
    {
      title: '付款日期',
      dataIndex: 'pay_date',
      width: 100,
      sorter: true,
      search: false,
      render: (_, record) => record.pay_date ?? '-',
    },
    {
      title: '付款状态',
      dataIndex: 'status',
      align: 'center',
      width: 80,
      render: (_, record) => (
        <Tag color={enumColor(PAYMENT_STATUS, record.status)}>
          {enumText(PAYMENT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '分包合同',
      dataIndex: 'sub_contract_name',
      search: false,
      render: (_, record) => (
        <Typography.Link
          style={{ whiteSpace: 'normal', textAlign: 'left' }}
          onClick={() => setDetail(record)}
        >
          {record.sub_contract_name || '-'}
        </Typography.Link>
      ),
    },
    {
      title: '付款方',
      dataIndex: 'payer_name',
      width: 240,
      search: false,
      ellipsis: true,
    },
    {
      title: '收款方',
      dataIndex: 'payee_name',
      width: 240,
      search: false,
      ellipsis: true,
    },
    {
      title: '金额',
      dataIndex: 'pay_amt',
      width: 110,
      search: false,
      align: 'right',
    },
    {
      title: '收款账户',
      dataIndex: 'acct_name',
      width: 240,
      search: false,
      render: (_, record) => {
        const { acct_name, acct_no, acct_bank } = record;
        if (!acct_name && !acct_no && !acct_bank) return '-';
        // 列表账号只显示后 4 位，开户银行与账号同一行展示，完整信息放在悬浮提示中
        const acctNoText = acct_no
          ? acct_no.length > 4
            ? `尾号 ${acct_no.slice(-4)}`
            : acct_no
          : '';
        const accountLine = [acct_bank, acctNoText].filter(Boolean).join(' · ');
        return (
          <Tooltip
            title={
              <Flex vertical gap={2}>
                <span>收款账户名：{acct_name || '-'}</span>
                <span>开户银行：{acct_bank || '-'}</span>
                <span>收款账号：{acct_no || '-'}</span>
              </Flex>
            }
          >
            <Flex vertical style={{ minWidth: 0 }}>
              <Typography.Text ellipsis>{acct_name || '-'}</Typography.Text>
              {accountLine ? (
                <Typography.Text
                  type="secondary"
                  ellipsis
                  style={{ fontSize: 12 }}
                >
                  {accountLine}
                </Typography.Text>
              ) : null}
            </Flex>
          </Tooltip>
        );
      },
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 140,
      search: false,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
  ];

  return (
    <>
      <CrudPage<PaymentRow>
        title="付款"
        apiBase="/api/pay"
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={1390}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的付款记录，试试调整筛选条件',
          empty: '还没有付款记录，请先有分包合同后再登记付款',
        }}
        apiRef={crudRef}
        recordFiles={{ biz: 'pay' }}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <PaymentDetailDrawer
        open={Boolean(detail)}
        record={detail}
        onClose={() => setDetail(null)}
        onEdit={handleDetailEdit}
        onDelete={handleDetailDelete}
        onSelectRecord={(next) => setDetail(next as PaymentRow)}
      />
    </>
  );
};

export default PayPage;
