import type { ProColumns } from '@ant-design/pro-components';
import { Tag, Typography } from 'antd';
import type { FC } from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import AttachmentCountIcon from '@/components/AttachmentCountIcon';
import type {
  CrudFieldConfig,
  CrudPageApi,
  CrudToolbarFilter,
} from '@/components/CrudPage';
import CrudPage from '@/components/CrudPage';
import { taxRateColor } from '@/constants/enums';
import { useAuth } from '@/stores/authStore';
import { formatAmount } from '@/utils/format';
import type { InvoiceDetailRecord } from './InvoiceDetailDrawer';
import InvoiceInDetailDrawer from './InvoiceInDetailDrawer';
import InvoiceOutDetailDrawer from './InvoiceOutDetailDrawer';

export interface InvoiceListRow {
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
  sub_contract_name?: string | null;
  remarks?: string | null;
  /** 服务端统计的发票附件数 */
  file_count?: number | string | null;
  [key: string]: any;
}

export interface InvoiceListConfig {
  /** 页面标题：进项发票 / 销项发票 */
  title: string;
  /** 接口前缀 */
  apiBase: '/api/in' | '/api/out';
  /** 业务方向：进项 / 销项 */
  variant: 'in' | 'out';
  /** 模块权限 key */
  moduleKey: 'in' | 'out';
  /** 关联合同字段名 */
  contractField: 'main_contract_id' | 'sub_contract_id';
  /** 关联合同列标题 */
  contractLabel: string;
  /** 关联合同列取值字段 */
  contractNameField: 'main_contract_name' | 'sub_contract_name';
  /** 合同选项接口 */
  optionsUrl: string;
  /** 选择合同后带出的字段（目标字段 → 选项属性名） */
  fillFromOption: Record<string, string>;
  /** 空状态文案 */
  emptyText: { filtered: string; empty: string };
}

/** 工具栏内联筛选：关键字搜索（输入自动查询） */
const toolbarFilters: CrudToolbarFilter[] = [
  {
    type: 'keyword',
    name: 'keyword',
    placeholder: '搜索发票号码 / 销售方 / 购买方',
  },
];

/** 税率选项（进销项一致） */
const TAX_RATE_OPTIONS = [
  { label: '0', value: 0 },
  { label: '1', value: 1 },
  { label: '3', value: 3 },
  { label: '6', value: 6 },
  { label: '9', value: 9 },
  { label: '13', value: 13 },
];

/** 详情抽屉：进项与销项 props 结构一致，按方向选择 */
const DETAIL_DRAWERS: Record<
  'in' | 'out',
  FC<{
    open: boolean;
    record: InvoiceDetailRecord | null;
    canEdit?: boolean;
    onClose: () => void;
    onEdit?: () => void;
    onDelete?: () => void | Promise<void>;
    onSelectRecord?: (record: InvoiceDetailRecord) => void;
    onChanged?: () => void;
  }>
> = {
  in: InvoiceInDetailDrawer,
  out: InvoiceOutDetailDrawer,
};

/** 按配置生成表单字段 */
function buildFields(config: InvoiceListConfig): CrudFieldConfig[] {
  return [
    {
      name: config.contractField,
      label: config.contractLabel,
      type: 'select',
      required: true,
      optionsUrl: config.optionsUrl,
      // 选择合同后带出购买方与销售方，仍可修改
      fillFromOption: config.fillFromOption,
      span: 24,
    },
    {
      name: 'inv_no',
      label: '发票号码',
      type: 'text',
      required: true,
      maxLength: 50,
    },
    { name: 'inv_date', label: '开票日期', type: 'date', required: true },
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
    {
      name: 'inv_amt',
      label: '发票金额',
      type: 'decimal',
      required: true,
      // 支持红字发票负数，但禁止 0 元
      forbidZero: true,
    },
    {
      name: 'tax_rate',
      label: '税率(%)',
      type: 'radio',
      defaultValue: 9,
      block: true,
      optionType: 'button',
      buttonStyle: 'solid',
      options: TAX_RATE_OPTIONS,
    },
    {
      name: 'remarks',
      label: '备注',
      type: 'textarea',
      maxLength: 500,
      span: 24,
    },
  ];
}

