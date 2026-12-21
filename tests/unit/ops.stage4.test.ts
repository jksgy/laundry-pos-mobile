import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { eq } from 'drizzle-orm';
import { openDatabase, closeDatabase, getDb } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { expense, orderItem } from '@main/db/schema';
import { seedDefaultCatalogIfNeeded } from '@main/db/seed/defaultCatalog';
import { authService } from '@main/services/auth.service';
import { catalogService } from '@main/services/catalog.service';
import { itemService } from '@main/services/item.service';
import { orderService } from '@main/services/order.service';
import { pickupService } from '@main/services/pickup.service';
import { rackService, seedDefaultRacksIfNeeded } from '@main/services/rack.service';
import { settingService } from '@main/services/setting.service';
import { canTransition, deriveOrderStatus, getTransitionErrorReason } from '@shared/itemStateMachine';
import { calculateStorageFee } from '@shared/storageFee';
import { classifyScanCode, createScannerDetector } from '@shared/scanner';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('阶段 4 纯函数：状态机、订单派生、保管费与扫码识别', () => {
  it('衣物状态机应严格允许合法流转并拒绝 RECEIVED 直接跳 DONE', () => {
    expect(canTransition('RECEIVED', 'WASHING')).toBe(true);
    expect(canTransition('WASHING', 'DONE')).toBe(true);
    expect(canTransition('DONE', 'PICKED')).toBe(true);
    expect(canTransition('DONE', 'REWASH')).toBe(true);
    expect(canTransition('REWASH', 'DONE')).toBe(true);
    expect(canTransition('PICKED', 'REWASH')).toBe(true);

    // 非法流转
    expect(canTransition('RECEIVED', 'DONE')).toBe(false);
    expect(getTransitionErrorReason('RECEIVED', 'DONE')).toContain('清洗中');
    expect(canTransition('VOIDED', 'WASHING')).toBe(false);
    expect(canTransition('PICKED', 'DONE')).toBe(false);
  });

  it('deriveOrderStatus 应根据衣物状态准确派生订单状态', () => {
    expect(deriveOrderStatus([{ status: 'RECEIVED' }, { status: 'DONE' }])).toBe('in_progress');
    expect(deriveOrderStatus([{ status: 'PICKED' }, { status: 'DONE' }])).toBe('partial_picked');
    expect(deriveOrderStatus([{ status: 'PICKED' }, { status: 'PICKED' }])).toBe('completed');
    expect(deriveOrderStatus([{ status: 'PICKED' }], true)).toBe('voided');
  });

  it('calculateStorageFee 应正确计算免费期、按天、按月与封顶金额', () => {
    // 免费期内（25 天 <= 30 天）
    expect(
      calculateStorageFee({
        doneAt: '2026-11-26 10:00:00',
        todayDate: '2026-12-21',
        enabled: true,
        freeDays: 30,
        mode: 'daily',
        unitFen: 100,
        capFen: 5000
      }).feeFen
    ).toBe(0);

    // 超期 10 天（40 - 30 = 10 天 × 1 元 = 1000 分）
    const daily = calculateStorageFee({
      doneAt: '2026-11-11 10:00:00',
      todayDate: '2026-12-21',
      enabled: true,
      freeDays: 30,
      mode: 'daily',
      unitFen: 100,
      capFen: 5000
    });
    expect(daily.chargeableDays).toBe(10);
    expect(daily.feeFen).toBe(1000);

    // 触发封顶（超期 100 天，单价 100 分，封顶 5000 分）
    const capped = calculateStorageFee({
      doneAt: '2026-08-01 10:00:00',
      todayDate: '2026-12-21',
      enabled: true,
      freeDays: 30,
      mode: 'daily',
      unitFen: 100,
      capFen: 5000
    });
    expect(capped.feeFen).toBe(5000);

    // 按月计费（超期 35 天 -> 2 个月 × 1000 分 = 2000 分）
    const monthly = calculateStorageFee({
      doneAt: '2026-10-17 10:00:00',
      todayDate: '2026-12-21',
      enabled: true,
      freeDays: 30,
      mode: 'monthly',
      unitFen: 1000,
      capFen: 0
    });
    expect(monthly.feeFen).toBe(2000);
  });

  it('createScannerDetector 应准确区分扫码枪高速序列与人工慢速输入', () => {
    const scanned: string[] = [];
    const detector = createScannerDetector({
      maxIntervalMs: 50,
      minLength: 6,
      onScan: (code) => scanned.push(code)
    });

    // 模拟人工慢速输入（间隔 120ms）
    let t = 1000;
    for (const ch of '2612210001') {
      detector.feed({ key: ch, timestamp: t });
      t += 120;
    }
    expect(detector.feed({ key: 'Enter', timestamp: t }).consumed).toBe(false);
    expect(scanned).toHaveLength(0);

    // 模拟扫码枪高速输入（间隔 12ms）
    t = 5000;
    for (const ch of '2612210001-01') {
      detector.feed({ key: ch, timestamp: t });
      t += 12;
    }
    const endRes = detector.feed({ key: 'Enter', timestamp: t });
    expect(endRes.consumed).toBe(true);
    expect(scanned).toEqual(['2612210001-01']);
    expect(classifyScanCode('2612210001')).toBe('order');
    expect(classifyScanCode('2612210001-01')).toBe('item');
  });
});

