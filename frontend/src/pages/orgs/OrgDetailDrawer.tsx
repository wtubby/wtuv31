import { BankOutlined } from '@ant-design/icons';
import { Flex, Tag, Typography } from 'antd';
import type { FC } from 'react';
import BankAccountSection from '@/components/BankAccountSection';
import DetailDrawer from '@/components/DetailDrawer';
import { ACTIVE_STATUS, enumColor, enumText } from '@/constants/enums';

export interface OrgDetailRecord {
  id: number;
  version: number;
  code?: string | null;
  name?: string | null;
  short_name?: string | null;
  credit_code?: string | null;
  legal_person?: string | null;
  reg_capital?: string | number | null;
  establish_date?: string | null;
  address?: string | null;
  remarks?: string | null;
  is_active?: number | boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: unknown;
}

export interface OrgDetailDrawerProps {
  open: boolean;
  record: OrgDetailRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  /** 账号变更联动刷新令牌 */
  accountRefreshToken?: number;
  /** 账号新增/编辑/删除/设为默认后回调 */
  onAccountsChanged?: () => void;
  /** 是否允许维护银行账号，默认 true */
  canEdit?: boolean;
}

/** 组织详情抽屉：基本信息 + 银行账号（直接内嵌管理）+ 底部编辑/删除 */
const OrgDetailDrawer: FC<OrgDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
  accountRefreshToken,
  onAccountsChanged,
  canEdit = true,
}) => (
  <DetailDrawer<OrgDetailRecord>
    open={open}
    title="组织详情"
    record={record}
    onClose={onClose}
    onEdit={onEdit}
    onDelete={onDelete}
    deleteTitle="确定删除该组织吗？"
    width="min(860px, 100vw)"
    column={{ xs: 1, sm: 2 }}
    items={(row) => [
      {
        key: 'name',
        label: '组织全称',
        span: 2,
        children: <Typography.Text strong>{row.name || '-'}</Typography.Text>,
      },
      { key: 'code', label: '组织编码', children: row.code || '-' },
      { key: 'short_name', label: '简称', children: row.short_name || '-' },
      {
        key: 'credit_code',
        label: '统一社会信用代码',
        span: 2,
        children: row.credit_code || '-',
      },
      {
        key: 'legal_person',
        label: '法定代表人',
        children: row.legal_person || '-',
      },
      {
        key: 'reg_capital',
        label: '注册资金',
        children: row.reg_capital ?? '-',
      },
      {
        key: 'establish_date',
        label: '成立时间',
        children: row.establish_date ?? '-',
      },
      {
        key: 'is_active',
        label: '状态',
        children: (
          <Tag color={enumColor(ACTIVE_STATUS, row.is_active)}>
            {enumText(
              ACTIVE_STATUS,
              row.is_active,
              String(row.is_active ?? '-'),
            )}
          </Tag>
        ),
      },
      {
        key: 'address',
        label: '地址',
        span: 2,
        children: row.address || '-',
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
    {record ? (
      <Flex vertical gap={8}>
        <Flex align="center" gap={6}>
          <BankOutlined />
          <Typography.Text strong>银行账号</Typography.Text>
        </Flex>
        <BankAccountSection
          ownerType="org"
          owner={record}
          refreshToken={accountRefreshToken}
          onChanged={onAccountsChanged}
          readOnly={!canEdit}
        />
      </Flex>
    ) : null}
  </DetailDrawer>
);

export default OrgDetailDrawer;
