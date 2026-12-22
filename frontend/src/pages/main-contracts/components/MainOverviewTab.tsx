import type { DescriptionsProps } from 'antd';
import {
  Card,
  Descriptions,
  Flex,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import type { MainContractSummaryContract } from '@/components/contract-detail/types';

export interface MainOverviewTabProps {
  contract: MainContractSummaryContract;
}

interface WarrantyInfo {
  text: string;
  adjusted: boolean;
  manualOnly: boolean;
  saved?: string | null;
  derived?: string | null;
}

/** 保修截止日推导：finish_date + round(years*12) 个月 - 1 天 */
function resolveWarranty(contract: MainContractSummaryContract): WarrantyInfo {
  const rawYears = contract.warranty_years;
  const years =
    rawYears === null || rawYears === undefined || rawYears === ''
      ? null
      : Number(rawYears);
  const saved = contract.warranty_date
    ? String(contract.warranty_date).slice(0, 10)
    : null;
  const finish = contract.finish_date
    ? String(contract.finish_date).slice(0, 10)
    : null;
  const canDerive =
    Boolean(finish) && years !== null && Number.isFinite(years) && years > 0;

  if (!canDerive) {
    if (saved) {
      return { text: `至 ${saved}`, adjusted: false, manualOnly: true, saved };
    }
    if (years === 0) {
      return { text: '0 年', adjusted: false, manualOnly: false };
    }
    return { text: '-', adjusted: false, manualOnly: false };
  }

  const months = Math.round((years as number) * 12);
  const derived = dayjs(finish)
    .add(months, 'month')
    .subtract(1, 'day')
    .format('YYYY-MM-DD');
  const adjusted =
    Boolean(saved) && dayjs(saved).format('YYYY-MM-DD') !== derived;
  return {
    text: `${years} 年（至 ${derived}）`,
    adjusted,
    manualOnly: false,
    saved,
    derived,
  };
}

/** 总包合同概览 Tab：基本信息（金额口径由顶部统计卡承载，此处不重复罗列） */
const MainOverviewTab: React.FC<MainOverviewTabProps> = ({ contract }) => {
  const durationDays =
    contract.start_date && contract.finish_date
      ? dayjs(contract.finish_date).diff(dayjs(contract.start_date), 'day')
      : null;
  const durationAbnormal = durationDays !== null && durationDays < 0;
  const warranty = resolveWarranty(contract);

  const baseItems: DescriptionsProps['items'] = [
    {
      key: 'client_name',
      label: '发包单位',
      children: contract.client_name || '-',
    },
    {
      key: 'org_name',
      label: '承包单位',
      children: contract.org_name || '-',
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
      key: 'warranty',
      label: '保修期',
      span: 2,
      children: (
        <Space size={6} wrap>
          <span>{warranty.text}</span>
          {warranty.adjusted ? (
            <Tooltip
              title={`手工填写：${warranty.saved}｜公式推导：${warranty.derived}`}
            >
              <Tag color="orange">人工调整</Tag>
            </Tooltip>
          ) : null}
          {warranty.manualOnly ? <Tag>手工填写</Tag> : null}
        </Space>
      ),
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
    </Flex>
  );
};

export default MainOverviewTab;
