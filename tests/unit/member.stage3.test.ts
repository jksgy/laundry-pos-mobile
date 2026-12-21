import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import ExcelJS from 'exceljs';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { openDatabase, closeDatabase, transaction } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { seedDefaultCatalogIfNeeded } from '@main/db/seed/defaultCatalog';
import { authService } from '@main/services/auth.service';
import { catalogService } from '@main/services/catalog.service';
import { ledgerService } from '@main/services/ledger.service';
import { memberService, seedDefaultMemberRulesIfNeeded } from '@main/services/member.service';
import { orderService } from '@main/services/order.service';
import { settingService } from '@main/services/setting.service';
import { allocateDeduction, allocateRefund } from '@shared/allocate';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { matchCardsForItems, type MemberCardVO } from '@shared/member';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('阶段 3 纯函数：余额分账与次卡匹配', () => {
  it('allocateDeduction 应正确处理 principal_first / gift_first / proportional 及尾差归本金', () => {
    // 先扣本金
    expect(allocateDeduction(12000, 10000, 5000, 'principal_first')).toEqual({
      principal: 10000,
      gift: 2000
    });
    // 先扣赠送
    expect(allocateDeduction(12000, 10000, 5000, 'gift_first')).toEqual({
      principal: 7000,
      gift: 5000
    });
    // 按比例：本金 200 分，赠送 100 分，扣 100 分 -> gift=floor(100*100/300)=33，尾差归本金 principal=67
    const prop = allocateDeduction(100, 200, 100, 'proportional');
    expect(prop.gift).toBe(33);
    expect(prop.principal).toBe(67);
    expect(prop.principal + prop.gift).toBe(100);

    // 余额不足抛 RangeError
    expect(() => allocateDeduction(16000, 10000, 5000, 'proportional')).toThrow(RangeError);
  });

  it('allocateRefund 应按原扣款比例准确退回且总额恒等', () => {
    expect(allocateRefund({ principal: 67, gift: 33 }, 100)).toEqual({ principal: 67, gift: 33 });
    const half = allocateRefund({ principal: 67, gift: 33 }, 50);
    expect(half.principal + half.gift).toBe(50);
    expect(half.gift).toBe(16);
    expect(half.principal).toBe(34);
  });

  it('matchCardsForItems 应过滤过期、次数不足与不匹配品类的次卡', () => {
    const cards: MemberCardVO[] = [
      {
        id: 1,
        memberId: 1,
        templateId: 1,
        name: '已过期卡',
        applicableRules: [],
        totalTimes: 5,
        remainingTimes: 5,
        paidAmount: 10000,
        expiresAt: '2026-01-01',
        status: 'active',
        createdAt: '2025-01-01 00:00:00'
      },
      {
        id: 2,
        memberId: 1,
        templateId: 2,
        name: '衬衫专享1次卡',
        applicableRules: [{ categoryId: 10 }],
        totalTimes: 1,
        remainingTimes: 1,
        paidAmount: 1000,
        expiresAt: '2027-12-31',
        status: 'active',
        createdAt: '2026-01-01 00:00:00'
      }
    ];

    const matched = matchCardsForItems(
      [
        { uid: 'u1', categoryId: 10, serviceTypeId: 1 },
        { uid: 'u2', categoryId: 10, serviceTypeId: 1 }, // 第 2 件时次数已用完
        { uid: 'u3', categoryId: 20, serviceTypeId: 1 } // 品类不符
      ],
      cards,
      '2026-12-21'
    );

    expect(Object.keys(matched)).toEqual(['u1']);
    expect(matched.u1.cardId).toBe(2);
  });
});

