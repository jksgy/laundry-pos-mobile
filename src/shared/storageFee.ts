import { assertFen } from './money';
import type { StorageFeeMode } from './settings';

export interface StorageFeeInput {
  /** 洗完上架时间（YYYY-MM-DD 或 YYYY-MM-DD HH:mm:ss），未完成则不计费 */
  doneAt: string | null | undefined;
  /** 当前日期（YYYY-MM-DD） */
  todayDate: string;
  enabled: boolean;
  freeDays: number;
  mode: StorageFeeMode;
  unitFen: number;
  capFen: number;
}

export interface StorageFeeResult {
  /** 距离洗完已过去的天数 */
  daysSinceDone: number;
  /** 超出免费保管期的计费天数 */
  chargeableDays: number;
  /** 应收保管费（分） */
  feeFen: number;
}

function parseDateToUtcDay(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Math.floor(ms / 86400_000);
}

/**
 * 单件衣物超期保管费计算纯函数（全整数分）
 */
export function calculateStorageFee(input: StorageFeeInput): StorageFeeResult {
  assertFen(input.unitFen);
  assertFen(input.capFen);

  if (!input.enabled || !input.doneAt || input.unitFen <= 0) {
    return { daysSinceDone: 0, chargeableDays: 0, feeFen: 0 };
  }

  const doneDay = parseDateToUtcDay(input.doneAt);
  const todayDay = parseDateToUtcDay(input.todayDate);
  if (doneDay === null || todayDay === null) {
    return { daysSinceDone: 0, chargeableDays: 0, feeFen: 0 };
  }

  const daysSinceDone = Math.max(0, todayDay - doneDay);
  const freeDays = Math.max(0, Math.floor(input.freeDays));
  const chargeableDays = Math.max(0, daysSinceDone - freeDays);

  if (chargeableDays === 0) {
    return { daysSinceDone, chargeableDays: 0, feeFen: 0 };
  }

  const units =
    input.mode === 'monthly' ? Math.ceil(chargeableDays / 30) : chargeableDays;
  let feeFen = units * input.unitFen;
  if (input.capFen > 0 && feeFen > input.capFen) {
    feeFen = input.capFen;
  }

  return { daysSinceDone, chargeableDays, feeFen };
}
