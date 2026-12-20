import dayjs from 'dayjs';
import { BOND_STATUS, BOND_TYPE, enumText } from '@/constants/enums';

/**
 * 担保摘要的统一解析与判定口径。
 *
 * 后端 bond_summary 格式：`type:有效状态:到期日`，多条以逗号分隔，
 * 例如 `performance:in_force:2026-12-31,migrant_worker:expired:`。
 * 有效状态已由后端按到期日修正（状态仍为担保中但到期日已过的按过期处理），
 * 前端不再重复计算过期，避免与合同详情的临期口径分叉。
 */

/** 担保摘要条目 */
export interface BondSummaryItem {
  type: string;
  status: string;
  endDate: string | null;
}

/** 临期阈值（天），与后端 contractSql.bondNearDueSql 的 45 天一致 */
export const BOND_NEAR_DUE_DAYS = 45;

/** 解析 bond_summary，兼容仅 type:status 两段的历史格式 */
export function parseBondSummary(summary?: unknown): BondSummaryItem[] {
  return String(summary ?? '')
    .split(',')
    .filter(Boolean)
    .map((pair) => {
      const [type = '', status = '', endDate = ''] = pair.split(':');
      return { type, status, endDate: endDate || null };
    })
    .filter((item) => Boolean(item.type));
}

/** 是否为有效担保：状态为担保中 */
export function isBondActive(item: BondSummaryItem): boolean {
  return item.status === 'in_force';
}

/** 距到期天数；无到期日或日期非法返回 null */
export function bondDaysToDue(endDate?: string | null): number | null {
  if (!endDate) {
    return null;
  }
  const target = dayjs(endDate);
  if (!target.isValid()) {
    return null;
  }
  return target.startOf('day').diff(dayjs().startOf('day'), 'day');
}

/** 担保展示形态：担保中 / 临期 / 已过期 / 其它状态 */
export type BondVisual = 'active' | 'near_due' | 'expired' | 'other';

/** 按状态与到期日判定展示形态 */
export function bondVisual(item: BondSummaryItem): BondVisual {
  if (!isBondActive(item)) {
    return item.status === 'expired' ? 'expired' : 'other';
  }
  const days = bondDaysToDue(item.endDate);
  if (days !== null && days <= BOND_NEAR_DUE_DAYS) {
    return 'near_due';
  }
  return 'active';
}

/** 担保条目的可读描述：类型 · 状态 · 到期情况 */
export function bondItemText(item: BondSummaryItem): string {
  const typeText = enumText(BOND_TYPE, item.type, item.type);
  const statusText = enumText(BOND_STATUS, item.status, item.status || '-');
  const days = bondDaysToDue(item.endDate);
  if (days === null) {
    return `${typeText}：${statusText}`;
  }
  if (days < 0) {
    return `${typeText}：${statusText}（已于 ${item.endDate} 到期）`;
  }
  return `${typeText}：${statusText}（${item.endDate} 到期，剩 ${days} 天）`;
}
