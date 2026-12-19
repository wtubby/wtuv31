import type { ProColumns } from '@ant-design/pro-components';
import { Button, Tag } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { request } from '@/api/request';
import AmountProgress from '@/components/AmountProgress';
import type {
  CrudFieldConfig,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import {
  CONTRACT_STATUS,
  CONTRACT_STATUS_OPTIONS,
  enumColor,
  enumText,
} from '@/constants/enums';
import MainContractDetailDrawer from './components/MainContractDetailDrawer';

interface MainContractRow {
  id: number;
  version: number;
  org_name?: string | null;
  org_short_name?: string | null;
  client_name?: string | null;
  contract_name: string;
  status: string;
  contract_amt: string;
  settle_amt?: string | null;
  received_amt?: string | number | null;
  invoiced_amt?: string | number | null;
  sign_date?: string | null;
  start_date?: string | null;
  finish_date?: string | null;
  settle_date?: string | null;
  warranty_years?: string | null;
  warranty_date?: string | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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
    name: 'client_id',
    label: '发包单位',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/companies',
  },
  {
    name: 'contract_name',
    label: '合同名称',
    type: 'text',
    required: true,
    maxLength: 500,
    span: 24,
  },
  {
    name: 'contract_amt',
    label: '合同金额',
    type: 'decimal',
    required: true,
  },
  { name: 'sign_date', label: '签约日期', type: 'date' },
  { name: 'settle_amt', label: '结算金额', type: 'decimal' },
  { name: 'settle_date', label: '结算日期', type: 'date' },
  { name: 'start_date', label: '开工日期', type: 'date' },
  { name: 'finish_date', label: '竣工日期', type: 'date' },
  {
    name: 'warranty_years',
    label: '保修年限（年）',
    type: 'decimal',
    precision: 1,
  },
  { name: 'warranty_date', label: '保修截止日期', type: 'date' },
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
    options: CONTRACT_STATUS_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同名称 / 发包单位',
  },
];

const MainContractPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<MainContractRow | null>(null);
  const crudRef = useRef<CrudPageApi<MainContractRow> | null>(null);
  // 从单位管理「总包」数量跳转而来时，用单位名称预置关键字筛选
  const keyword = searchParams.get('keyword');
  const detailIdParam = searchParams.get('detailId');

  // URL 直达：?detailId=xx 自动打开详情抽屉（仅首次无 detail 时生效）
  useEffect(() => {
    if (!detailIdParam || detail) return;
    const targetId = Number(detailIdParam);
    if (!Number.isInteger(targetId) || targetId <= 0) return;
    request<{ success: boolean; data: { contract: MainContractRow } }>(
      `/api/main/${targetId}/summary`,
      { method: 'GET' },
    )
      .then((res) => {
        if (res.data?.contract) setDetail(res.data.contract);
      })
      .catch(() => {});
  }, [detailIdParam, detail]);

  const handleDetailClose = () => {
    setDetail(null);
    if (detailIdParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('detailId');
      setSearchParams(next, { replace: true });
    }
  };
  const initialFilters = useMemo(
    () => (keyword ? { keyword } : undefined),
    [keyword],
  );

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

  const columns: ProColumns<MainContractRow>[] = [
    {
      title: '签约日期',
      dataIndex: 'sign_date',
      width: 94,
      align: 'center',
      sorter: true,
      search: false,
      render: (_, record) => record.sign_date ?? '-',
    },
    {
      title: '合同名称',
      dataIndex: 'contract_name',
      search: false,
      render: (_, record) => (
        <Button
          type="link"
          size="small"
          style={{ padding: 0, textAlign: 'left', whiteSpace: 'normal' }}
          onClick={() => setDetail(record)}
        >
          {record.contract_name}
        </Button>
      ),
    },
    {
      title: '签约主体',
      dataIndex: 'org_name',
      width: 80,
      align: 'center',
      search: false,
      ellipsis: true,
      render: (_, record) => record.org_short_name || record.org_name || '-',
    },
    {
      title: '发包单位',
      dataIndex: 'client_name',
      width: 230,
      search: false,
      ellipsis: true,
    },
    {
      title: '状态',
      dataIndex: 'status',
      align: 'center',
      width: 70,
      render: (_, record) => (
        <Tag color={enumColor(CONTRACT_STATUS, record.status)}>
          {enumText(CONTRACT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '开工日期',
      dataIndex: 'start_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.start_date ?? '-',
    },
    {
      title: '竣工日期',
      dataIndex: 'finish_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.finish_date ?? '-',
    },
    {
      title: '合同金额',
      dataIndex: 'contract_amt',
      width: 110,
      search: false,
      align: 'right',
    },
    {
      title: '结算金额',
      dataIndex: 'settle_amt',
      width: 110,
      search: false,
      align: 'right',
      render: (_, record) => record.settle_amt ?? '-',
    },
    {
      title: '收款',
      dataIndex: 'received_amt',
      width: 120,
      search: false,
      align: 'right',
      render: (_, record) => (
        <AmountProgress
          amount={record.received_amt}
          contractAmt={record.contract_amt}
        />
      ),
    },
    {
      title: '开票',
      dataIndex: 'invoiced_amt',
      width: 120,
      search: false,
      align: 'right',
      render: (_, record) => (
        <AmountProgress
          amount={record.invoiced_amt}
          contractAmt={record.contract_amt}
        />
      ),
    },
  ];

  return (
    <>
      <CrudPage<MainContractRow>
        title="总包合同"
        apiBase="/api/main"
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={936}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        initialFilters={initialFilters}
        emptyText={{
          filtered: '没有符合条件的合同，试试调整筛选条件',
          empty: '还没有总包合同，请先创建单位后再新建总包合同',
        }}
        apiRef={crudRef}
        recordFiles={{ biz: 'main' }}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <MainContractDetailDrawer
        open={Boolean(detail)}
        record={detail}
        onClose={handleDetailClose}
        onEdit={handleDetailEdit}
        onDelete={handleDetailDelete}
        onChanged={() => crudRef.current?.reload()}
      />
    </>
  );
};

export default MainContractPage;
