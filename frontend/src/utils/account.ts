import type { FormRule } from 'antd';

/**
 * 账户三要素（账户名称 / 收款账号 / 开户银行）的校验规则单一来源。
 * 收款列表、付款列表、合同详情收付流水三处共用，避免同一条规则出现三份拷贝后漂移。
 */

const DEFAULT_ACCOUNT_NO_LABEL = '收款账号';
const DEFAULT_ACCOUNT_BANK_LABEL = '开户银行';
const DEFAULT_ACCOUNT_NAME_LABEL = '账户名称';
const DEFAULT_FIELDS = {
  name: 'acct_name',
  no: 'acct_no',
  bank: 'acct_bank',
};

/** 开户银行被填成一长串纯数字时，判定为与账号录反 */
const BANK_LIKE_DIGITS = /^\d{8,}$/;
const DIGITS_ONLY = /^\d+$/;

export interface AccountRuleLabels {
  /** 账号字段文案，默认「收款账号」 */
  noLabel?: string;
  /** 开户银行字段文案，默认「开户银行」 */
  bankLabel?: string;
  /** 账户名称字段文案，默认「账户名称」 */
  nameLabel?: string;
  /** 字段名映射，默认 acct_name / acct_no / acct_bank */
  fields?: { name: string; no: string; bank: string };
}

/**
 * 生成「账户名称」字段的联动校验规则，需与 Form.Item 的
 * `dependencies: ['<no 字段>', '<bank 字段>']` 配合才能在改动后重新触发。
 * 规则本体与后端 utils/validation.mjs 的 validateAccountFields 一致：
 * 1. 填了账号或开户银行就必须填账户名称（三者全空允许，对应现金与班组代付）
 * 2. 开户银行是长数字串而账号不是纯数字时，判定两列录反
 * 担保缴纳方 / 收款方账户通过 labels.fields 传入自定义字段名复用本函数。
 */
export function createAccountRules(labels: AccountRuleLabels = {}): FormRule[] {
  const noLabel = labels.noLabel ?? DEFAULT_ACCOUNT_NO_LABEL;
  const bankLabel = labels.bankLabel ?? DEFAULT_ACCOUNT_BANK_LABEL;
  const nameLabel = labels.nameLabel ?? DEFAULT_ACCOUNT_NAME_LABEL;
  const fields = labels.fields ?? DEFAULT_FIELDS;
  const requiredMessage = `填写${noLabel}或${bankLabel}时，必须填写${nameLabel}`;
  const swappedMessage = `${noLabel}与${bankLabel}疑似填反，请核对后重新填写`;

  return [
    ({ getFieldValue }) => ({
      validator: (_, value) => {
        const acctNo = String(getFieldValue(fields.no) ?? '').trim();
        const acctBank = String(getFieldValue(fields.bank) ?? '').trim();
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
