import type { FormRule } from 'antd';

/**
 * 账户三要素（账户名称 / 收款账号 / 开户银行）的校验规则单一来源。
 * 收款列表、付款列表、合同详情收付流水三处共用，避免同一条规则出现三份拷贝后漂移。
 */

export const DEFAULT_ACCOUNT_NO_LABEL = '收款账号';
export const DEFAULT_ACCOUNT_BANK_LABEL = '开户银行';

/** 默认文案，与 server/routes/business.mjs 的 validateAccountFields 同口径 */
export const ACCOUNT_NAME_REQUIRED_MESSAGE = `填写${DEFAULT_ACCOUNT_NO_LABEL}或${DEFAULT_ACCOUNT_BANK_LABEL}时，必须填写账户名称`;
export const ACCOUNT_SWAPPED_MESSAGE = `${DEFAULT_ACCOUNT_NO_LABEL}与${DEFAULT_ACCOUNT_BANK_LABEL}疑似填反，请核对后重新填写`;

/** 开户银行被填成一长串纯数字时，判定为与账号录反 */
const BANK_LIKE_DIGITS = /^\d{8,}$/;
const DIGITS_ONLY = /^\d+$/;

export interface AccountRuleLabels {
  /** 账号字段文案，默认「收款账号」 */
  noLabel?: string;
  /** 开户银行字段文案，默认「开户银行」 */
  bankLabel?: string;
}

/**
 * 生成「账户名称」字段的联动校验规则，需与 Form.Item 的
 * `dependencies: ['acct_no', 'acct_bank']` 配合才能在改动后重新触发。
 * 规则本体与后端 validateAccountFields 一致：
 * 1. 填了账号或开户银行就必须填账户名称（三者全空允许，对应现金与班组代付）
 * 2. 开户银行是长数字串而账号不是纯数字时，判定两列录反
 */
export function createAccountRules(labels: AccountRuleLabels = {}): FormRule[] {
  const noLabel = labels.noLabel ?? DEFAULT_ACCOUNT_NO_LABEL;
  const bankLabel = labels.bankLabel ?? DEFAULT_ACCOUNT_BANK_LABEL;
  const requiredMessage = `填写${noLabel}或${bankLabel}时，必须填写账户名称`;
  const swappedMessage = `${noLabel}与${bankLabel}疑似填反，请核对后重新填写`;

  return [
    ({ getFieldValue }) => ({
      validator: (_, value) => {
        const acctNo = String(getFieldValue('acct_no') ?? '').trim();
        const acctBank = String(getFieldValue('acct_bank') ?? '').trim();
        if (!String(value ?? '').trim() && (acctNo || acctBank)) {
          return Promise.reject(new Error(requiredMessage));
        }
        if (
          acctNo &&
          acctBank &&
          BANK_LIKE_DIGITS.test(acctBank) &&
          !DIGITS_ONLY.test(acctNo)
        ) {
          return Promise.reject(new Error(swappedMessage));
        }
        return Promise.resolve();
      },
    }),
  ];
}
