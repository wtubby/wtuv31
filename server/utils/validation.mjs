/**
 * 后端通用校验纯函数：零依赖、不触碰数据库，供各路由与 crud.mjs 共用。
 */

/** 校验 YYYY-MM-DD 是否为真实存在的日期 */
export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

/**
 * 收付款 / 担保账户三要素校验（单一来源）：
 * - 填写账号或开户银行时，账户名称必填；三者全空允许（现金、批量代付班组等无单一账户场景）
 * - 开户银行是长数字串而账号不是纯数字时，拦截疑似填反
 * 返回 { error } 或 null。
 */
export function validateAccountFields(
  values,
  { prefix = 'acct_', party = '收款', accountLabel = '账户名称' } = {},
) {
  const acctName = String(values[`${prefix}name`] ?? '').trim();
  const acctNo = String(values[`${prefix}no`] ?? '').trim();
  const acctBank = String(values[`${prefix}bank`] ?? '').trim();
  if (!acctName && (acctNo || acctBank)) {
    return { error: `填写${party}账号或开户银行时，必须填写${accountLabel}` };
  }
  if (!acctNo || !acctBank) return null;
  if (/^\d{8,}$/.test(acctBank) && !/^\d+$/.test(acctNo)) {
    return { error: `${party}账号与开户银行疑似填反，请核对后重新填写` };
  }
  return null;
}
