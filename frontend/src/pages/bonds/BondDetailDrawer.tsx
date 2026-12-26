import {
  HistoryOutlined,
  PaperClipOutlined,
  SafetyCertificateOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import type { DescriptionsProps, TableProps, TabsProps } from 'antd';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Flex,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
  theme,
} from 'antd';
import type { FC, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  type BondLogItem,
  type BondRecord,
  getBondDetail,
  getBondLogs,
} from '@/api/bonds';
import OperationLogPanel from '@/components/OperationLogPanel';
import RecordFilesField from '@/components/RecordFilesField';
import {
  BOND_ACTUAL_FORM,
  BOND_PLAN_FORM,
  BOND_TYPE,
  enumColor,
  enumText,
} from '@/constants/enums';
import { LOG_FIELDS } from '@/constants/logFields';
import { type EffectiveStatus, resolveEffectiveStatus } from '@/utils/bond';
import { formatCurrency, formatCurrencyOrDash } from '@/utils/format';
import {
  BondRefundModal,
  BondRegisterModal,
  BondRenewModal,
  BondUndoRefundModal,
} from './BondWorkflowModals';
import CounterpartyName from './CounterpartyName';

export interface BondDetailDrawerProps {
  open: boolean;
  record: BondRecord | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  canEdit?: boolean;
  /** 切换当前查看的担保记录（续保链点击 / 流程完成后定位新记录） */
  onSelectRecord: (record: BondRecord) => void;
  /** 列表数据变更后刷新 */
  onRefresh: () => void;
}

function effectiveTag(effective: EffectiveStatus) {
  return (
    <Tag color={effective.color} style={{ margin: 0 }}>
      {effective.label}
    </Tag>
  );
}

const BondAmountPanel: FC<{
  record: BondRecord;
  effective: EffectiveStatus;
  background: string;
}> = ({ record, effective, background }) => {
  const hasActual =
    record.actual_amt !== null &&
    record.actual_amt !== undefined &&
    record.actual_amt !== '';
  const mainAmount = hasActual
    ? Number(record.actual_amt)
    : Number(record.plan_amt) || 0;
  return (
    <Card hoverable size="small" styles={{ root: { background } }}>
      <Flex vertical align="center" gap="small">
        <Flex align="center" justify="center" gap="small" wrap>
          <Typography.Text strong>
            {hasActual ? '实缴金额' : '约定金额'}
          </Typography.Text>
          {effectiveTag(effective)}
        </Flex>
        <Statistic value={mainAmount} prefix="¥" precision={2} />
        <Flex justify="center" align="center" wrap gap="small">
          <Typography.Text type="secondary">
            约定 {formatCurrency(record.plan_amt)}
          </Typography.Text>
          <Typography.Text type="secondary">·</Typography.Text>
          <Typography.Text type="secondary">
            {enumText(
              BOND_PLAN_FORM,
              record.plan_form,
              record.plan_form ?? '-',
            )}
          </Typography.Text>
        </Flex>
      </Flex>
    </Card>
  );
};

const AccountValue: FC<{
  name?: string | null;
  no?: string | null;
  bank?: string | null;
}> = ({ name, no, bank }) => {
  if (!name && !no && !bank) {
    return <>-</>;
  }
  return (
    <Flex vertical gap={2}>
      <span>{name || '-'}</span>
      <Typography.Text type="secondary">
        {bank || '-'} · {no || '-'}
      </Typography.Text>
    </Flex>
  );
};

