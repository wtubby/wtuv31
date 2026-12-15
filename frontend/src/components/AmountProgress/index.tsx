import { Progress } from 'antd';

export interface AmountProgressProps {
  amount?: string | number | null;
  contractAmt?: string | number | null;
}

/** 金额 + 进度条 + 百分比（金额按接口原样显示，不做千分位/货币符号格式化） */
const AmountProgress: React.FC<AmountProgressProps> = ({
  amount,
  contractAmt,
}) => {
  const total = Number(contractAmt ?? 0);
  const done = Number(amount ?? 0);
  const percent =
    Number.isFinite(total) && total > 0 && Number.isFinite(done)
      ? (done / total) * 100
      : 0;
  const barPercent = Math.min(100, Math.max(0, percent));
  const percentText = `${percent.toFixed(1)}%`;
  const amountText =
    amount === null || amount === undefined || amount === ''
      ? '0.00'
      : String(amount);
  return (
    <div style={{ lineHeight: 1.3 }}>
      <div style={{ fontWeight: 500 }}>{amountText}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Progress
            percent={barPercent}
            showInfo={false}
            size="small"
            strokeColor="#1677ff"
            railColor="#f0f0f0"
          />
        </div>
        <span
          style={{
            color: 'rgba(0, 0, 0, 0.45)',
            fontSize: 12,
            whiteSpace: 'nowrap',
          }}
        >
          {percentText}
        </span>
      </div>
    </div>
  );
};

export default AmountProgress;
