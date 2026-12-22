import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import AdmZip from 'adm-zip';
import { existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { getAppPaths } from '@main/paths';
import { runMigrations } from '@main/db/migrate';
import { seedDefaultCatalogIfNeeded } from '@main/db/seed/defaultCatalog';
import { authService } from '@main/services/auth.service';
import { catalogService } from '@main/services/catalog.service';
import { consumableService } from '@main/services/consumable.service';
import { demoDataService } from '@main/services/demoData.service';
import { expenseService } from '@main/services/expense.service';
import { memberService, seedDefaultMemberRulesIfNeeded } from '@main/services/member.service';
import { migrationExportService } from '@main/services/migrationExport.service';
import { orderService } from '@main/services/order.service';
import { refundService } from '@main/services/refund.service';
import { reportService } from '@main/services/report.service';
import { shiftService } from '@main/services/shift.service';
import { todayDateStr } from '@main/utils/time';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('阶段 6：SQL 聚合报表口径、交班一致性、索引计划、耗材与迁移包导出', () => {
  let staffId: number;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'laundry-stage6-'));
    getAppPaths(tempDir);
    authService.resetStateForTest();
    const { sqlite, db, dbPath } = openDatabase(':memory:');
    await runMigrations({ sqlite, db, dbPath, migrationsFolder: MIGRATIONS_FOLDER });
    const manager = authService.initSetup({
      shopName: '洁净干洗',
      shopPhone: '13800138000',
      shopAddress: '人民路 8 号',
      managerName: '张店长',
      pin: '1234'
    });
    staffId = manager.id;
    seedDefaultCatalogIfNeeded();
    seedDefaultMemberRulesIfNeeded();
  });

  afterEach(() => {
    authService.resetStateForTest();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('固定种子数据的营业实收、余额消费、退款、利润应与交班合计完全一致', () => {
    const today = todayDateStr();
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    // 开班备用金 200 元
    shiftService.open({ openingCashFen: 20000 }, staffId);

    // 会员充值 100 元（微信）
    const m = memberService.create({ phone: '13899990001', name: '测试会员' }, { staffId });
    memberService.recharge(
      { memberId: m.id, payAmount: 10000, giftAmount: 0, payMethod: 'wechat' },
      { staffId }
    );

    // 订单 1：现金 30 + 余额 20 = 50 元
    orderService.create(
      {
        memberId: m.id,
        customerName: m.name,
        customerPhone: m.phone,
        expectedPickupDate: today,
        expectedPayableAmount: 5000,
        items: [
          {
            categoryId: shirt.id,
            serviceTypeId: dryClean.id,
            priceMode: 'piece',
            unitPrice: 5000,
            quantityX100: 100,
            addons: [],
            defects: [],
            accessories: [],
            photoPaths: []
          }
        ],
        payments: [
          { payMethod: 'cash', amount: 3000 },
          { payMethod: 'balance', amount: 2000 }
        ]
      },
      { staffId }
    );

    // 订单 2：支付宝 40 元，随后部分退款 10 元
    const o2 = orderService.create(
      {
        customerName: '散客',
        customerPhone: '',
        expectedPickupDate: today,
        expectedPayableAmount: 4000,
        items: [
          {
            categoryId: shirt.id,
            serviceTypeId: dryClean.id,
            priceMode: 'piece',
            unitPrice: 4000,
            quantityX100: 100,
            addons: [],
            defects: [],
            accessories: [],
            photoPaths: []
          }
        ],
        payments: [{ payMethod: 'alipay', amount: 4000 }]
      },
      { staffId }
    );
    refundService.refund({ orderId: o2.id, amount: 1000, reason: '部分退' }, { staffId });

    // 支出 15 元（现金）
    expenseService.create({ category: '洗涤耗材', amount: 1500, payMethod: 'cash' }, staffId);

    const range = { startDate: today, endDate: today };
    const summary = reportService.businessSummary(range);
    const staffStats = reportService.byStaff(range).find((s) => s.staffId === staffId)!;
    const profit = reportService.profit(range);
    const curShift = shiftService.getCurrent(staffId)!;

    // 营业实收 = 现金 3000 + 支付宝 4000 = 7000（不含余额 2000 与充值 10000）
    expect(summary.realIncomeFen).toBe(7000);
    expect(summary.balanceConsumeFen).toBe(2000);
    expect(summary.rechargeFen).toBe(10000);
    expect(summary.refundNonBalanceFen).toBe(1000);
    expect(summary.netCashflowFen).toBe(7000 + 10000 - 1000);

    // 员工业绩报表与交班单完全一致
    expect(staffStats.realIncomeFen).toBe(
      curShift.stats.orderIncomeCash + curShift.stats.orderIncomeWechat + curShift.stats.orderIncomeAlipay
    );
    expect(staffStats.balanceConsumeFen).toBe(curShift.stats.orderIncomeBalance);
    expect(staffStats.rechargeFen).toBe(curShift.stats.rechargeWechat);

    // 经营毛利 = (7000 + 2000 - 1000) - 1500 = 6500
    expect(profit.grossProfitFen).toBe(6500);

    // EXPLAIN QUERY PLAN 应命中索引（包含 USING INDEX 或 SEARCH）
    const plans = reportService.explainCoreQueries(range);
    for (const p of plans) {
      expect(p.plan.join(' ')).toMatch(/SEARCH|INDEX/i);
    }
  });

  it('耗材出入库低库存预警、演示数据生成与多 Sheet Excel / 迁移 ZIP 包导出应正常工作', async () => {
    // 耗材
    const c = consumableService.save(
      { name: '干洗溶剂', unit: '桶', minStock: 5, unitPriceFen: 12000 },
      staffId
    );
    expect(c.isLowStock).toBe(true);
    const afterIn = consumableService.changeStock(
      { consumableId: c.id, type: 'in', quantity: 10 },
      staffId
    );
    expect(afterIn.stock).toBe(10);
    expect(afterIn.isLowStock).toBe(false);

    // 小规模演示数据生成
    const demoRes = demoDataService.generate('demo', staffId, { members: 20, orders: 50 });
    expect(demoRes.membersCreated).toBe(20);
    expect(demoRes.ordersCreated).toBe(50);

    // 多 Sheet Excel 报表导出
    const today = todayDateStr();
    const xlsxPath = join(tempDir, 'report.xlsx');
    await reportService.exportReportExcel({ startDate: '2026-01-01', endDate: today }, xlsxPath, true);
    expect(existsSync(xlsxPath)).toBe(true);

    // 迁移数据包导出并校验 ZIP 内 JSON 结构
    const zipPath = join(tempDir, 'migration.zip');
    const mig = migrationExportService.exportPackage(zipPath, staffId, join(tempDir, 'photos'));
    expect(mig.fileSize).toBeGreaterThan(100);
    const zip = new AdmZip(zipPath);
    const dataJson = JSON.parse(zip.readAsText('data.json'));
    expect(dataJson.schemaVersion).toBe('1.0.0');
    expect(dataJson.shopInfo.shopName).toBe('洁净干洗');
    expect(Array.isArray(dataJson.tables.orders)).toBe(true);
    expect(dataJson.tables.orders.length).toBe(50);
  });
});
