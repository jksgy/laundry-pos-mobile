import type Database from 'better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import dayjs from 'dayjs';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type { AppDatabase } from './index';

export interface MigrationJournal {
  entries: Array<{ idx: number; tag: string; when: number }>;
}

export interface RunMigrationsOptions {
  sqlite: Database.Database;
  db: AppDatabase;
  dbPath: string;
  migrationsFolder: string;
  backupDir?: string;
}

/**
 * 检查是否有待执行的迁移
 */
export function getPendingMigrationCount(
  sqlite: Database.Database,
  migrationsFolder: string
): number {
  const journalPath = join(migrationsFolder, 'meta', '_journal.json');
  if (!existsSync(journalPath)) {
    return 0;
  }
  const journal = JSON.parse(readFileSync(journalPath, 'utf-8')) as MigrationJournal;
  const totalMigrations = journal.entries.length;

  const tableExists = sqlite
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'`
    )
    .get();

  if (!tableExists) {
    return totalMigrations;
  }

  const row = sqlite.prepare(`SELECT COUNT(*) as cnt FROM __drizzle_migrations`).get() as {
    cnt: number;
  };
  return Math.max(0, totalMigrations - row.cnt);
}

/**
 * 执行数据库迁移：若检测到已有文件数据库存在待执行迁移，先执行 Online Backup 自动备份
 */
export async function runMigrations(
  options: RunMigrationsOptions
): Promise<{ pendingCount: number; backupFilePath: string | null }> {
  const { sqlite, db, dbPath, migrationsFolder, backupDir } = options;
  const pendingCount = getPendingMigrationCount(sqlite, migrationsFolder);
  let backupFilePath: string | null = null;

  if (pendingCount > 0 && dbPath !== ':memory:' && backupDir && existsSync(dbPath)) {
    // 检查是否已有业务表（非全新空库）才需要迁移前备份
    const existingTables = sqlite
      .prepare(
        `SELECT COUNT(*) as cnt FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`
      )
      .get() as { cnt: number };

    if (existingTables.cnt > 0) {
      const ts = dayjs().format('YYYYMMDD_HHmmss');
      backupFilePath = join(backupDir, `pre_migration_${ts}.db`);
      await sqlite.backup(backupFilePath);
    }
  }

  if (pendingCount > 0) {
    migrate(db, { migrationsFolder });
  }

  return { pendingCount, backupFilePath };
}

/**
 * 数据库完整性检查（启动用 quick_check，恢复校验用 full integrity_check）
 */
export function checkDatabaseIntegrity(
  sqlite: Database.Database,
  full = false
): { ok: boolean; messages: string[] } {
  const pragma = full ? 'integrity_check' : 'quick_check';
  const rows = sqlite.pragma(pragma) as Array<Record<string, string>>;
  const messages = rows.map((row) => Object.values(row)[0] ?? '');
  const ok = messages.length === 1 && messages[0].toLowerCase() === 'ok';
  return { ok, messages };
}

/**
 * 解析打包后与开发期的 migrations 目录路径
 */
export function resolveMigrationsFolder(isPackaged: boolean, resourcesPath: string): string {
  if (isPackaged) {
    return join(resourcesPath, 'drizzle');
  }
  return join(process.cwd(), 'drizzle');
}
