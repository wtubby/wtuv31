import { ArrowRightOutlined, FileTextOutlined } from '@ant-design/icons';
import type { DescriptionsProps } from 'antd';
import { Button, Card, Descriptions, Flex, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import type {
  SubContractSummaryContract,
  SubMainContractRef,
  SubSummaryMetrics,
} from '@/components/contract-detail/types';
import {
  CONTRACT_STATUS,
  enumColor,
  enumText,
  SUB_CONTRACT_TYPE,
} from '@/constants/enums';
import { formatCurrencyOrDash } from '@/utils/format';

export interface SubOverviewTabProps {
  contract: SubContractSummaryContract;
  metrics: SubSummaryMetrics;
  mainContract: SubMainContractRef | null;
  onOpenMain: (id: number) => void;
  canOpenMain: boolean;
}

/** 数量展示：空值 '-'，有值追加单位「笔」 */
function formatCount(value: number | null | undefined): string {
  return value === null || value === undefined ? '-' : `${value} 笔`;
}

/** 分包合同概览 Tab：基本信息 + 资金与担保 + 所属总包合同（金额口径由顶部统计卡承载，此处不重复罗列） */
const SubOverviewTab: React.FC<SubOverviewTabProps> = ({
  contract,
  metrics,
  mainContract,
  onOpenMain,
  canOpenMain,
}) => {
  const durationDays =
    contract.start_date && contract.finish_date
      ? dayjs(contract.finish_date).diff(dayjs(contract.start_date), 'day')
      : null;
  const durationAbnormal = durationDays !== null && durationDays < 0;
  const nearDueCount = metrics.bonds_near_due_count ?? 0;

  const baseItems: DescriptionsProps['items'] = [
    {
      key: 'type',
      label: '分包类型',
      children: contract.type ? (
        <Tag color={enumColor(SUB_CONTRACT_TYPE, contract.type)}>
          {enumText(SUB_CONTRACT_TYPE, contract.type, contract.type)}
        </Tag>
      ) : (
        '-'
      ),
    },
    {
      key: 'org_name',
      label: '签约主体',
      children: contract.org_name || '-',
    },
    {
      key: 'vendor_name',
      label: '分包单位',
      children: contract.vendor_name || '-',
    },
    {
      key: 'sign_date',
      label: '签约日期',
      children: contract.sign_date ?? '-',
    },
    {
      key: 'start_date',
      label: '开工日期',
      children: contract.start_date ?? '-',
    },
    {
      key: 'finish_date',
      label: '竣工日期',
      children: contract.finish_date ?? '-',
    },
    {
      key: 'duration',
      label: '工期',
      children:
        durationDays === null ? (
          '-'
        ) : (
          <Typography.Text type={durationAbnormal ? 'warning' : undefined}>
            {Math.abs(durationDays)} 天
            {durationAbnormal ? '（竣工早于开工）' : ''}
          </Typography.Text>
        ),
    },
    {
      key: 'settle_date',
      label: '结算日期',
      children: contract.settle_date ?? '-',
    },
    {
      key: 'remarks',
      label: '备注',
      span: 'filled',
      children: contract.remarks ? (
        <span style={{ whiteSpace: 'pre-wrap' }}>{contract.remarks}</span>
      ) : (
        <Typography.Text type="secondary">无备注</Typography.Text>
      ),
    },
  ];

  const fundItems: DescriptionsProps['items'] = [
    {
      key: 'base_amt',
      label: '核算基准',
      children: (
        <Space size={6} wrap>
          <span>{formatCurrencyOrDash(metrics.base_amt)}</span>
          <Tag color={metrics.is_settled ? 'success' : 'default'}>
            {metrics.is_settled ? '已结算' : '按合同额'}
          </Tag>
        </Space>
      ),
    },
    {
      key: 'bonds_in_force',
      label: '在保担保',
      children: formatCount(metrics.bonds_in_force_count),
    },
    {
      key: 'bonds_near_due',
      label: '临期担保',
      children: (
        <Typography.Text type={nearDueCount > 0 ? 'warning' : undefined}>
          {formatCount(metrics.bonds_near_due_count)}
        </Typography.Text>
      ),
    },
  ];

  const mainItems: DescriptionsProps['items'] = mainContract
    ? [
        {
          key: 'contract_name',
          label: '总包合同',
          children: mainContract.contract_name || '-',
        },
        {
          key: 'status',
          label: '合同状态',
          children: (
            <Tag color={enumColor(CONTRACT_STATUS, mainContract.status)}>
              {enumText(
                CONTRACT_STATUS,
                mainContract.status,
                mainContract.status,
              )}
            </Tag>
          ),
        },
        {
          key: 'client_name',
          label: '发包单位',
          children: mainContract.client_name || '-',
        },
        {
          key: 'org_name',
          label: '签约主体',
          children: mainContract.org_name || '-',
        },
        {
          key: 'base_amt',
          label: '核算基准',
          children: (
            <Space size={6}>
              <span>{formatCurrencyOrDash(mainContract.base_amt)}</span>
              <Tag color={mainContract.is_settled ? 'success' : 'default'}>
                {mainContract.is_settled ? '已结算' : '按合同额'}
              </Tag>
            </Space>
          ),
        },
        {
          key: 'contract_amt',
          label: '合同金额',
          children: formatCurrencyOrDash(mainContract.contract_amt),
        },
        {
          key: 'settle_amt',
          label: '结算金额',
          children: mainContract.settle_amt
            ? formatCurrencyOrDash(mainContract.settle_amt)
            : '-',
        },
        {
          key: 'sign_date',
          label: '签约日期',
          children: mainContract.sign_date ?? '-',
        },
        {
          key: 'start_date',
          label: '开工日期',
          children: mainContract.start_date ?? '-',
        },
        {
          key: 'finish_date',
          label: '竣工日期',
          children: mainContract.finish_date ?? '-',
        },
      ]
    : [];

  const descriptionStyles = {
    label: { width: 104, whiteSpace: 'nowrap' as const },
    content: { wordBreak: 'break-word' as const },
  };

  return (
    <Flex vertical gap={16}>
      <Card
        size="small"
        variant="borderless"
        title="基本信息"
        styles={{ body: { padding: 16 } }}
      >
        <Descriptions
          bordered
          size="small"
          column={{ xs: 1, sm: 2, lg: 3 }}
          styles={descriptionStyles}
          items={baseItems}
        />
      </Card>

      <Card
        size="small"
        variant="borderless"
        title="资金与担保"
        styles={{ body: { padding: 16 } }}
      >
        <Descriptions
          bordered
          size="small"
          column={{ xs: 1, sm: 2, lg: 3 }}
          styles={descriptionStyles}
          items={fundItems}
        />
      </Card>

      {mainContract ? (
        <Card
          size="small"
          title="所属总包合同"
          extra={
            <Button
              size="small"
              disabled={!canOpenMain}
              icon={<ArrowRightOutlined />}
              onClick={() => onOpenMain(mainContract.id)}
            >
              查看总包详情
            </Button>
          }
        >
          <Descriptions
            size="small"
            colon={false}
            column={{ xs: 1, sm: 2 }}
            items={mainItems}
          />
        </Card>
      ) : (
        <Card size="small" title="所属总包合同">
          <Typography.Text type="secondary">
            <FileTextOutlined /> 未找到所属总包合同
          </Typography.Text>
        </Card>
      )}
    </Flex>
  );
};

export default SubOverviewTab;
