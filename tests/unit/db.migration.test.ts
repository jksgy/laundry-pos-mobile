import { describe, it, expect, afterEach } from 'vitest';
import { join } from 'path';
import { openDatabase, closeDatabase, transaction } from '@main/db';
import {
  runMigrations,
  getPendingMigrationCount,
  checkDatabaseIntegrity
} from '@main/db/migrate';
import { staff, setting } from '@main/db/schema';
import { eq } from 'drizzle-orm';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('数据库层与 Drizzle 迁移', () => {
  afterEach(() => {
    closeDatabase();
  });

  it('内存数据库执行迁移后应包含基础 4 张表及索引', async () => {
    const { sqlite, db, dbPath } = openDatabase(':memory:');

    expect(getPendingMigrationCount(sqlite, MIGRATIONS_FOLDER)).toBeGreaterThan(0);

    const result = await runMigrations({
      sqlite,
      db,
      dbPath,
      migrationsFolder: MIGRATIONS_FOLDER
    });
    expect(result.pendingCount).toBeGreaterThan(0);
    expect(getPendingMigrationCount(sqlite, MIGRATIONS_FOLDER)).toBe(0);

    const tables = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .all() as Array<{ name: string }>;
    const tableNames = tables.map((t) => t.name);

    expect(tableNames).toContain('staff');
    expect(tableNames).toContain('setting');
    expect(tableNames).toContain('operation_log');
    expect(tableNames).toContain('backup_record');

    const integrity = checkDatabaseIntegrity(sqlite, true);
    expect(integrity.ok).toBe(true);
  });

  it('开启 foreign_keys=ON 时应拦截无效外键写入', async () => {
    const { sqlite, db, dbPath } = openDatabase(':memory:');
    await runMigrations({ sqlite, db, dbPath, migrationsFolder: MIGRATIONS_FOLDER });

    expect(() => {
      sqlite
        .prepare(
          `INSERT INTO operation_log (staff_id, action, target_type, created_at) VALUES (9999, 'TEST', 'staff', '2026-12-21 12:00:00')`
        )
        .run();
    }).toThrow(/FOREIGN KEY constraint failed/);
  });

  it('transaction() 内部发生异常时应整体回滚', async () => {
    const { sqlite, db, dbPath } = openDatabase(':memory:');
    await runMigrations({ sqlite, db, dbPath, migrationsFolder: MIGRATIONS_FOLDER });

    const now = '2026-12-21 12:00:00';
    expect(() => {
      transaction((txDb) => {
        txDb
          .insert(staff)
          .values({
            name: '测试店长',
            pinHash: 'hash',
            role: 'manager',
            permissions: '[]',
            createdAt: now,
            updatedAt: now
          })
          .run();

        txDb
          .insert(setting)
          .values({
            key: 'shop.name',
            value: '"洁净洗衣"',
            updatedAt: now
          })
          .run();

        throw new Error('模拟业务失败');
      });
    }).toThrow('模拟业务失败');

    const staffList = db.select().from(staff).all();
    const settingRow = db.select().from(setting).where(eq(setting.key, 'shop.name')).get();
    expect(staffList).toHaveLength(0);
    expect(settingRow).toBeUndefined();
  });
});
