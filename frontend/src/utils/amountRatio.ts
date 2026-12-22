/** 行级金额占合同额/结算额比例的基准计算（发票详情与收付款详情共用） */

export interface RatioBasis {
  amount: number;
  label: '合同额' | '结算额';
  hint?: string;
}

export interface ContractAmountBasis {
  contract_amt?: string | number | null;
  settle_amt?: string | number | null;
  settle_date?: string | null;
}

export function toDateKey(value?: string | null): string {
  const matched = String(value ?? '').match(/^\d{4}-\d{2}-\d{2}/);
  return matched ? matched[0] : '';
}

/**
 * 行级占比基准：以合同结算日期为分界（含当天）。
 * 结算日前按合同额，结算日及之后按结算额（结算额未填时分母缺失，不回退合同额）。
 */
export function resolveRowAmountRatioBasis(
  contract: ContractAmountBasis | null,
  bizDate?: string | null,
): RatioBasis {
  const amountContract = Number(contract?.contract_amt) || 0;
  const amountSettlement = Number(contract?.settle_amt) || 0;
  const settlementKey = toDateKey(contract?.settle_date);
  const bizKey = toDateKey(bizDate);
  if (!settlementKey || !bizKey) {
    return { amount: amountContract, label: '合同额' };
  }
  if (bizKey < settlementKey) {
    return { amount: amountContract, label: '合同额', hint: '结算前 · ' };
  }
  return {
    amount: Math.max(amountSettlement, 0),
    label: '结算额',
    hint: '结算日及之后 · ',
  };
}
