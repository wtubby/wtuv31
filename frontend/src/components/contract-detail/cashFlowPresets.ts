import { PAYMENT_STATUS, RECEIPT_STATUS } from '@/constants/enums';
import type { CashFlowTabConfig } from './CashFlowTab';

/** 总包合同详情 · 收款记录（数据来源 /api/receive） */
export const RECEIVE_FLOW: CashFlowTabConfig = {
  source: {
    apiBase: '/api/receive',
    contractField: 'main_contract_id',
    accountsUrl: (contractId) => `/api/options/org-accounts/${contractId}`,
    partiesUrl: (contractId) =>
      `/api/options/contract-parties/main/${contractId}`,
    statusDict: RECEIPT_STATUS,
    completedStatus: 'received',
  },
  fields: {
    applyDate: 'apply_date',
    date: 'rec_date',
    amount: 'rec_amt',
    party: 'payer_name',
  },
  labels: {
    recordLabel: '收款记录',
    partyLabel: '付款方',
    applyDateLabel: '请款日期',
    dateLabel: '到账日期',
    amountLabel: '收款金额',
    totalLabel: '已到账合计',
    appliedLabel: '在途请款',
    pctLabel: '到账比例',
    confirmText: '确认到账',
    createText: '新增收款',
    partyInputLabel: '付款方名称',
    partyInputPlaceholder:
      '实际付款方（默认为合同发包单位，可改为第三方代付/银行代付）',
  },
  behavior: {
    applyDateRequired: true,
    // 收款记录列表不展示请款日期列（新增表单仍保留该字段）
    showApplyDate: false,
    allowNegativeAmount: false,
    dateBeforeMessage: '实际到账日期不能早于请款日期',
  },
};

/** 分包合同详情 · 付款记录（数据来源 /api/pay） */
export const PAYMENT_FLOW: CashFlowTabConfig = {
  source: {
    apiBase: '/api/pay',
    contractField: 'sub_contract_id',
    accountsUrl: (contractId) => `/api/options/company-accounts/${contractId}`,
    partiesUrl: (contractId) =>
      `/api/options/contract-parties/sub/${contractId}`,
    statusDict: PAYMENT_STATUS,
    completedStatus: 'paid',
  },
  fields: {
    applyDate: 'apply_date',
    date: 'pay_date',
    amount: 'pay_amt',
    party: 'payer_name',
  },
  labels: {
    recordLabel: '付款记录',
    partyLabel: '收付单位',
    applyDateLabel: '申请日期',
    dateLabel: '付款日期',
    amountLabel: '付款金额',
    totalLabel: '已付款合计',
    appliedLabel: '在途申请',
    pctLabel: '付款比例',
    confirmText: '确认付款',
    createText: '新增付款',
    partyInputLabel: '付款方名称',
    partyInputPlaceholder:
      '实际付款方（默认为合同签约主体，可改为第三方代付/银行代付）',
  },
  behavior: {
    applyDateRequired: false,
    // 付款记录列表不展示申请日期列（新增表单仍保留该字段）
    showApplyDate: false,
    allowNegativeAmount: true,
    dateBeforeMessage: '实际付款日期不能早于申请日期',
  },
};
