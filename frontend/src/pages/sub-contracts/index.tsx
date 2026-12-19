import { SafetyCertificateOutlined, TeamOutlined } from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import { App, Button, Tag, Tooltip, theme } from 'antd';
import type { ReactNode } from 'react';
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
  BOND_STATUS,
  BOND_TYPE,
  CONTRACT_STATUS,
  CONTRACT_STATUS_OPTIONS,
  enumColor,
  enumText,
  SUB_CONTRACT_TYPE,
  SUB_CONTRACT_TYPE_OPTIONS,
} from '@/constants/enums';
import SubContractDetailDrawer from './components/SubContractDetailDrawer';
import {
  createSubContractBonds,
  SubContractBondFields,
  syncSubContractBonds,
} from './SubContractBondFields';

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
  paid_amt?: string | number | null;
  invoiced_amt?: string | number | null;
  /** 服务端汇总的关联担保摘要：type:status,type:status */
  bond_summary?: string | null;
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
    name: 'contract_name',
    label: '分包合同名称',
    type: 'text',
    required: true,
    maxLength: 500,
    span: 24,
  },
  {
    name: 'main_contract_id',
    label: '关联总包合同',
    type: 'select',
    required: true,
    optionsUrl: '/api/options/main-contracts',
    span: 14,
  },
  {
    name: 'type',
    label: '分包类型',
    type: 'segmented',
    required: true,
    // Segmented 在 value 为 undefined 时仍会高亮首项，必须显式写入默认值，否则表单校验拿不到值
    defaultValue: 'specialty',
    block: true,
    span: 10,
    options: [
      { label: '专业', value: 'specialty' },
      { label: '劳务', value: 'labor' },
      { label: '材料', value: 'material' },
      { label: '其他', value: 'service' },
    ],
  },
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
    name: 'contract_amt',
    label: '合同金额',
    type: 'decimal',
    required: true,
  },
  { name: 'sign_date', label: '签约日期', type: 'date' },
  { name: 'settle_amt', label: '结算金额', type: 'decimal' },
  { name: 'settle_date', label: '结算日期', type: 'date' },
  {
    name: 'remarks',
    label: '备注',
    type: 'textarea',
    maxLength: 500,
    span: 24,
  },
];

/** 工具栏内联筛选：状态分段 + 分包类型下拉 + 关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'segmented',
    name: 'status',
    options: CONTRACT_STATUS_OPTIONS,
  },
  {
    type: 'select',
    name: 'type',
    placeholder: '分包类型',
    options: SUB_CONTRACT_TYPE_OPTIONS,
  },
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索合同名称 / 分包单位',
  },
];

/** 担保列图标：履约担保 / 民工担保 */
const BOND_ICONS: Record<string, ReactNode> = {
  performance: <SafetyCertificateOutlined />,
  migrant_worker: <TeamOutlined />,
};

