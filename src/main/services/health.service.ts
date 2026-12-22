import dayjs from 'dayjs';
import { getSqlite } from '@main/db';
import { nowDateTime } from '@main/utils/time';

/**
 * 系统时间回拨检测：
 * 比对当前系统时钟与最新订单创建时间，若系统时间早于最新订单超过 5 分钟，返回告警提示。
 */
export function detectSystemClockRollback(currentTimeStr?: string): string | null {
  try {
    const sqlite = getSqlite();
    const row = sqlite
      .prepare(`SELECT max(created_at) AS latestAt FROM orders`)
      .get() as { latestAt: string | null } | undefined;

    if (!row?.latestAt) return null;

    const now = dayjs(currentTimeStr ?? nowDateTime());
    const latest = dayjs(row.latestAt);
    if (!now.isValid() || !latest.isValid()) return null;

    const diffMinutes = latest.diff(now, 'minute');
    if (diffMinutes >= 5) {
      return `检测到电脑系统时间（${now.format('YYYY-MM-DD HH:mm:ss')}）早于最近一笔订单时间（${row.latestAt}），请立即校准 Windows 系统时钟后再继续收银，以免报表与单号日期错乱！`;
    }
    return null;
  } catch {
    return null;
  }
}
