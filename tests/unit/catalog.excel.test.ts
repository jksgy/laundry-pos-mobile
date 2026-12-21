import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { seedDefaultCatalogIfNeeded } from '@main/db/seed/defaultCatalog';
import { catalogService } from '@main/services/catalog.service';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('价格表 Excel 导出与导入差异预览闭环', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = mkdtempSync(join(tmpdir(), 'laundry-excel-test-'));
    const { sqlite, db, dbPath } = openDatabase(':memory:');
    await runMigrations({ sqlite, db, dbPath, migrationsFolder: MIGRATIONS_FOLDER });
    seedDefaultCatalogIfNeeded();
  });

  afterEach(() => {
    closeDatabase();
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('导出价格表 -> 修改数据库单价 -> 导入原 Excel 应精确识别修改 1 项并恢复价格', async () => {
    const filePath = join(tmpDir, 'prices.xlsx');
    await catalogService.exportPricesExcel(filePath);

    // 把“衬衫-干洗”从 15 元改成 18 元
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;
    catalogService.batchSavePrices([
      { categoryId: shirt.id, serviceTypeId: dryClean.id, priceMode: 'piece', price: 1800 }
    ]);

    // 导入刚才导出的 15 元价格表
    const preview = await catalogService.previewPricesExcel(filePath);
    expect(preview.errorCount).toBe(0);
    expect(preview.insertCount).toBe(0);
    expect(preview.updateCount).toBe(1);

    const changed = preview.rows.find((r) => r.action === 'update')!;
    expect(changed.categoryName).toBe('衬衫');
    expect(changed.serviceName).toBe('干洗');
    expect(changed.priceFen).toBe(1500);

    // 确认写入
    const res = catalogService.confirmImportPrices(preview.rows);
    expect(res).toEqual({ inserted: 0, updated: 1 });

    const after = catalogService.getFull();
    const restored = after.prices.find(
      (p) => p.categoryId === shirt.id && p.serviceTypeId === dryClean.id
    )!;
    expect(restored.price).toBe(1500);
  });
});
