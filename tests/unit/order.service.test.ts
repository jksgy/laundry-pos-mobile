import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { seedDefaultCatalogIfNeeded } from '@main/db/seed/defaultCatalog';
import { authService } from '@main/services/auth.service';
import { catalogService } from '@main/services/catalog.service';
import { orderService } from '@main/services/order.service';
import { AppError, ERROR_CODES } from '@shared/ipc';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('默认品类 Seed 与 OrderService.create 事务完整性', () => {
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
  });

  afterEach(() => {
    authService.resetStateForTest();
    closeDatabase();
  });

  it('seed 应初始化 80+ 品类且重复执行幂等', () => {
    const first = seedDefaultCatalogIfNeeded();
    expect(first.seeded).toBe(true);
    expect(first.categoryCount).toBeGreaterThanOrEqual(80);

    const second = seedDefaultCatalogIfNeeded();
    expect(second.seeded).toBe(false);

    const full = catalogService.getFull();
    expect(full.groups.length).toBe(12);
    expect(full.serviceTypes.length).toBe(6);
    expect(full.addons.length).toBe(6);
    expect(full.dicts.filter((d) => d.type === 'color').length).toBe(15);
    expect(full.dicts.filter((d) => d.type === 'defect').length).toBe(20);
    expect(full.dicts.filter((d) => d.type === 'accessory').length).toBe(10);
  });

  it('OrderService.create 应在一个事务内写入订单、衣物、状态日志与支付记录，并删除挂单', () => {
    seedDefaultCatalogIfNeeded();
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;
    const curtain = full.categories.find((c) => c.name.includes('普通窗帘'))!;
    const waterWash = full.serviceTypes.find((s) => s.name === '水洗')!;

    // 先保存一条挂单
    const held = orderService.saveHeld(
      {
        customerName: '李四',
        customerPhone: '13900001111',
        itemCount: 2,
        dataJson: '{}'
      },
      staffId
    );
    expect(orderService.listHeld()).toHaveLength(1);

    // 衬衫干洗 15 元 + 去渍 10 元 = 25 元；窗帘水洗 8 元/㎡ × 7.5 ㎡ = 60 元；合计 85 元 (8500 分)
    const detail = orderService.create(
      {
        customerName: '李四',
        customerPhone: '13900001111',
        expectedPickupDate: '2026-12-24',
        expectedPayableAmount: 8500,
        heldOrderId: held.id,
        items: [
          {
            categoryId: shirt.id,
            serviceTypeId: dryClean.id,
            priceMode: 'piece',
            unitPrice: 1500,
            quantityX100: 100,
            addons: [{ name: '去渍', priceType: 'fixed', value: 1000 }],
            color: '白色',
            defects: ['油渍'],
            accessories: [{ name: '腰带', qty: 1 }],
            photoPaths: []
          },
          {
            categoryId: curtain.id,
            serviceTypeId: waterWash.id,
            priceMode: 'sqm',
            unitPrice: 800,
            quantityX100: 750,
            addons: [],
            defects: [],
            accessories: [],
            photoPaths: []
          }
        ],
        payments: [{ payMethod: 'cash', amount: 8500 }]
      },
      { staffId }
    );

    expect(detail.orderNo).toMatch(/^\d{10}$/);
    expect(detail.totalCount).toBe(2);
    expect(detail.payableAmount).toBe(8500);
    expect(detail.paidAmount).toBe(8500);
    expect(detail.payStatus).toBe('paid');
    expect(detail.orderStatus).toBe('in_progress');
    expect(detail.items[0].itemNo).toBe(`${detail.orderNo}-01`);
    expect(detail.items[1].itemNo).toBe(`${detail.orderNo}-02`);
    expect(detail.payments).toHaveLength(1);
    expect(orderService.listHeld()).toHaveLength(0);
  });

  it('前后端金额不一致时应拒绝建单且不产生脏数据', () => {
    seedDefaultCatalogIfNeeded();
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    try {
      orderService.create(
        {
          customerName: '王五',
          customerPhone: '13700002222',
          expectedPickupDate: '2026-12-24',
          expectedPayableAmount: 9999, // 实际应为 1500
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
      expect.unreachable('金额不一致应当抛错');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.ORDER_002);
    }

    const list = orderService.list({ page: 1, pageSize: 20 });
    expect(list.total).toBe(0);
  });

  it('取衣时付（挂账）与部分预付应正确设置 payStatus', () => {
    seedDefaultCatalogIfNeeded();
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    const unpaidOrder = orderService.create(
      {
        customerName: '赵六',
        customerPhone: '13600003333',
        expectedPickupDate: '2026-12-24',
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
        payments: []
      },
      { staffId }
    );
    expect(unpaidOrder.payStatus).toBe('unpaid');
    expect(unpaidOrder.paidAmount).toBe(0);

    const partialOrder = orderService.create(
      {
        customerName: '孙七',
        customerPhone: '13500004444',
        expectedPickupDate: '2026-12-24',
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
        payments: [{ payMethod: 'wechat', amount: 500 }]
      },
      { staffId }
    );
    expect(partialOrder.payStatus).toBe('partial');
    expect(partialOrder.paidAmount).toBe(500);
  });
});