/** 按配置生成列表列定义 */
function buildColumns(
  config: InvoiceListConfig,
  openDetail: (row: InvoiceListRow) => void,
): ProColumns<InvoiceListRow>[] {
  return [
    {
      title: '开票日期',
      dataIndex: 'inv_date',
      width: 94,
      sorter: true,
      defaultSortOrder: 'descend',
      search: false,
      render: (_, record) => record.inv_date ?? '-',
    },
    {
      title: '发票号码',
      dataIndex: 'inv_no',
      search: false,
      width: 200,
      render: (_, record) => (
        <>
          <AttachmentCountIcon count={record.file_count} label="发票" />
          <Typography.Link
            style={{ whiteSpace: 'normal', textAlign: 'left' }}
            onClick={() => openDetail(record)}
          >
            {record.inv_no || '-'}
          </Typography.Link>
        </>
      ),
    },
    {
      title: config.contractLabel,
      dataIndex: config.contractNameField,
      search: false,
      ellipsis: true,
    },
    {
      title: '发票金额',
      dataIndex: 'inv_amt',
      width: 110,
      search: false,
      align: 'right',
      render: (_, record) => (
        <Typography.Text
          type={Number(record.inv_amt) < 0 ? 'danger' : undefined}
        >
          {formatAmount(record.inv_amt)}
        </Typography.Text>
      ),
    },
    {
      title: '税率',
      dataIndex: 'tax_rate',
      width: 70,
      search: false,
      align: 'center',
      render: (_, record) =>
        record.tax_rate === null ||
        record.tax_rate === undefined ||
        record.tax_rate === '' ? (
          '-'
        ) : (
          <Tag color={taxRateColor(record.tax_rate)}>{record.tax_rate}%</Tag>
        ),
    },
    {
      title: '销售方',
      dataIndex: 'seller_name',
      width: 250,
      search: false,
      ellipsis: true,
    },
    {
      title: '购买方',
      dataIndex: 'buyer_name',
      width: 250,
      search: false,
      ellipsis: true,
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      width: 200,
      search: false,
      ellipsis: true,
      render: (_, record) => record.remarks || '-',
    },
  ];
}

/** 发票列表页（进项 / 销项共用，差异由 config 声明） */
const InvoiceListPage: FC<{ config: InvoiceListConfig }> = ({ config }) => {
  const { canEditModule } = useAuth();
  const canEdit = canEditModule(config.moduleKey);
  const [detail, setDetail] = useState<InvoiceListRow | null>(null);
  const crudRef = useRef<CrudPageApi<InvoiceListRow> | null>(null);
  const DetailDrawer = DETAIL_DRAWERS[config.variant];

  const fields = useMemo(() => buildFields(config), [config]);
  const openDetail = useCallback((row: InvoiceListRow) => setDetail(row), []);
  const columns = useMemo(
    () => buildColumns(config, openDetail),
    [config, openDetail],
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

  return (
    <>
      <CrudPage<InvoiceListRow>
        title={config.title}
        apiBase={config.apiBase}
        columns={columns}
        fields={fields}
        formMode="drawer"
        modalWidth={900}
        scrollX={1160}
        hideActionColumn
        toolbarFilters={toolbarFilters}
        emptyText={config.emptyText}
        apiRef={crudRef}
        canEdit={canEdit}
        recordFiles={{ biz: config.variant, enableOcr: true }}
        onUpdated={(row) => {
          setDetail((prev) => (prev && prev.id === row.id ? row : prev));
        }}
      />
      <DetailDrawer
        open={Boolean(detail)}
        record={detail}
        canEdit={canEdit}
        onClose={() => setDetail(null)}
        onEdit={canEdit ? handleDetailEdit : undefined}
        onDelete={canEdit ? handleDetailDelete : undefined}
        onSelectRecord={(next) => setDetail(next as InvoiceListRow)}
        onChanged={() => crudRef.current?.reload()}
      />
    </>
  );
};

export default InvoiceListPage;