describe('阶段 3 集成：会员储值、撤销、次卡、混合支付回滚与老会员导入', () => {
  let staffId: number;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'laundry-stage3-'));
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

  it('充值分账入账、自动升级、以及未消费可撤销与已消费拒绝撤销', () => {
    const m = memberService.create({ phone: '13811112222', name: '王女士' }, { staffId });
    expect(m.levelName).toBe('普通会员');

    const rules = memberService.listRechargeRules();
    const rule500 = rules.find((r) => r.payAmount === 50000)!;

    // 充 500 送 50（自动升银卡）
    const afterRecharge = memberService.recharge(
      {
        memberId: m.id,
        ruleId: rule500.id,
        payAmount: 50000,
        giftAmount: 5000,
        payMethod: 'wechat'
      },
      { staffId }
    );
    expect(afterRecharge.principalBalance).toBe(50000);
    expect(afterRecharge.giftBalance).toBe(5000);
    expect(afterRecharge.levelName).toBe('银卡会员');
    expect(afterRecharge.recentBalanceLogs[0].type).toBe('recharge');

    // 未消费时允许撤销充值
    const recId = afterRecharge.recentRecharges[0].id;
    const afterRevoke = memberService.revokeRecharge(
      { rechargeId: recId, reason: '充错手机号' },
      { staffId }
    );
    expect(afterRevoke.principalBalance).toBe(0);
    expect(afterRevoke.giftBalance).toBe(0);
    expect(afterRevoke.recentRecharges[0].status).toBe('revoked');

    // 再次充值 500 送 50，然后扣减 10 元本金后，撤销充值应被拒绝
    const re2 = memberService.recharge(
      { memberId: m.id, payAmount: 50000, giftAmount: 5000, payMethod: 'cash' },
      { staffId }
    );
    transaction((txDb) => {
      ledgerService.changeBalanceInTx(txDb, {
        memberId: m.id,
        type: 'consume',
        principalChange: -1000,
        giftChange: 0,
        staffId,
        remark: '测试消费'
      });
    });

    expect(() =>
      memberService.revokeRecharge(
        { rechargeId: re2.recentRecharges[0].id, reason: '尝试撤销' },
        { staffId }
      )
    ).toThrow(AppError);
  });

  it('次卡抵扣 + 会员折扣 + 余额不足自动混合支付（余额全扣 + 现金补差）单事务一致', () => {
    settingService.update(
      { balanceDeductOrder: 'proportional', pointsEnabled: true, pointsPerYuan: 1 },
      { staffId, skipLog: true }
    );

    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const coat = full.categories.find((c) => c.name.includes('羽绒服'))!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    // 创建金卡会员（9折）并充 20 元本金 + 10 元赠送 = 30 元余额
    const goldLevel = memberService.listLevels().find((l) => l.name === '金卡会员')!;
    const m = memberService.create(
      { phone: '13922223333', name: '刘先生', levelId: goldLevel.id },
      { staffId }
    );
    memberService.recharge(
      { memberId: m.id, payAmount: 2000, giftAmount: 1000, payMethod: 'wechat' },
      { staffId }
    );

    // 办理衬衫 2 次卡
    const tpl = memberService.saveCardTemplate(
      {
        name: '衬衫2次卡',
        price: 2500,
        totalTimes: 2,
        validDays: 365,
        applicableRules: [{ categoryId: shirt.id }]
      },
      { staffId }
    );
    const mWithCard = memberService.sellCard(
      { memberId: m.id, templateId: tpl.id, payMethod: 'wechat' },
      { staffId }
    );
    const cardId = mWithCard.cards[0].id;

    // 衬衫 15 元用次卡抵扣（应收 0） + 羽绒服 50 元金卡 9 折（应收 45 元 = 4500 分）
    // 会员总余额 30 元（3000 分），混合支付：余额 3000 + 现金 1500
    const order = orderService.create(
      {
        memberId: m.id,
        customerName: m.name,
        customerPhone: m.phone,
        expectedPickupDate: '2026-12-25',
        expectedPayableAmount: 4500,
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
            photoPaths: [],
            memberCardId: cardId
          },
          {
            categoryId: coat.id,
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
          { payMethod: 'balance', amount: 3000 },
          { payMethod: 'cash', amount: 1500 }
        ]
      },
      { staffId }
    );

    expect(order.payStatus).toBe('paid');
    expect(order.cardDeductAmount).toBe(1500);
    expect(order.memberDiscountAmount).toBe(500);
    expect(order.payments).toHaveLength(2);

    const balPayment = order.payments.find((p) => p.payMethod === 'balance')!;
    expect(balPayment.balancePrincipal).toBe(2000);
    expect(balPayment.balanceGift).toBe(1000);

    const afterMember = memberService.detail(m.id);
    expect(afterMember.principalBalance).toBe(0);
    expect(afterMember.giftBalance).toBe(0);
    expect(afterMember.cards[0].remainingTimes).toBe(1);
    expect(afterMember.points).toBe(45); // 实付 45 元得 45 积分
  });

  it('混合支付中途失败（余额不足）应整体回滚，不残留订单或次卡扣减', () => {
    const full = catalogService.getFull();
    const shirt = full.categories.find((c) => c.name === '衬衫')!;
    const dryClean = full.serviceTypes.find((s) => s.name === '干洗')!;

    const m = memberService.create({ phone: '13733334444', name: '赵先生' }, { staffId });
    memberService.recharge(
      { memberId: m.id, payAmount: 1000, giftAmount: 0, payMethod: 'cash' },
      { staffId }
    );
    const tpl = memberService.saveCardTemplate(
      { name: '通用1次卡', price: 1000, totalTimes: 1, validDays: 365, applicableRules: [] },
      { staffId }
    );
    const cardId = memberService.sellCard(
      { memberId: m.id, templateId: tpl.id, payMethod: 'cash' },
      { staffId }
    ).cards[0].id;

    // 尝试用次卡抵扣第一件，第二件 20 元尝试扣 20 元余额（实际只有 10 元） -> 事务必须整体回滚
    try {
      orderService.create(
        {
          memberId: m.id,
          customerName: m.name,
          customerPhone: m.phone,
          expectedPickupDate: '2026-12-25',
          expectedPayableAmount: 2000,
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
              photoPaths: [],
              memberCardId: cardId
            },
            {
              categoryId: shirt.id,
              serviceTypeId: dryClean.id,
              priceMode: 'piece',
              unitPrice: 2000,
              quantityX100: 100,
              addons: [],
              defects: [],
              accessories: [],
              photoPaths: []
            }
          ],
          payments: [{ payMethod: 'balance', amount: 2000 }]
        },
        { staffId }
      );
      expect.unreachable('余额不足必须抛错');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.MEMBER_002);
    }

    // 验证事务已完全回滚：订单数为 0、余额仍为 1000 分、次卡余次仍为 1
    expect(orderService.list({ page: 1, pageSize: 10 }).total).toBe(0);
    const mAfter = memberService.detail(m.id);
    expect(mAfter.principalBalance).toBe(1000);
    expect(mAfter.cards[0].remainingTimes).toBe(1);
  });

  it('老会员 Excel 模板导出、错误行拦截预览与期初余额流水导入', async () => {
    const filePath = join(tempDir, 'old-members.xlsx');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('老会员');
    ws.addRow(['手机号', '姓名', '性别', '生日', '会员等级', '期初本金', '期初赠送', '备注']);
    ws.addRow(['13800001111', '老顾客甲', '女', '1990-01-01', '金卡会员', 300, 50, '老系统']);
    ws.addRow(['12345', '错误手机号', '男', '', '', 100, 0, '应被拦截']);
    ws.addRow(['13800001111', '表内重复', '女', '', '', 50, 0, '应被拦截']);
    await wb.xlsx.writeFile(filePath);

    const preview = memberService.previewMembersExcel(filePath);
    expect(preview.validCount).toBe(1);
    expect(preview.errorCount).toBe(2);
    expect(preview.errors[0].reason).toContain('手机号格式错误');
    expect(preview.errors[1].reason).toContain('重复');

    const res = memberService.confirmImportMembers(preview.validRows, { staffId });
    expect(res).toEqual({ imported: 1, skipped: 0 });

    const found = memberService.searchQuick('13800001111')[0];
    expect(found).toBeDefined();
    expect(found.principalBalance).toBe(30000);
    expect(found.giftBalance).toBe(5000);

    const detail = memberService.detail(found.id);
    expect(detail.recentBalanceLogs[0].type).toBe('init_import');
  });
});
