import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { seedDefaultCatalogIfNeeded } from '@main/db/seed/defaultCatalog';
import { authService } from '@main/services/auth.service';
import { catalogService } from '@main/services/catalog.service';
import { expenseService } from '@main/services/expense.service';
import { itemService } from '@main/services/item.service';
import { memberService, seedDefaultMemberRulesIfNeeded } from '@main/services/member.service';
import { operationLogService } from '@main/services/operationLog.service';
import { orderService } from '@main/services/order.service';
import { rackService, seedDefaultRacksIfNeeded } from '@main/services/rack.service';
import { refundService } from '@main/services/refund.service';
import { settingService } from '@main/services/setting.service';
import { shiftService } from '@main/services/shift.service';
import { AppError, ERROR_CODES } from '@shared/ipc';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('阶段 5：RefundService、作废/单件退款、订单加衣、交班对账与支出', () => {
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
    seedDefaultRacksIfNeeded();
  });

  afterEach(() => {
    authService.resetStateForTest();
    closeDatabase();
  });

  it('混合支付（余额60+现金40）作废订单应原路按比例退回本金/赠送并产生现金退款，且释放格架', () => {
    settingService.update({ balanceDeductOrder: 'proportional' }, { staffId, skipLog: true });
    const full = catalogService.getFull();
    const coat = full.categories.find((c) => c.name.includes('羽绒服'))!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    // 会员本金 4000 分 + 赠送 2000 分 = 6000 分
    const m = memberService.create({ phone: '13800008888', name: '林女士' }, { staffId });
    memberService.recharge(
      { memberId: m.id, payAmount: 4000, giftAmount: 2000, payMethod: 'wechat' },
      { staffId }
    );

    // 2 件 5000 分 = 10000 分，支付：余额 6000 + 现金 4000
    const ord = orderService.create(
      {
        memberId: m.id,
        customerName: m.name,
        customerPhone: m.phone,
        expectedPickupDate: '2026-12-25',
        expectedPayableAmount: 10000,
        items: [0, 1].map(() => ({
          categoryId: coat.id,
          serviceTypeId: dryClean.id,
          priceMode: 'piece' as const,
          unitPrice: 5000,
          quantityX100: 100,
          addons: [],
          defects: [],
          accessories: [],
          photoPaths: []
        })),
        payments: [
          { payMethod: 'balance', amount: 6000 },
          { payMethod: 'cash', amount: 4000 }
        ]
      },
      { staffId }
    );

    // 让第一件洗完占格架
    itemService.transition({ itemIds: [ord.items[0].id], toStatus: 'WASHING' }, { staffId });
    itemService.transition({ itemIds: [ord.items[0].id], toStatus: 'DONE' }, { staffId });
    expect(rackService.list().find((r) => r.rackNo === 'A-001')?.status).toBe('occupied');

    // 整单作废
    const voidRes = refundService.voidOrder({ orderId: ord.id, reason: '顾客取消' }, { staffId });
    expect(voidRes.refundedFen).toBe(10000);
    expect(voidRes.breakdown.balancePrincipalFen).toBe(4000);
    expect(voidRes.breakdown.balanceGiftFen).toBe(2000);
    expect(voidRes.breakdown.cashFen).toBe(4000);

    // 会员余额恢复 4000/2000，格架已释放
    const mAfter = memberService.detail(m.id);
    expect(mAfter.principalBalance).toBe(4000);
    expect(mAfter.giftBalance).toBe(2000);
    expect(rackService.list().find((r) => r.rackNo === 'A-001')?.status).toBe('free');

    // 重复作废与超额退款均必须被拒绝
    expect(() =>
      refundService.voidOrder({ orderId: ord.id, reason: '再次作废' }, { staffId })
    ).toThrow(AppError);
    expect(() =>
      refundService.refund({ orderId: ord.id, amount: 100, reason: '超额退' }, { staffId })
    ).toThrow(AppError);
  });

  it('3 件订单单件退款应按分摊金额退款，且未完成订单加衣应补收差额并写前后快照日志', () => {
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    // 3 件各 1500 分，整单优惠 300 分 -> 实付 4200 分（每件分摊 1400 分）
    const ord = orderService.create(
      {
        customerName: '孙先生',
        customerPhone: '13900007777',
        expectedPickupDate: '2026-12-25',
        orderDiscountFen: 300,
        expectedPayableAmount: 4200,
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
        payments: [{ payMethod: 'wechat', amount: 4200 }]
      },
      { staffId }
    );

    // 单件退款
    const refRes = refundService.refundSingleItem(
      { orderId: ord.id, itemId: ord.items[0].id, reason: '面料缩水无法清洗' },
      { staffId }
    );
    expect(refRes.refundedFen).toBe(1400);
    expect(refRes.breakdown.wechatFen).toBe(1400);

    // 未完成订单加 1 件 2000 分并现金补收 2000 分
    const modified = refundService.addItemToOrder(
      {
        orderId: ord.id,
        item: {
          categoryId: shirt.id,
          serviceTypeId: dryClean.id,
          priceMode: 'piece',
          unitPrice: 2000,
          quantityX100: 100,
          addons: [],
          defects: [],
          accessories: [],
          photoPaths: []
        },
        payments: [{ payMethod: 'cash', amount: 2000 }],
        remark: '补送一件'
      },
      { staffId }
    );
    expect(modified.totalCount).toBe(4);
    expect(modified.payableAmount).toBe(6200);
    expect(modified.paidAmount).toBe(6200);

    const logs = operationLogService.query({ targetId: ord.orderNo, action: 'ORDER_MODIFY', page: 1, pageSize: 10 });
    expect(logs.total).toBe(1);
    expect(logs.items[0].beforeJson).toContain('"totalCount":3');
    expect(logs.items[0].afterJson).toContain('"totalCount":4');
  });

  it('交班统计应严格按 shift_id 汇总现金收入/退款/支出，验证应有现金公式及差额必填说明', () => {
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    // 1. 开班备用金 200 元（20000 分）
    const opened = shiftService.open({ openingCashFen: 20000 }, staffId);
    expect(opened.openingCashFen).toBe(20000);

    // 2. 开一单现金 50 元（5000 分） + 微信 30 元（3000 分）
    const ord = orderService.create(
      {
        customerName: '马先生',
        customerPhone: '13700006666',
        expectedPickupDate: '2026-12-25',
        expectedPayableAmount: 8000,
        items: [
          {
            categoryId: shirt.id,
            serviceTypeId: dryClean.id,
            priceMode: 'piece',
            unitPrice: 8000,
            quantityX100: 100,
            addons: [],
            defects: [],
            accessories: [],
            photoPaths: []
          }
        ],
        payments: [
          { payMethod: 'cash', amount: 5000 },
          { payMethod: 'wechat', amount: 3000 }
        ]
      },
      { staffId }
    );

    // 3. 部分退款 4000 分（按优先级先退微信 3000，再退现金 1000）
    refundService.refund({ orderId: ord.id, amount: 4000, reason: '协商退部分' }, { staffId });

    // 4. 登记一笔现金支出 30 元（3000 分）
    expenseService.create(
      { category: '洗涤耗材', amount: 3000, payMethod: 'cash', remark: '买洗衣液' },
      staffId
    );

    // 5. 核对当班应有现金 = 20000 + 5000 - 1000 - 3000 = 21000 分（210 元）
    const cur = shiftService.getCurrent(staffId)!;
    expect(cur.stats.orderIncomeCash).toBe(5000);
    expect(cur.stats.orderIncomeWechat).toBe(3000);
    expect(cur.stats.refundWechat).toBe(3000);
    expect(cur.stats.refundCash).toBe(1000);
    expect(cur.stats.expenseCash).toBe(3000);
    expect(cur.expectedCashFen).toBe(21000);

    // 6. 实点少 10 元（20000 分）且未填说明 -> 必须拒绝
    try {
      shiftService.close({ shiftId: cur.id, actualCashFen: 20000 }, staffId);
      expect.unreachable('差额不为 0 且未填说明应拒绝');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.SYS_002);
    }

    // 7. 填说明后交班成功
    const closed = shiftService.close(
      { shiftId: cur.id, actualCashFen: 20000, diffReason: '零钱找错 10 元' },
      staffId
    );
    expect(closed.status).toBe('closed');
    expect(closed.cashDiffFen).toBe(-1000);
    expect(shiftService.getCurrent(staffId)).toBeNull();
  });
});
