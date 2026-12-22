import { Card, Flex, Statistic, Tooltip, Typography } from 'antd';
import type { FC, ReactNode } from 'react';
import type { RatioBasis } from '@/utils/amountRatio';
import { formatCurrency } from '@/utils/format';

interface AmountRatioPanelProps {
  title: string;
  /** 标题右侧徽标（税率 Tag / 状态 Tag） */
  badge?: ReactNode;
  amount: number;
  dateText: string;
  basis: RatioBasis;
  background: string;
}

/** 详情抽屉顶部金额卡片：金额 + 徽标 + 业务日期 + 占合同额/结算额比例 */
const AmountRatioPanel: FC<AmountRatioPanelProps> = ({
  title,
  badge,
  amount,
  dateText,
  basis,
  background,
}) => {
  const ratio = basis.amount > 0 ? (amount / basis.amount) * 100 : null;
  const isOver = ratio !== null && Number(ratio.toFixed(2)) > 100;
  return (
    <Card hoverable size="small" styles={{ root: { background } }}>
      <Flex vertical align="center" gap="small">
        <Flex align="center" justify="center" gap="small" wrap>
          <Typography.Text strong>{title}</Typography.Text>
          {badge}
        </Flex>
        <Statistic value={amount} prefix="¥" precision={2} />
        <Flex justify="center" align="center" wrap gap="middle">
          <Typography.Text type="secondary">{dateText}</Typography.Text>
          {ratio !== null ? (
            <Tooltip
              title={`${basis.hint ?? ''}占${basis.label} ${ratio.toFixed(2)}%（${formatCurrency(basis.amount)}）`}
            >
              <Typography.Text type={isOver ? 'danger' : 'secondary'}>
                占{basis.label} {ratio.toFixed(2)}%
              </Typography.Text>
            </Tooltip>
          ) : null}
        </Flex>
      </Flex>
    </Card>
  );
};

export default AmountRatioPanel;
