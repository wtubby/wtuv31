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
  RECEIPT_STATUS,
  RECEIPT_STATUS_OPTIONS,
} from '@/constants/enums';
import ReceiptDetailDrawer from './ReceiptDetailDrawer';

interface ReceiptRow {
  id: number;
  version: number;
  org_name?: string | null;
  main_contract_name?: string | null;
  apply_date?: string | null;
  rec_date?: string | null;
  rec_amt: string;
  payer_name: string;
  payee_name: string;
  status: string;
  remarks?: string | null;
  [key: string]: any;
}

const fields: CrudFieldConfig[] = [
  {
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
    // 选择合同后带出默认付款方（发包单位）与收款方（我方签约主体），仍可修改
    fillFromOption: {
      payer_name: 'client_name',
      payee_name: 'org_name',
    },
    // 更换合同时清空已选的收款账号，重新从新组织的账号中选择
    clearOnChange: ['account_picker', 'acct_name', 'acct_no', 'acct_bank'],
  },
  {
    // 签约主体不用选择，选择总包合同后自动带出（不提交，由后端按合同带出）
    name: 'org_id',
    label: '签约主体',
    type: 'display',
    optionsUrl: '/api/options/main-contracts',
    displayFrom: { field: 'main_contract_id', textKey: 'org_name' },
  },
  { name: 'apply_date', label: '请款日期', type: 'date', required: true },
  { name: 'rec_date', label: '实际到账日期', type: 'date' },
  { name: 'rec_amt', label: '收款金额', type: 'decimal', required: true },
  {
    name: 'payer_name',
    label: '付款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
    placeholder: '选择合同后自动带出，可修改',
  },
  {
    name: 'payee_name',
    label: '收款方名称',
    type: 'text',
    required: true,
    maxLength: 200,
    placeholder: '选择合同后自动带出，可修改',
  },
  {
    name: 'status',
    label: '收款状态',
    type: 'select',
    defaultValue: 'applied',
    options: RECEIPT_STATUS_OPTIONS,
  },
  {
    // 仅辅助选择：加载我方签约主体（所选合同所属组织）的正常账号，选中后填充账户信息
    name: 'account_picker',
    label: '选择收款账号',
    type: 'select',
    optionsUrlTemplate: '/api/options/org-accounts/{main_contract_id}',
    placeholder: '选择我方签约主体账号自动填充',
    fillFromOption: {
      acct_name: 'acct_name',
      acct_no: 'acct_no',
      acct_bank: 'acct_bank',
    },
    notSubmit: true,
    span: 24,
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
    options: RECEIPT_STATUS_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同名称 / 付款方 / 收款方',
  },
];

const ReceivePage: React.FC = () => {
  const [detail, setDetail] = useState<ReceiptRow | null>(null);
  const crudRef = useRef<CrudPageApi<ReceiptRow> | null>(null);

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

  const columns: ProColumns<ReceiptRow>[] = [
    {
      title: '到账日期',
      dataIndex: 'rec_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.rec_date ?? '-',
    },
    {
      title: '关联总包合同',
      dataIndex: 'main_contract_name',
      search: false,
      render: (_, record) => (
        <Button
          type="link"
          size="small"
          style={{ padding: 0, textAlign: 'left', whiteSpace: 'normal' }}
          onClick={() => setDetail(record)}
        >
          {record.main_contract_name || '-'}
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
      title: '收款金额',
      dataIndex: 'rec_amt',
      width: 110,
      search: false,
      align: 'right',
    },
    {
      title: '收款状态',
      dataIndex: 'status',
      width: 88,
      render: (_, record) => (
        <Tag color={enumColor(RECEIPT_STATUS, record.status)}>
          {enumText(RECEIPT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '请款日期',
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
      <CrudPage<ReceiptRow>
        title="收款"
        apiBase="/api/receive"
        columns={columns}
        fields={fields}
        scrollX={1300}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的收款记录，试试调整筛选条件',
          empty: '还没有收款记录，请先有总包合同后再登记收款',
        }}
        apiRef={crudRef}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <ReceiptDetailDrawer
        open={Boolean(detail)}
        record={detail}
        onClose={() => setDetail(null)}
        onEdit={handleDetailEdit}
        onDelete={handleDetailDelete}
      />
    </>
  );
};

export default ReceivePage;
