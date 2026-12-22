import type { FC } from 'react';
import CashFlowTab from './CashFlowTab';
import { PAYMENT_FLOW, RECEIVE_FLOW } from './cashFlowPresets';

/** 收/付款记录数据来源：receive=总包收款，pay=分包付款 */
export type CashFlowKind = 'receive' | 'pay';

const FLOW_CONFIG = {
  receive: RECEIVE_FLOW,
  pay: PAYMENT_FLOW,
} as const;

export interface ContractCashFlowTabProps {
  kind: CashFlowKind;
  contractId: number;
  canEdit: boolean;
  onChanged: () => void;
  refreshToken?: number;
  /** 在途金额（全量，不随多选变化） */
  appliedAmt?: string | null;
  /** 核算基准（比例分母） */
  baseAmt?: string | null;
}

/**
 * 合同详情内的收/付款记录 Tab 统一入口：
 * 总包收款与分包付款共用同一套组件，仅数据来源（接口 / 字段 / 选项 / 状态字典）由 kind 决定
 */
const ContractCashFlowTab: FC<ContractCashFlowTabProps> = ({
  kind,
  ...rest
}) => <CashFlowTab config={FLOW_CONFIG[kind]} {...rest} />;

export default ContractCashFlowTab;
