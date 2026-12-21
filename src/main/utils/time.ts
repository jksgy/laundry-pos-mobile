import dayjs from 'dayjs';

/**
 * 统一本地时间字符串格式：YYYY-MM-DD HH:mm:ss
 */
export function nowDateTime(): string {
  return dayjs().format('YYYY-MM-DD HH:mm:ss');
}

export function formatDateTime(date: Date | number | string): string {
  return dayjs(date).format('YYYY-MM-DD HH:mm:ss');
}

export function todayDateStr(): string {
  return dayjs().format('YYYY-MM-DD');
}
