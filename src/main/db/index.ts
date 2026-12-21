import Database from 'better-sqlite3';
import { existsSync } from 'fs';
import { join } from 'path';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export interface DatabaseContext {
  sqlite: Database.Database;
  db: AppDatabase;
  dbPath: string;
}

let currentCtx: DatabaseContext | null = null;

/**
 * 解析打包环境（app.asar.unpacked）中的 better-sqlite3 原生二进制路径
 */
export function resolveNativeBindingPath(): string | undefined {
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (!resourcesPath) return undefined;
  const candidate = join(
    resourcesPath,
    'app.asar.unpacked',
    'node_modules',
    'better-sqlite3',
    'prebuilds',
    `${process.platform}-${process.arch}.node`
  );
  return existsSync(candidate) ? candidate : undefined;
}

/**
 * 打开 SQLite 数据库并配置 WAL / 外键 / 锁等待超时
 */
export function openDatabase(dbPath: string): DatabaseContext {
  const nativeBinding = resolveNativeBindingPath();
  const sqlite = new Database(dbPath, nativeBinding ? { nativeBinding } : undefined);
  if (dbPath !== ':memory:') {
    sqlite.pragma('journal_mode = WAL');
  }
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('synchronous = NORMAL');

  const db = drizzle(sqlite, { schema });
  const ctx: DatabaseContext = { sqlite, db, dbPath };
  currentCtx = ctx;
  return ctx;
}

export function getDb(): AppDatabase {
  if (!currentCtx) {
    throw new Error('数据库尚未初始化，请先调用 openDatabase()');
  }
  return currentCtx.db;
}

export function getSqlite(): Database.Database {
  if (!currentCtx) {
    throw new Error('数据库尚未初始化，请先调用 openDatabase()');
  }
  return currentCtx.sqlite;
}

export function getDbPath(): string {
  if (!currentCtx) {
    throw new Error('数据库尚未初始化，请先调用 openDatabase()');
  }
  return currentCtx.dbPath;
}

export function closeDatabase(): void {
  if (currentCtx) {
    try {
      currentCtx.sqlite.close();
    } finally {
      currentCtx = null;
    }
  }
}

/**
 * 同步事务包装：任一步抛出异常自动回滚
 */
export function transaction<T>(fn: (db: AppDatabase) => T): T {
  const ctx = currentCtx;
  if (!ctx) {
    throw new Error('数据库尚未初始化，无法开启事务');
  }
  const runner = ctx.sqlite.transaction(() => fn(ctx.db));
  return runner();
}
