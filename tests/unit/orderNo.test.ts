import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { orderNoService } from '@main/services/orderNo.service';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('OrderNoService 订单号与衣物编号生成', () => {
  beforeEach(async () => {
    const { sqlite, db, dbPath } = openDatabase(':memory:');
    await runMigrations({ sqlite, db, dbPath, migrationsFolder: MIGRATIONS_FOLDER });
  });

  afterEach(() => {
    closeDatabase();
  });

  it('同日连续生成应严格递增不重复', () => {
    const d = '2026-12-21';
    const nos = Array.from({ length: 12 }, () => orderNoService.next(d));
    expect(nos[0]).toBe('2612210001');
    expect(nos[11]).toBe('2612210012');
    expect(new Set(nos).size).toBe(12);
  });

  it('跨日应自动从 0001 重置计数', () => {
    expect(orderNoService.next('2026-12-21')).toBe('2612210001');
    expect(orderNoService.next('2026-12-21')).toBe('2612210002');
    expect(orderNoService.next('2026-12-22')).toBe('2612220001');
    expect(orderNoService.next('2026-12-22')).toBe('2612220002');
  });

  it('衣物编号格式化正确', () => {
    expect(orderNoService.formatItemNo('2612210001', 1)).toBe('2612210001-01');
    expect(orderNoService.formatItemNo('2612210001', 15)).toBe('2612210001-15');
  });
});