const SubContractPage: React.FC = () => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<SubContractRow | null>(null);
  const crudRef = useRef<CrudPageApi<SubContractRow> | null>(null);
  // 从单位管理「分包」数量跳转而来时，用单位名称预置关键字筛选
  const keyword = searchParams.get('keyword');
  const detailIdParam = searchParams.get('detailId');

  // URL 直达：?detailId=xx 自动打开详情抽屉（仅首次无 detail 时生效）
  useEffect(() => {
    if (!detailIdParam || detail) return;
    const targetId = Number(detailIdParam);
    if (!Number.isInteger(targetId) || targetId <= 0) return;
    request<{ success: boolean; data: { contract: SubContractRow } }>(
      `/api/sub/${targetId}/summary`,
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

  /** 新建分包合同后，按表单中填写的担保约定创建下游担保（待登记） */
  const handleCreated = async (
    created: SubContractRow | null,
    values: Record<string, unknown>,
  ) => {
    if (!created?.id) {
      return;
    }
    const orgId = Number(created.org_id ?? values.org_id);
    if (!Number.isInteger(orgId) || orgId <= 0) {
      return;
    }
    const { created: bondCount, failed } = await createSubContractBonds(
      created.id,
      orgId,
      values,
    );
    if (failed > 0) {
      message.warning(
        bondCount > 0
          ? `已创建 ${bondCount} 条担保约定，${failed} 条创建失败，请在担保管理中补充`
          : '担保约定创建失败，请在担保管理中补充登记',
      );
    } else if (bondCount > 0) {
      message.success(`已同步创建 ${bondCount} 条担保约定`);
    }
  };

  /** 编辑分包合同后，按表单中的担保约定同步下游担保（增/改/删） */
  const handleUpdated = async (
    row: SubContractRow,
    values: Record<string, unknown>,
  ) => {
    setDetail((prev) => (prev && prev.id === row.id ? row : prev));
    const orgId = Number(row.org_id ?? values.org_id);
    if (!Number.isInteger(orgId) || orgId <= 0 || !row.id) {
      return;
    }
    const { created, updated, deleted, failed } = await syncSubContractBonds(
      row.id,
      orgId,
      values,
    );
    const parts: string[] = [];
    if (created > 0) parts.push(`新增 ${created}`);
    if (updated > 0) parts.push(`更新 ${updated}`);
    if (deleted > 0) parts.push(`删除 ${deleted}`);
    if (failed > 0) parts.push(`失败 ${failed}`);
    if (parts.length === 0) {
      return;
    }
    const text = `担保约定已同步（${parts.join('、')}）`;
    if (failed > 0) {
      message.warning(text);
    } else {
      message.success(text);
    }
  };

  /** 解析 bond_summary（type:status,...）并渲染担保图标 + Tooltip 说明 */
  const renderBondIcons = (summary?: string | null) => {
    const items = (summary ?? '')
      .split(',')
      .filter(Boolean)
      .map((pair) => {
        const [type, status = ''] = pair.split(':');
        return { type, status };
      })
      .filter((item) => Boolean(item.type) && Boolean(BOND_ICONS[item.type]));
    if (items.length === 0) {
      return '-';
    }
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
        }}
      >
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
      </div>
    );
  };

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
      title: '签约主体',
      dataIndex: 'org_name',
      width: 84,
      search: false,
      ellipsis: true,
      render: (_, record) => record.org_short_name || record.org_name || '-',
    },
    {
      title: '分包/供应单位',
      dataIndex: 'vendor_name',
      width: 230,
      search: false,
      ellipsis: true,
    },
    {
      title: '担保',
      dataIndex: 'bond_summary',
      width: 84,
      align: 'center',
      search: false,
      render: (_, record) => renderBondIcons(record.bond_summary),
    },
    {
      title: '分包类型',
      dataIndex: 'type',
      width: 84,
      render: (_, record) =>
        enumText(SUB_CONTRACT_TYPE, record.type, record.type ?? '-'),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 68,
      render: (_, record) => (
        <Tag color={enumColor(CONTRACT_STATUS, record.status)}>
          {enumText(CONTRACT_STATUS, record.status, record.status)}
        </Tag>
      ),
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
      title: '付款',
      dataIndex: 'paid_amt',
      width: 106,
      search: false,
      align: 'right',
      render: (_, record) => (
        <AmountProgress
          amount={record.paid_amt}
          contractAmt={record.contract_amt}
        />
      ),
    },
    {
      title: '开票',
      dataIndex: 'invoiced_amt',
      width: 106,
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
      <CrudPage<SubContractRow>
        title="分包合同"
        apiBase="/api/sub"
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={1000}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        initialFilters={initialFilters}
        emptyText={{
          filtered: '没有符合条件的合同，试试调整筛选条件',
          empty: '还没有分包合同，请先从总包合同页面创建',
        }}
        apiRef={crudRef}
        recordFiles={{ biz: 'sub' }}
        onUpdated={handleUpdated}
        onCreated={handleCreated}
        formExtra={({ record, form }) => (
          <SubContractBondFields form={form} subContractId={record?.id} />
        )}
      />
      <SubContractDetailDrawer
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

export default SubContractPage;
