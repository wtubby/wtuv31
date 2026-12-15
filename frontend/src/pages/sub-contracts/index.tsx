import type { ProColumns } from '@ant-design/pro-components';
import { Button, Popconfirm, Tag } from 'antd';
import { useRef, useState } from 'react';
import type { CrudFieldConfig, CrudPageApi } from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import DetailDrawer from '@/components/DetailDrawer';
import {
  CONTRACT_STATUS,
  CONTRACT_STATUS_OPTIONS,
  CONTRACT_STATUS_VALUE_ENUM,
  enumColor,
  enumText,
  SUB_CONTRACT_TYPE,
  SUB_CONTRACT_TYPE_OPTIONS,
  SUB_CONTRACT_TYPE_VALUE_ENUM,
} from '@/constants/enums';

interface SubContractRow {
  id: number;
  version: number;
  org_name?: string | null;
  org_short_name?: string | null;
  vendor_name?: string | null;
  main_contract_name?: string | null;
  contract_name: string;
  type: string;
  status: string;
  contract_amt: string;
  settle_amt?: string | null;
  sign_date?: string | null;
  start_date?: string | null;
  finish_date?: string | null;
  settle_date?: string | null;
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
    name: 'vendor_id',
    label: '分包/供应单位',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/companies',
  },
  {
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
  },
  {
    name: 'contract_name',
    label: '分包合同名称',
    type: 'text',
    required: true,
    maxLength: 500,
    span: 24,
  },
  {
    name: 'type',
    label: '分包类型',
    type: 'select',
    required: true,
    options: SUB_CONTRACT_TYPE_OPTIONS,
  },
  {
    name: 'status',
    label: '合同状态',
    type: 'select',
    defaultValue: 'unsigned',
    options: CONTRACT_STATUS_OPTIONS,
  },
  {
    name: 'contract_amt',
    label: '合同金额',
    type: 'decimal',
    required: true,
  },
  { name: 'settle_amt', label: '结算金额', type: 'decimal' },
  { name: 'sign_date', label: '签约日期', type: 'date' },
  { name: 'start_date', label: '开工日期', type: 'date' },
  { name: 'finish_date', label: '竣工日期', type: 'date' },
  { name: 'settle_date', label: '结算日期', type: 'date' },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

const SubContractPage: React.FC = () => {
  const [detail, setDetail] = useState<SubContractRow | null>(null);
  const crudRef = useRef<CrudPageApi<SubContractRow> | null>(null);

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

  const columns: ProColumns<SubContractRow>[] = [
    {
      title: '关键字',
      dataIndex: 'keyword',
      hideInTable: true,
      fieldProps: { placeholder: '分包合同名称 / 分包单位' },
    },
    {
      title: '签订日期',
      dataIndex: 'sign_date',
      width: 94,
      sorter: true,
      search: false,
      render: (_, record) => record.sign_date ?? '-',
    },
    {
      title: '分包合同名称',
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
      title: '分包/供应单位',
      dataIndex: 'vendor_name',
      width: 120,
      search: false,
      ellipsis: true,
    },
    {
      title: '关联总包合同',
      dataIndex: 'main_contract_name',
      width: 150,
      search: false,
      ellipsis: true,
    },
    {
      title: '分包类型',
      dataIndex: 'type',
      width: 84,
      valueEnum: SUB_CONTRACT_TYPE_VALUE_ENUM,
    },
    {
      title: '合同状态',
      dataIndex: 'status',
      width: 68,
      valueEnum: CONTRACT_STATUS_VALUE_ENUM,
      render: (_, record) => (
        <Tag color={enumColor(CONTRACT_STATUS, record.status)}>
          {enumText(CONTRACT_STATUS, record.status, record.status)}
        </Tag>
      ),
    },
    {
      title: '合同金额',
      dataIndex: 'contract_amt',
      width: 94,
      search: false,
      align: 'right',
    },
    {
      title: '结算金额',
      dataIndex: 'settle_amt',
      width: 94,
      search: false,
      align: 'right',
      render: (_, record) => record.settle_amt ?? '-',
    },
    {
      title: '签约主体',
      dataIndex: 'org_name',
      width: 84,
      search: false,
      ellipsis: true,
      render: (_, record) => record.org_short_name || record.org_name || '-',
    },
  ];

  return (
    <>
      <CrudPage<SubContractRow>
        title="分包合同"
        apiBase="/api/sub"
        columns={columns}
        fields={fields}
        scrollX={788}
        hideActionColumn
        apiRef={crudRef}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <DetailDrawer<SubContractRow>
        open={Boolean(detail)}
        title="分包合同详情"
        record={detail}
        onClose={() => setDetail(null)}
        extra={
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="small" onClick={handleDetailEdit}>
              编辑
            </Button>
            <Popconfirm
              title="确定删除该分包合同吗？"
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true }}
              onConfirm={handleDetailDelete}
            >
              <Button size="small" danger>
                删除
              </Button>
            </Popconfirm>
          </div>
        }
        items={(row) => [
          {
            key: 'contract_name',
            label: '分包合同名称',
            children: row.contract_name,
          },
          {
            key: 'status',
            label: '合同状态',
            children: (
              <Tag color={enumColor(CONTRACT_STATUS, row.status)}>
                {enumText(CONTRACT_STATUS, row.status, row.status)}
              </Tag>
            ),
          },
          {
            key: 'type',
            label: '分包类型',
            children: enumText(SUB_CONTRACT_TYPE, row.type, row.type ?? '-'),
          },
          {
            key: 'org_name',
            label: '签约主体',
            children: row.org_name || '-',
          },
          {
            key: 'vendor_name',
            label: '分包/供应单位',
            children: row.vendor_name || '-',
          },
          {
            key: 'main_contract_name',
            label: '关联总包合同',
            children: row.main_contract_name || '-',
          },
          {
            key: 'contract_amt',
            label: '合同金额',
            children: row.contract_amt ?? '-',
          },
          {
            key: 'settle_amt',
            label: '结算金额',
            children: row.settle_amt ?? '-',
          },
          {
            key: 'sign_date',
            label: '签约日期',
            children: row.sign_date ?? '-',
          },
          {
            key: 'start_date',
            label: '开工日期',
            children: row.start_date ?? '-',
          },
          {
            key: 'finish_date',
            label: '竣工日期',
            children: row.finish_date ?? '-',
          },
          {
            key: 'settle_date',
            label: '结算日期',
            children: row.settle_date ?? '-',
          },
          { key: 'remarks', label: '备注', children: row.remarks || '-' },
          {
            key: 'created_at',
            label: '创建时间',
            children: row.created_at ?? '-',
          },
          {
            key: 'updated_at',
            label: '更新时间',
            children: row.updated_at ?? '-',
          },
        ]}
      />
    </>
  );
};

export default SubContractPage;
