import log from 'electron-log/main';
import dayjs from 'dayjs';
import { readdirSync, statSync, unlinkSync } from 'fs';
import { join } from 'path';
import { getAppPaths } from './paths';

const LOG_RETENTION_DAYS = 30;

/**
 * 初始化主进程日志：按天切分写入 userData/logs/YYYY-MM-DD.log，并清理超过 30 天的旧日志
 */
export function initLogger(): typeof log {
  const { logDir } = getAppPaths();

  log.initialize();
  log.transports.file.level = 'info';
  log.transports.file.format = '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] {text}';
  log.transports.file.resolvePathFn = () => {
    const today = dayjs().format('YYYY-MM-DD');
    return join(logDir, `${today}.log`);
  };
  log.transports.console.level = process.env.NODE_ENV === 'development' ? 'debug' : 'info';

  cleanupOldLogs(logDir, LOG_RETENTION_DAYS);
  log.info('日志系统初始化完成', { logDir });
  return log;
}

/**
 * 清理超出保留天数的历史日志文件
 */
export function cleanupOldLogs(logDir: string, retentionDays = LOG_RETENTION_DAYS): number {
  let deleted = 0;
  const cutoff = dayjs().subtract(retentionDays, 'day').valueOf();

  try {
    const files = readdirSync(logDir);
    for (const file of files) {
      if (!file.endsWith('.log')) continue;
      const fullPath = join(logDir, file);
      const stats = statSync(fullPath);
      if (stats.isFile() && stats.mtimeMs < cutoff) {
        unlinkSync(fullPath);
        deleted += 1;
      }
    }
  } catch (err) {
    log.warn('清理旧日志文件时发生异常', err);
  }
  return deleted;
}

export { log as logger };
