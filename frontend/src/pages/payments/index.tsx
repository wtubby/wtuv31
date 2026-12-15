import type { ProColumns } from '@ant-design/pro-components';
import { Button, Tag } from 'antd';
import { useRef, useState } from 'react';
import type {
  CrudFieldConfig,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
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
  status: string;
  remarks?: string | null;
  [key: string]: any;
}

const fields: CrudFieldConfig[] = [
  {
    name: 'org_id',
    label: '签约主体',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/orgs',
  },
  {
    name: 'sub_contract_id',
    label: '关联分包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/sub-contracts',
  },
  { name: 'pay_date', label: '实际付款日期', type: 'date' },
  { name: 'pay_amt', label: '付款金额', type: 'decimal', required: true },
  { name: 'apply_date', label: '付款申请日期', type: 'date' },
  {
    name: 'status',
    label: '付款状态',
    type: 'select',
    defaultValue: 'applied',
    options: PAYMENT_STATUS_OPTIONS,
  },
  {
    name: 'payer_name',
    label: '付款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
  },
  {
    name: 'payee_name',
    label: '收款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
  },
  { name: 'acct_name', label: '收款账户名', type: 'text', maxLength: 200 },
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
      title: '付款日期',
      dataIndex: 'pay_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.pay_date ?? '-',
    },
    {
      title: '关联分包合同',
      dataIndex: 'sub_contract_name',
      search: false,
      render: (_, record) => (
        <Button
          type="link"
          size="small"
          style={{ padding: 0, textAlign: 'left', whiteSpace: 'normal' }}
          onClick={() => setDetail(record)}
        >
          {record.sub_contract_name || '-'}
        </Button>
      ),
    },
    {
      title: '付款方名称',
      dataIndex: 'payer_name',
      width: 200,
      search: false,
      ellipsis: true,
    },
    {
      title: '收款方名称',
      dataIndex: 'payee_name',
      width: 200,
      search: false,
      ellipsis: true,
    },
    {
      title: '付款金额',
      dataIndex: 'pay_amt',
      width: 110,
      search: false,
      align: 'right',
    },
    {
      title: '付款状态',
      dataIndex: 'status',
      width: 88,
      render: (_, record) => (
        <Tag color={enumColor(PAYMENT_STATUS, record.status)}>
          {enumText(PAYMENT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '申请日期',
      dataIndex: 'apply_date',
      width: 96,
      search: false,
      render: (_, record) => record.apply_date ?? '-',
    },
    {
      title: '签约主体',
      dataIndex: 'org_name',
      width: 150,
      search: false,
      ellipsis: true,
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
        scrollX={1300}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的付款记录，试试调整筛选条件',
          empty: '还没有付款记录，请先有分包合同后再登记付款',
        }}
        apiRef={crudRef}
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
      />
    </>
  );
};

export default PayPage;
