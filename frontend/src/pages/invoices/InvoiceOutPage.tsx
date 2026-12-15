import type { ProColumns } from '@ant-design/pro-components';
import { Button } from 'antd';
import { useRef, useState } from 'react';
import type {
  CrudFieldConfig,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import InvoiceOutDetailDrawer from './InvoiceOutDetailDrawer';

interface InvoiceOutRow {
  id: number;
  version: number;
  inv_no: string;
  inv_code?: string | null;
  inv_amt: string;
  inv_date: string;
  buyer_name: string;
  seller_name: string;
  tax_rate?: string | number | null;
  org_name?: string | null;
  main_contract_name?: string | null;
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
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
  },
  { name: 'inv_date', label: '开票日期', type: 'date', required: true },
  {
    name: 'inv_no',
    label: '发票号码',
    type: 'text',
    required: true,
    maxLength: 50,
  },
  { name: 'inv_code', label: '发票代码', type: 'text', maxLength: 20 },
  { name: 'inv_amt', label: '发票金额', type: 'decimal', required: true },
  {
    name: 'buyer_name',
    label: '购买方名称',
    type: 'text',
    required: true,
    maxLength: 200,
  },
  {
    name: 'seller_name',
    label: '销售方名称',
    type: 'text',
    required: true,
    maxLength: 200,
  },
  { name: 'tax_rate', label: '税率(%)', type: 'decimal' },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

/** 工具栏内联筛选：关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索发票号码 / 销售方 / 购买方',
  },
];

const InvoiceOutPage: React.FC = () => {
  const [detail, setDetail] = useState<InvoiceOutRow | null>(null);
  const crudRef = useRef<CrudPageApi<InvoiceOutRow> | null>(null);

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

  const columns: ProColumns<InvoiceOutRow>[] = [
    {
      title: '开票日期',
      dataIndex: 'inv_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.inv_date ?? '-',
    },
    {
      title: '发票号码',
      dataIndex: 'inv_no',
      search: false,
      render: (_, record) => (
        <Button
          type="link"
          size="small"
          style={{ padding: 0, textAlign: 'left', whiteSpace: 'normal' }}
          onClick={() => setDetail(record)}
        >
          {record.inv_no || '-'}
        </Button>
      ),
    },
    {
      title: '发票金额',
      dataIndex: 'inv_amt',
      width: 110,
      search: false,
      align: 'right',
    },
    {
      title: '税率(%)',
      dataIndex: 'tax_rate',
      width: 72,
      search: false,
      align: 'right',
      render: (_, record) =>
        record.tax_rate === null ||
        record.tax_rate === undefined ||
        record.tax_rate === ''
          ? '-'
          : `${record.tax_rate}%`,
    },
    {
      title: '销售方',
      dataIndex: 'seller_name',
      width: 150,
      search: false,
      ellipsis: true,
    },
    {
      title: '购买方',
      dataIndex: 'buyer_name',
      width: 150,
      search: false,
      ellipsis: true,
    },
    {
      title: '关联总包合同',
      dataIndex: 'main_contract_name',
      width: 200,
      search: false,
      ellipsis: true,
    },
    {
      title: '签约主体',
      dataIndex: 'org_name',
      width: 120,
      search: false,
      ellipsis: true,
    },
    {
      title: '发票代码',
      dataIndex: 'inv_code',
      width: 110,
      search: false,
      render: (_, record) => record.inv_code || '-',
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
      <CrudPage<InvoiceOutRow>
        title="销项发票"
        apiBase="/api/out"
        columns={columns}
        fields={fields}
        formMode="drawer"
        scrollX={1400}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={{
          filtered: '没有符合条件的销项发票，试试调整筛选条件',
          empty: '还没有销项发票，请先有总包合同后再登记',
        }}
        apiRef={crudRef}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <InvoiceOutDetailDrawer
        open={Boolean(detail)}
        record={detail}
        onClose={() => setDetail(null)}
        onEdit={handleDetailEdit}
        onDelete={handleDetailDelete}
      />
    </>
  );
};

export default InvoiceOutPage;
