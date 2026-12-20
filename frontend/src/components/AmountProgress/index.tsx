import { Flex, Progress, Tooltip, Typography, theme } from 'antd';
import Decimal from 'decimal.js';
import { formatAmount } from '@/utils/format';

export interface AmountProgressProps {
  amount?: string | number | null;
  contractAmt?: string | number | null;
  settleAmt?: string | number | null;
  settleDate?: string | null;
}

/** 金额 + 进度条 + 百分比；已结算时按结算金额核算，否则按合同金额 */
const AmountProgress: React.FC<AmountProgressProps> = ({
  amount,
  contractAmt,
  settleAmt,
  settleDate,
}) => {
  const { token } = theme.useToken();
  const settled = Boolean(settleDate) && Number(settleAmt) > 0;
  const total = Number(settled ? settleAmt : contractAmt) || 0;
  const done = Number(amount ?? 0);
  const percent =
    Number.isFinite(total) && total > 0 && Number.isFinite(done)
      ? new Decimal(done).div(total).times(100).toNumber()
      : 0;
  const barPercent = Math.min(100, Math.max(0, percent));
  const over = percent > 100;
  const basisLabel = settled ? '结算金额' : '合同金额';
  return (
    <Flex vertical gap={2} justify="center" style={{ height: 42 }}>
      <Typography.Text strong style={{ lineHeight: '20px' }}>
        {formatAmount(amount ?? 0)}
      </Typography.Text>
      <Flex align="center" gap={8} style={{ height: 20 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Progress
            percent={barPercent}
            showInfo={false}
            size="small"
            status={over ? 'exception' : 'normal'}
            strokeColor={over ? token.colorError : token.colorPrimary}
            railColor={token.colorFillSecondary}
          />
        </div>
        <Tooltip title={`核算基准：${basisLabel} ${formatAmount(total)}`}>
          <Typography.Text
            type={over ? 'danger' : 'secondary'}
            style={{ fontSize: 12, lineHeight: '20px', whiteSpace: 'nowrap' }}
          >
            {`${percent.toFixed(1)}%`}
          </Typography.Text>
        </Tooltip>
      </Flex>
    </Flex>
  );
};

export default AmountProgress;
