const AMOUNT_FORMATTER = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 金额展示：¥ 1,234.56（负数显示 ¥ -1,234.56）；非法值按 0 处理 */
export function formatCurrency(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '¥ 0.00';
  const absText = AMOUNT_FORMATTER.format(Math.abs(num));
  return num < 0 ? `¥ -${absText}` : `¥ ${absText}`;
}

/** 金额展示：空值显示 '-' */
export function formatCurrencyOrDash(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  return formatCurrency(num);
}

/** 金额千分位两位小数纯文本（不含货币符号），空值显示 '-' */
export function formatAmount(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  return AMOUNT_FORMATTER.format(num);
}
