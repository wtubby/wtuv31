import { Card, Tag, Typography } from 'antd';
import type { FC } from 'react';
import DetailDrawer from '@/components/DetailDrawer';
import RecordFilesField from '@/components/RecordFilesField';
import {
  BOND_ACTUAL_FORM,
  BOND_PLAN_FORM,
  BOND_STATUS,
  BOND_TYPE,
  enumColor,
  enumText,
} from '@/constants/enums';
import CounterpartyName from './CounterpartyName';

export interface BondDetailRecord {
  id: number;
  version: number;
  org_name?: string | null;
  main_contract_id?: number | null;
  main_contract_name?: string | null;
  main_client_name?: string | null;
  main_company_name?: string | null;
  sub_contract_id?: number | null;
  sub_contract_name?: string | null;
  sub_vendor_name?: string | null;
  sub_company_name?: string | null;
  type: string;
  status: string;
  plan_amt?: string | number | null;
  plan_form?: string | null;
  actual_form?: string | null;
  actual_amt?: string | number | null;
  issuer?: string | null;
  payee_acct_name?: string | null;
  payee_acct_no?: string | null;
  payee_acct_bank?: string | null;
  payer_acct_name?: string | null;
  payer_acct_no?: string | null;
  payer_acct_bank?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  close_date?: string | null;
  refund_amt?: string | number | null;
  remarks?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: unknown;
}

export interface BondDetailDrawerProps {
  open: boolean;
  record: BondDetailRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  canEdit?: boolean;
}

/** 担保详情抽屉：基本信息 + 底部编辑/删除操作 */
const BondDetailDrawer: FC<BondDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
  canEdit = true,
}) => (
  <DetailDrawer<BondDetailRecord>
    open={open}
    title="担保详情"
    record={record}
    onClose={onClose}
    onEdit={onEdit}
    onDelete={onDelete}
    deleteTitle="确定删除该担保记录吗？"
    width="min(760px, 100vw)"
    column={{ xs: 1, sm: 2 }}
    items={(row) => [
      {
        key: 'type',
        label: '担保类型',
        children: row.type ? (
          <Tag color={enumColor(BOND_TYPE, row.type)}>
            {enumText(BOND_TYPE, row.type, row.type)}
          </Tag>
        ) : (
          '-'
        ),
      },
      {
        key: 'status',
        label: '担保状态',
        children: (
          <Tag color={enumColor(BOND_STATUS, row.status)}>
            {enumText(BOND_STATUS, row.status, row.status ?? '-')}
          </Tag>
        ),
      },
      {
        key: 'main_contract_name',
        label: '关联总包合同',
        span: 2,
        children: row.main_contract_name || '-',
      },
      {
        key: 'sub_contract_name',
        label: '关联分包合同',
        span: 2,
        children: row.sub_contract_name || '-',
      },
      {
        key: 'counterparty',
        label: '对手单位',
        children: <CounterpartyName record={row} />,
      },
      { key: 'issuer', label: '开立机构', children: row.issuer || '-' },
      {
        key: 'plan_amt',
        label: '约定金额',
        children: (
          <Typography.Text strong>{row.plan_amt ?? '-'}</Typography.Text>
        ),
      },
      {
        key: 'plan_form',
        label: '约定形式',
        children: row.plan_form
          ? enumText(BOND_PLAN_FORM, row.plan_form, row.plan_form)
          : '-',
      },
      {
        key: 'actual_amt',
        label: '实缴金额',
        children: (
          <Typography.Text strong>{row.actual_amt ?? '-'}</Typography.Text>
        ),
      },
      {
        key: 'actual_form',
        label: '实缴形式',
        children: row.actual_form
          ? enumText(BOND_ACTUAL_FORM, row.actual_form, row.actual_form)
          : '-',
      },
      {
        key: 'payee_acct_name',
        label: '收款方账户名',
        children: row.payee_acct_name || '-',
      },
      {
        key: 'payee_acct_no',
        label: '收款方账号',
        children: row.payee_acct_no || '-',
      },
      {
        key: 'payee_acct_bank',
        label: '收款方开户银行',
        children: row.payee_acct_bank || '-',
      },
      {
        key: 'payer_acct_name',
        label: '缴纳方账户名',
        children: row.payer_acct_name || '-',
      },
      {
        key: 'payer_acct_no',
        label: '缴纳方账号',
        children: row.payer_acct_no || '-',
      },
      {
        key: 'payer_acct_bank',
        label: '缴纳方开户银行',
        children: row.payer_acct_bank || '-',
      },
      { key: 'start_date', label: '生效日期', children: row.start_date ?? '-' },
      { key: 'end_date', label: '到期日期', children: row.end_date ?? '-' },
      {
        key: 'close_date',
        label: '实际终止日期',
        children: row.close_date ?? '-',
      },
      {
        key: 'refund_amt',
        label: '实际退还金额',
        children: row.refund_amt ?? '-',
      },
      {
        key: 'remarks',
        label: '备注',
        span: 2,
        children: (
          <span style={{ whiteSpace: 'pre-wrap' }}>{row.remarks || '-'}</span>
        ),
      },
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
  >
    <Card size="small">
      <RecordFilesField
        biz="bond"
        recordId={record?.id ?? null}
        readOnly={!canEdit}
      />
    </Card>
  </DetailDrawer>
);

export default BondDetailDrawer;
