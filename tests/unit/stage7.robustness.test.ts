import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { seedDefaultCatalogIfNeeded } from '@main/db/seed/defaultCatalog';
import { authService } from '@main/services/auth.service';
import { catalogService } from '@main/services/catalog.service';
import { demoDataService } from '@main/services/demoData.service';
import { detectSystemClockRollback } from '@main/services/health.service';
import { memberService, seedDefaultMemberRulesIfNeeded } from '@main/services/member.service';
import { orderService } from '@main/services/order.service';
import { reportService } from '@main/services/report.service';
import { todayDateStr } from '@main/utils/time';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('阶段 7：健壮性（时钟回拨）与 10 万订单 / 5 万会员性能基准', () => {
  let staffId: number;

  beforeEach(async () => {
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
  });

  it('系统时钟回拨超过 5 分钟时应准确检测到并返回告警文案', () => {
    expect(detectSystemClockRollback()).toBeNull();

    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    orderService.create(
      {
        customerName: '测试顾客',
        customerPhone: '13800000001',
        expectedPickupDate: '2026-12-25',
        expectedPayableAmount: 1500,
        items: [
          {
            categoryId: shirt.id,
            serviceTypeId: dryClean.id,
            priceMode: 'piece',
            unitPrice: 1500,
            quantityX100: 100,
            addons: [],
            defects: [],
            accessories: [],
            photoPaths: []
          }
        ],
        payments: [{ payMethod: 'cash', amount: 1500 }]
      },
      { staffId }
    );

    // 模拟电脑时间被调回 2020 年
    const warning = detectSystemClockRollback('2020-01-01 10:00:00');
    expect(warning).not.toBeNull();
    expect(warning).toContain('系统时间');

    // 正常未来时间不告警
    expect(detectSystemClockRollback('2099-01-01 10:00:00')).toBeNull();
  });

  it('在 100,000 订单 + 50,000 会员规模下，订单列表、会员搜索与月度报表均应在 1 秒内返回', { timeout: 60000 }, () => {
    const gen = demoDataService.generate('perf', staffId, { members: 50000, orders: 100000 });
    expect(gen.ordersCreated).toBe(100000);
    expect(gen.membersCreated).toBe(50000);

    const today = todayDateStr();
    const monthStart = today.slice(0, 7) + '-01';

    const t1 = Date.now();
    const orderPage = orderService.list({ page: 1, pageSize: 20 });
    const orderListMs = Date.now() - t1;
    expect(orderPage.total).toBe(100000);
    expect(orderListMs).toBeLessThan(1000);

    const t2 = Date.now();
    const memSearch = memberService.searchQuick('159', 10);
    const memberSearchMs = Date.now() - t2;
    expect(memSearch.length).toBeGreaterThan(0);
    expect(memberSearchMs).toBeLessThan(1000);

    const t3 = Date.now();
    const summary = reportService.businessSummary({ startDate: monthStart, endDate: today });
    const monthlyReportMs = Date.now() - t3;
    expect(summary.orderCount).toBeGreaterThan(0);
    expect(monthlyReportMs).toBeLessThan(1000);

    const t4 = Date.now();
    const trend = reportService.dailyTrend({ startDate: monthStart, endDate: today });
    const dailyTrendMs = Date.now() - t4;
    expect(trend.length).toBeGreaterThan(0);
    expect(dailyTrendMs).toBeLessThan(1000);

    console.info(
      `[10万订单性能实测] 生成=${gen.elapsedMs}ms | 订单列表=${orderListMs}ms | 会员搜索=${memberSearchMs}ms | 月度营业概况=${monthlyReportMs}ms | 每日趋势=${dailyTrendMs}ms`
    );
  });
});