/** 担保详情抽屉：顶部金额与状态概览 + 担保信息 / 续保记录 / 附件 / 操作记录 */
const BondDetailDrawer: FC<BondDetailDrawerProps> = ({
  open,
  record,
  onClose,
  onEdit,
  onDelete,
  canEdit = true,
  onSelectRecord,
  onRefresh,
}) => {
  const { token } = theme.useToken();
  const [activeTab, setActiveTab] = useState('info');
  const [chain, setChain] = useState<BondRecord[]>([]);
  const [chainLoading, setChainLoading] = useState(false);
  const [logs, setLogs] = useState<BondLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [modal, setModal] = useState<
    'register' | 'refund' | 'renew' | 'undo-refund' | null
  >(null);

  const recordId = record?.id;
  const recordVersion = record?.version;

  useEffect(() => {
    if (!open) {
      setActiveTab('info');
      setChain([]);
      setLogs([]);
      setModal(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !recordId) return;
    let cancelled = false;
    setChainLoading(true);
    getBondDetail(recordId)
      .then((res) => {
        if (cancelled) return;
        setChain(res.data?.chain ?? []);
      })
      .catch(() => {
        if (!cancelled) setChain([]);
      })
      .finally(() => {
        if (!cancelled) setChainLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, recordId, recordVersion]);

  useEffect(() => {
    if (!open || !recordId) return;
    let cancelled = false;
    setLogsLoading(true);
    getBondLogs(recordId)
      .then((res) => {
        if (cancelled) return;
        setLogs(res.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setLogs([]);
      })
      .finally(() => {
        if (!cancelled) setLogsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, recordId, recordVersion]);

  if (!record) {
    return (
      <Drawer
        title="担保详情"
        open={open}
        size="min(960px, 100vw)"
        onClose={onClose}
        destroyOnHidden
      />
    );
  }

  const effective = resolveEffectiveStatus(record);
  const isUpstream = Boolean(record.main_contract_id);
  const contractName =
    record.main_contract_name || record.sub_contract_name || '';
  const drawerTitle = contractName ? `${contractName} — 担保详情` : '担保详情';
  const successor =
    chain.find((item) => item.renewed_from_id === record.id) ??
    (record.renewed_to_id
      ? chain.find((item) => item.id === record.renewed_to_id)
      : undefined) ??
    null;
  const hasSuccessor = Boolean(successor || record.renewed_to_id);
  const isLetter = record.actual_form === 'letter';
  const isCash = record.actual_form === 'cash';
  const hasActual =
    record.actual_amt !== null &&
    record.actual_amt !== undefined &&
    record.actual_amt !== '';

  const handleFlowSuccess = (next: BondRecord) => {
    setModal(null);
    onSelectRecord(next);
    onRefresh();
  };

  const amountBackground =
    effective.kind === 'pending'
      ? token.colorInfoBg
      : effective.kind === 'active'
        ? token.colorSuccessBg
        : effective.kind === 'near_due' || effective.kind === 'expired'
          ? token.colorWarningBg
          : effective.kind === 'overdue'
            ? token.colorErrorBg
            : token.colorFillAlter;

  const topItems: DescriptionsProps['items'] = [
    {
      key: 'counterparty',
      label: '对手单位',
      children: <CounterpartyName record={record} />,
    },
    {
      key: 'org',
      label: '我方主体',
      children: record.org_name || '-',
    },
    {
      key: 'type',
      label: '担保类型',
      children: record.type ? (
        <Tag color={enumColor(BOND_TYPE, record.type)} style={{ margin: 0 }}>
          {enumText(BOND_TYPE, record.type, record.type)}
        </Tag>
      ) : (
        '-'
      ),
    },
    {
      key: 'end_date',
      label: '到期日期',
      children: record.end_date || '-',
    },
  ];

  let notice: {
    type: 'info' | 'warning' | 'error' | 'success';
    title: string;
    description?: string;
    action?: ReactNode;
  } | null = null;

  if (effective.kind === 'pending') {
    notice = {
      type: 'info',
      title: '该担保尚待登记，请补充实际缴纳信息',
      description: '登记后担保进入「担保中」状态，可继续补充凭证附件。',
    };
  } else if (effective.kind === 'overdue') {
    notice = {
      type: 'error',
      title: `${isLetter ? '保函' : '担保'}已于 ${record.end_date} 到期，已脱保 ${Math.abs(effective.days ?? 0)} 天`,
      description: isLetter
        ? '工程尚未竣工且担保已断档，请及时续登记保函。'
        : '请核对履约情况并办理退还。',
      action: canEdit ? (
        <Space wrap>
          {isLetter && !hasSuccessor ? (
            <Button
              size="small"
              type="primary"
              onClick={() => setModal('renew')}
            >
              续登记保函
            </Button>
          ) : null}
          {isCash ? (
            <Button size="small" onClick={() => setModal('refund')}>
              退还
            </Button>
          ) : null}
        </Space>
      ) : undefined,
    };
  } else if (effective.kind === 'expired') {
    notice = hasSuccessor
      ? {
          type: 'info',
          title: '该保函已续保，原记录已过期',
          description: successor
            ? `新保函生效日期 ${successor.start_date || '-'}，到期日期 ${successor.end_date || '-'}。`
            : undefined,
          action: successor ? (
            <Button
              size="small"
              onClick={() => {
                onSelectRecord(successor);
                setActiveTab('info');
              }}
            >
              查看新保函
            </Button>
          ) : undefined,
        }
      : {
          type: 'info',
          title: `${isLetter ? '保函' : '担保'}已于 ${record.end_date || '-'} 到期，已过期`,
          description: record.contract_finish_date
            ? '项目已竣工，保函自然到期，无需再处理。'
            : undefined,
        };
  } else if (effective.kind === 'near_due') {
    notice = {
      type: 'warning',
      title: `${isLetter ? '保函' : '担保'}将于 ${record.end_date} 到期（剩 ${effective.days ?? 0} 天）`,
      description: isLetter ? '建议及时续登记保函，避免担保脱保。' : undefined,
      action: canEdit ? (
        <Space wrap>
          {isLetter && !hasSuccessor ? (
            <Button
              size="small"
              type="primary"
              onClick={() => setModal('renew')}
            >
              续登记保函
            </Button>
          ) : null}
          {isCash ? (
            <Button size="small" onClick={() => setModal('refund')}>
              办理退还
            </Button>
          ) : null}
        </Space>
      ) : undefined,
    };
  } else if (effective.kind === 'refunded') {
    notice = {
      type: 'success',
      title: `已办理退还（${record.close_date || '-'}）`,
      description:
        isCash && record.refund_amt !== null && record.refund_amt !== undefined
          ? `实际退还金额 ${formatCurrency(record.refund_amt)}`
          : undefined,
      action:
        canEdit && isCash ? (
          <Button size="small" danger onClick={() => setModal('undo-refund')}>
            撤销退还
          </Button>
        ) : undefined,
    };
  }

  const agreedItems: DescriptionsProps['items'] = [
    { key: 'org', label: '签约主体', children: record.org_name || '-' },
    {
      key: 'counterparty',
      label: '对手单位',
      children: <CounterpartyName record={record} />,
    },
    {
      key: 'type',
      label: '担保类型',
      children: record.type ? (
        <Tag color={enumColor(BOND_TYPE, record.type)} style={{ margin: 0 }}>
          {enumText(BOND_TYPE, record.type, record.type)}
        </Tag>
      ) : (
        '-'
      ),
    },
    {
      key: 'plan_amt',
      label: '约定金额',
      children: (
        <Typography.Text strong>
          {formatCurrency(record.plan_amt)}
        </Typography.Text>
      ),
    },
    {
      key: 'plan_form',
      label: '约定形式',
      children: record.plan_form
        ? enumText(BOND_PLAN_FORM, record.plan_form, record.plan_form)
        : '-',
    },
    {
      key: 'direction',
      label: '担保方向',
      children: isUpstream ? '上游（关联总包合同）' : '下游（关联分包合同）',
    },
    {
      key: 'remarks',
      label: '备注',
      span: 2,
      children: (
        <span style={{ whiteSpace: 'pre-wrap' }}>{record.remarks || '-'}</span>
      ),
    },
  ];

  const actualItems: DescriptionsProps['items'] = [
    {
      key: 'actual_form',
      label: '实缴形式',
      children: record.actual_form
        ? enumText(BOND_ACTUAL_FORM, record.actual_form, record.actual_form)
        : '-',
    },
    {
      key: 'actual_amt',
      label: '实缴金额',
      children: (
        <Typography.Text strong>
          {formatCurrency(record.actual_amt)}
        </Typography.Text>
      ),
    },
    ...(isLetter
      ? [
          {
            key: 'issuer',
            label: '开立机构',
            children: record.issuer || '-',
          },
          {
            key: 'bond_no',
            label: '保函编号',
            children: record.bond_no || '-',
          },
        ]
      : []),
    {
      key: 'start_date',
      label: '生效日期',
      children: record.start_date || '-',
    },
    {
      key: 'end_date',
      label: '到期日期',
      children: record.end_date || '-',
    },
    ...(isCash
      ? [
          {
            key: 'payer_acct',
            label: '缴纳方账户',
            span: 2,
            children: (
              <AccountValue
                name={record.payer_acct_name}
                no={record.payer_acct_no}
                bank={record.payer_acct_bank}
              />
            ),
          },
        ]
      : []),
  ];

  const retireItems: DescriptionsProps['items'] = [
    {
      key: 'status',
      label: '处理结果',
      children: effectiveTag(effective),
    },
    {
      key: 'close_date',
      label: '实际终止日期',
      children: record.close_date || '-',
    },
    ...(record.refund_amt !== null &&
    record.refund_amt !== undefined &&
    record.refund_amt !== ''
      ? [
          {
            key: 'refund_amt',
            label: '实际退还金额',
            children: (
              <Typography.Text strong>
                {formatCurrency(record.refund_amt)}
              </Typography.Text>
            ),
          },
        ]
      : []),
    ...(isCash &&
    (record.payee_acct_name || record.payee_acct_no || record.payee_acct_bank)
      ? [
          {
            key: 'payee_acct',
            label: '收款方账户',
            span: 2,
            children: (
              <AccountValue
                name={record.payee_acct_name}
                no={record.payee_acct_no}
                bank={record.payee_acct_bank}
              />
            ),
          },
        ]
      : []),
    ...(hasSuccessor
      ? [
          {
            key: 'successor',
            label: '续保后记录',
            children: successor ? (
              <Typography.Link
                onClick={() => {
                  onSelectRecord(successor);
                  setActiveTab('info');
                }}
              >
                第 {chain.findIndex((item) => item.id === successor.id) + 1} 份
                · 到期 {successor.end_date || '-'}
              </Typography.Link>
            ) : (
              '-'
            ),
          },
        ]
      : []),
  ];

  const showRetireCard =
    effective.kind === 'refunded' ||
    hasSuccessor ||
    effective.kind === 'other' ||
    Boolean(record.close_date) ||
    (record.refund_amt !== null &&
      record.refund_amt !== undefined &&
      record.refund_amt !== '');

  const chainColumns: TableProps<BondRecord>['columns'] = [
    {
      title: '序号',
      key: 'seq',
      width: 110,
      render: (_, row, index) => (
        <Space size={4}>
          <span>第 {index + 1} 份</span>
          {row.id === record.id ? <Tag style={{ margin: 0 }}>当前</Tag> : null}
        </Space>
      ),
    },
    {
      title: '状态',
      key: 'status',
      width: 110,
      render: (_, row) => effectiveTag(resolveEffectiveStatus(row)),
    },
    {
      title: '保函编号',
      dataIndex: 'bond_no',
      width: 140,
      ellipsis: true,
      render: (value) => value || '-',
    },
    {
      title: '开立机构',
      dataIndex: 'issuer',
      width: 140,
      ellipsis: true,
      render: (value) => value || '-',
    },
    {
      title: '实缴金额',
      dataIndex: 'actual_amt',
      width: 130,
      align: 'right',
      render: (value) => formatCurrencyOrDash(value),
    },
    {
      title: '生效日期',
      dataIndex: 'start_date',
      width: 104,
      render: (value) => value || '-',
    },
    {
      title: '到期日期',
      dataIndex: 'end_date',
      width: 104,
      render: (value) => value || '-',
    },
    {
      title: '终止日期',
      dataIndex: 'close_date',
      width: 104,
      render: (value) => value || '-',
    },
    {
      title: '备注',
      dataIndex: 'remarks',
      ellipsis: true,
      render: (value) => value || '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 76,
      fixed: 'right',
      render: (_, row) =>
        row.id === record.id ? (
          <Typography.Text type="secondary">当前</Typography.Text>
        ) : (
          <Typography.Link
            onClick={() => {
              onSelectRecord(row);
              setActiveTab('info');
            }}
          >
            查看
          </Typography.Link>
        ),
    },
  ];

  const tabItems: TabsProps['items'] = [
    {
      key: 'info',
      label: '担保信息',
      icon: <SafetyCertificateOutlined />,
      children: (
        <Flex vertical gap="middle">
          <Card size="small" title="合同与担保约定">
            <Descriptions
              size="small"
              column={{ xs: 1, sm: 2 }}
              items={agreedItems}
            />
          </Card>
          <Card size="small" title="实缴登记信息">
            {effective.kind === 'pending' && !hasActual ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="尚未登记实际缴纳信息"
              />
            ) : (
              <Descriptions
                size="small"
                column={{ xs: 1, sm: 2 }}
                items={actualItems}
              />
            )}
          </Card>
          {showRetireCard ? (
            <Card
              size="small"
              title={hasSuccessor ? '续保与终止信息' : '退还与终止信息'}
            >
              <Descriptions
                size="small"
                column={{ xs: 1, sm: 2 }}
                items={retireItems}
              />
            </Card>
          ) : null}
        </Flex>
      ),
    },
    {
      key: 'chain',
      label: `续保记录 (${chain.length})`,
      icon: <UnorderedListOutlined />,
      children: (
        <Card size="small">
          <Typography.Text
            type="secondary"
            style={{ display: 'block', marginBottom: 8 }}
          >
            同一担保的历次续保记录（按先后顺序），点击可切换查看对应记录的详情、附件与操作记录。
          </Typography.Text>
          <Table<BondRecord>
            rowKey="id"
            size="small"
            loading={chainLoading}
            dataSource={chain}
            columns={chainColumns}
            pagination={false}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: '暂无续保记录' }}
          />
        </Card>
      ),
    },
    {
      key: 'attachments',
      label: '附件',
      icon: <PaperClipOutlined />,
      children: (
        <Card size="small">
          <Typography.Text
            type="secondary"
            style={{ display: 'block', marginBottom: 8 }}
          >
            附件按每份担保记录分别归档，续保生成的新保函请在其记录下上传保函正本等文件。
          </Typography.Text>
          <RecordFilesField
            key={record.id}
            biz="bond"
            recordId={record.id}
            readOnly={!canEdit}
            onChanged={onRefresh}
          />
        </Card>
      ),
    },
    {
      key: 'logs',
      label: `操作记录 (${logs.length})`,
      icon: <HistoryOutlined />,
      children: (
        <OperationLogPanel
          logs={logs}
          loading={logsLoading}
          moduleKey="bond"
          fieldLabels={LOG_FIELDS.bond.fields}
        />
      ),
    },
  ];

  const canDelete = Boolean(
    canEdit && onDelete && effective.kind === 'pending' && !hasSuccessor,
  );
  const canRegister = canEdit && effective.kind === 'pending';
  const canRefund =
    canEdit &&
    isCash &&
    effective.kind !== 'pending' &&
    effective.kind !== 'refunded';
  const canUndoRefund = canEdit && isCash && effective.kind === 'refunded';
  const canRenew =
    canEdit &&
    isLetter &&
    !hasSuccessor &&
    (effective.kind === 'active' ||
      effective.kind === 'near_due' ||
      effective.kind === 'overdue');

  return (
    <>
      <Drawer
        title={drawerTitle}
        open={open}
        size="min(960px, 100vw)"
        onClose={onClose}
        destroyOnHidden
        footer={
          <Flex align="center" justify="space-between" gap={12}>
            <div>
              {canDelete ? (
                <Popconfirm
                  title="确定删除该担保记录吗？"
                  description="删除后不可恢复，请确认。"
                  okText="删除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => onDelete?.()}
                >
                  <Button danger>删除</Button>
                </Popconfirm>
              ) : null}
            </div>
            <Space wrap>
              {canEdit && onEdit ? (
                <Button onClick={onEdit}>编辑</Button>
              ) : null}
              {canRefund ? (
                <Button type="primary" onClick={() => setModal('refund')}>
                  退还
                </Button>
              ) : null}
              {canUndoRefund ? (
                <Button danger onClick={() => setModal('undo-refund')}>
                  撤销退还
                </Button>
              ) : null}
              {canRenew ? (
                <Button type="primary" onClick={() => setModal('renew')}>
                  续登记保函
                </Button>
              ) : null}
              {canRegister ? (
                <Button type="primary" onClick={() => setModal('register')}>
                  登记
                </Button>
              ) : null}
              <Button onClick={onClose}>关闭</Button>
            </Space>
          </Flex>
        }
      >
        <Flex vertical gap="middle">
          <Card>
            <Row gutter={16}>
              <Col xs={24} sm={8}>
                <BondAmountPanel
                  record={record}
                  effective={effective}
                  background={amountBackground}
                />
              </Col>
              <Col xs={24} sm={16}>
                <Descriptions
                  size="small"
                  colon={false}
                  column={1}
                  items={topItems}
                />
              </Col>
            </Row>
          </Card>
          {notice ? (
            <Alert
              type={notice.type}
              showIcon
              title={notice.title}
              description={notice.description}
              action={notice.action}
            />
          ) : null}
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={tabItems}
          />
        </Flex>
      </Drawer>
      {canEdit ? (
        <>
          <BondRegisterModal
            open={modal === 'register'}
            record={record}
            onCancel={() => setModal(null)}
            onSuccess={handleFlowSuccess}
          />
          <BondRefundModal
            open={modal === 'refund'}
            record={record}
            onCancel={() => setModal(null)}
            onSuccess={handleFlowSuccess}
          />
          <BondRenewModal
            open={modal === 'renew'}
            record={record}
            onCancel={() => setModal(null)}
            onSuccess={handleFlowSuccess}
          />
          <BondUndoRefundModal
            open={modal === 'undo-refund'}
            record={record}
            onCancel={() => setModal(null)}
            onSuccess={handleFlowSuccess}
          />
        </>
      ) : null}
    </>
  );
};

export default BondDetailDrawer;