describe('阶段 4 集成：格架相邻分配与释放、部分取衣、保管费减免、返洗与异常赔付', () => {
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
    seedDefaultRacksIfNeeded();
  });

  afterEach(() => {
    authService.resetStateForTest();
    closeDatabase();
  });

  it('同单衣物洗完上架应分配相邻格架，部分取衣释放对应格架并更新订单为 partial_picked', () => {
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    // 开一单 3 件（挂账 4500 分）
    const order = orderService.create(
      {
        customerName: '陈先生',
        customerPhone: '13812345678',
        expectedPickupDate: '2026-12-25',
        expectedPayableAmount: 4500,
        items: [0, 1, 2].map(() => ({
          categoryId: shirt.id,
          serviceTypeId: dryClean.id,
          priceMode: 'piece' as const,
          unitPrice: 1500,
          quantityX100: 100,
          addons: [],
          defects: [],
          accessories: [],
          photoPaths: []
        })),
        payments: []
      },
      { staffId }
    );

    const [it1, it2, it3] = order.items;

    // 直接扫 RECEIVED -> DONE 应被状态机拦截
    const invalidRes = itemService.transition(
      { itemNos: [it1.itemNo], toStatus: 'DONE' },
      { staffId }
    );
    expect(invalidRes[0].ok).toBe(false);
    expect(invalidRes[0].message).toContain('清洗中');

    // 批量设为清洗中，再将前 2 件设为已完成
    const washRes = itemService.transition(
      { itemIds: [it1.id, it2.id, it3.id], toStatus: 'WASHING' },
      { staffId }
    );
    expect(washRes.every((r) => r.ok)).toBe(true);

    const doneRes = itemService.transition(
      { itemIds: [it1.id, it2.id], toStatus: 'DONE' },
      { staffId }
    );
    expect(doneRes[0].rackNo).toBe('A-001');
    expect(doneRes[1].rackNo).toBe('A-002');

    // 取走前 2 件并结清订单欠款 4500 分
    const pickupRes = pickupService.executePickup(
      {
        itemIds: [it1.id, it2.id],
        payments: [{ payMethod: 'cash', amount: 4500 }]
      },
      { staffId }
    );
    expect(pickupRes.pickedCount).toBe(2);
    expect(pickupRes.debtPaidFen).toBe(4500);

    // 验证订单状态变为 partial_picked，且 A-001 / A-002 已释放
    const ordAfter = orderService.detail({ id: order.id });
    expect(ordAfter.orderStatus).toBe('partial_picked');
    expect(ordAfter.payStatus).toBe('paid');

    const racks = rackService.list();
    expect(racks.find((r) => r.rackNo === 'A-001')?.status).toBe('free');
    expect(racks.find((r) => r.rackNo === 'A-002')?.status).toBe('free');

    // 首页提醒与第 3 件登记异常赔付 50 元 -> 写入 expense 表
    itemService.registerException(
      {
        itemId: it3.id,
        exceptionType: 'damaged',
        description: '袖口熨烫受损',
        compensationFen: 5000,
        payMethod: 'cash'
      },
      { staffId }
    );
    const expenses = getDb().select().from(expense).all();
    expect(expenses).toHaveLength(1);
    expect(expenses[0].amount).toBe(5000);
    expect(expenses[0].category).toBe('赔付支出');
  });

  it('超期保管费计算与店长减免应准确记入取衣结果，并支持返洗登记', () => {
    settingService.update(
      { storageFeeEnabled: true, storageFreeDays: 30, storageFeeMode: 'daily', storageFeeUnitFen: 100 },
      { staffId, skipLog: true }
    );

    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    const order = orderService.create(
      {
        customerName: '周女士',
        customerPhone: '13987654321',
        expectedPickupDate: '2026-10-01',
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
        payments: [{ payMethod: 'wechat', amount: 1500 }]
      },
      { staffId }
    );

    const itemId = order.items[0].id;
    itemService.transition({ itemIds: [itemId], toStatus: 'WASHING' }, { staffId });
    itemService.transition({ itemIds: [itemId], toStatus: 'DONE' }, { staffId });

    // 手动将 doneAt 改为 40 天前，模拟超期 10 天（保管费 1000 分）
    const fortyDaysAgo = new Date(Date.now() - 40 * 86400_000).toISOString().slice(0, 10) + ' 10:00:00';
    getDb().update(orderItem).set({ doneAt: fortyDaysAgo }).where(eq(orderItem.id, itemId)).run();

    const searchRes = pickupService.search('13987654321');
    expect(searchRes.orders[0].items[0].storageFeeFen).toBeGreaterThanOrEqual(900);
    const fee = searchRes.orders[0].items[0].storageFeeFen;

    // 店长全额减免保管费并取衣
    const pickupRes = pickupService.executePickup(
      {
        itemIds: [itemId],
        waiveStorageFeeFen: fee,
        waiveReason: '老顾客减免',
        payments: []
      },
      { staffId }
    );
    expect(pickupRes.storageFeeChargedFen).toBe(0);

    // 取走当天登记免费返洗应成功
    const rewashed = itemService.registerRewash({ itemId, reason: '领口有残留污渍' }, { staffId });
    expect(rewashed.status).toBe('REWASH');
  });
});
