import { describe, it, expect } from 'vitest';
import { calculateOrderPricing } from '@shared/pricing';

describe('shared/pricing 计价引擎（纯整数分运算与尾差分摊）', () => {
  it('1. 单件按件计价无优惠', () => {
    const res = calculateOrderPricing({
      items: [{ unitPrice: 1500, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.originalAmount).toBe(1500);
    expect(res.payableAmount).toBe(1500);
    expect(res.items[0].finalAmount).toBe(1500);
  });

  it('2. 按平方米计价：窗帘 8 元/㎡ × 7.5 ㎡ = 60 元', () => {
    const res = calculateOrderPricing({
      items: [{ unitPrice: 800, priceMode: 'sqm', quantityX100: 750 }]
    });
    expect(res.originalAmount).toBe(6000);
    expect(res.payableAmount).toBe(6000);
  });

  it('3. 按公斤计价带小数四舍五入：12.50 元/kg × 2.35 kg = 29.38 元', () => {
    const res = calculateOrderPricing({
      items: [{ unitPrice: 1250, priceMode: 'kg', quantityX100: 235 }]
    });
    expect(res.originalAmount).toBe(2938);
    expect(res.payableAmount).toBe(2938);
  });

  it('4. 固定金额附加服务：去渍 +10 元', () => {
    const res = calculateOrderPricing({
      items: [
        {
          unitPrice: 1500,
          priceMode: 'piece',
          quantityX100: 100,
          addons: [{ name: '去渍', priceType: 'fixed', value: 1000 }]
        }
      ]
    });
    expect(res.items[0].addonAmount).toBe(1000);
    expect(res.payableAmount).toBe(2500);
  });

  it('5. 百分比附加服务：加急 +50%', () => {
    const res = calculateOrderPricing({
      items: [
        {
          unitPrice: 3500,
          priceMode: 'piece',
          quantityX100: 100,
          addons: [{ name: '加急', priceType: 'percent', value: 500 }]
        }
      ]
    });
    expect(res.items[0].addonAmount).toBe(1750);
    expect(res.payableAmount).toBe(5250);
  });

  it('6. 多个附加服务叠加（固定 + 百分比）', () => {
    const res = calculateOrderPricing({
      items: [
        {
          unitPrice: 2000,
          priceMode: 'piece',
          quantityX100: 100,
          addons: [
            { name: '加急', priceType: 'percent', value: 500 },
            { name: '消毒', priceType: 'fixed', value: 500 }
          ]
        }
      ]
    });
    expect(res.items[0].addonAmount).toBe(1500);
    expect(res.payableAmount).toBe(3500);
  });

  it('7. 会员等级折扣 88 折', () => {
    const res = calculateOrderPricing({
      isMember: true,
      memberDiscountPermille: 880,
      items: [{ unitPrice: 2500, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.memberDiscountAmount).toBe(300);
    expect(res.payableAmount).toBe(2200);
  });

  it('8. 非会员不触发会员折扣和专属会员价', () => {
    const res = calculateOrderPricing({
      isMember: false,
      memberDiscountPermille: 800,
      items: [{ unitPrice: 2500, memberPrice: 1800, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.memberDiscountAmount).toBe(0);
    expect(res.payableAmount).toBe(2500);
  });

  it('9. 不参与折扣品类（allowDiscount=false）不享会员折扣', () => {
    const res = calculateOrderPricing({
      isMember: true,
      memberDiscountPermille: 800,
      items: [
        { unitPrice: 10000, priceMode: 'piece', quantityX100: 100, allowDiscount: false },
        { unitPrice: 2000, priceMode: 'piece', quantityX100: 100, allowDiscount: true }
      ]
    });
    expect(res.items[0].memberDiscountAmount).toBe(0);
    expect(res.items[1].memberDiscountAmount).toBe(400);
    expect(res.payableAmount).toBe(11600);
  });

  it('10. 专属会员价优于等级折扣时取更优', () => {
    const res = calculateOrderPricing({
      isMember: true,
      memberDiscountPermille: 900,
      items: [{ unitPrice: 2000, memberPrice: 1500, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.payableAmount).toBe(1500);
    expect(res.memberDiscountAmount).toBe(500);
  });

  it('11. 等级折扣优于专属会员价时取更优', () => {
    const res = calculateOrderPricing({
      isMember: true,
      memberDiscountPermille: 700,
      items: [{ unitPrice: 2000, memberPrice: 1800, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.payableAmount).toBe(1400);
  });

  it('12. 整单固定优惠减免', () => {
    const res = calculateOrderPricing({
      orderDiscountFen: 500,
      items: [{ unitPrice: 2500, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.orderDiscountAmount).toBe(500);
    expect(res.payableAmount).toBe(2000);
  });

  it('13. 整单折扣 9 折', () => {
    const res = calculateOrderPricing({
      orderDiscountPermille: 900,
      items: [{ unitPrice: 3000, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.orderDiscountAmount).toBe(300);
    expect(res.payableAmount).toBe(2700);
  });

  it('14. 整单优惠超过金额时最低为 0 元单', () => {
    const res = calculateOrderPricing({
      orderDiscountFen: 5000,
      items: [{ unitPrice: 1500, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.payableAmount).toBe(0);
    expect(res.items[0].finalAmount).toBe(0);
  });

  it('15. 积分抵现不超过优惠后金额', () => {
    const res = calculateOrderPricing({
      pointsDeductFen: 2000,
      items: [{ unitPrice: 1500, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.pointsDeductAmount).toBe(1500);
    expect(res.payableAmount).toBe(0);
  });

  it('16. 抹零规则 fen（抹分到角）', () => {
    const res = calculateOrderPricing({
      isMember: true,
      memberDiscountPermille: 880,
      roundOffRule: 'fen',
      items: [{ unitPrice: 1520, priceMode: 'piece', quantityX100: 100 }]
    });
    // 1520 * 0.88 = 1337.6 -> 1338 -> 抹分得 1330
    expect(res.payableAmount).toBe(1330);
    expect(res.roundOffAmount).toBe(8);
  });

  it('17. 抹零规则 jiao（抹角到元）', () => {
    const res = calculateOrderPricing({
      roundOffRule: 'jiao',
      items: [{ unitPrice: 1580, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.payableAmount).toBe(1500);
    expect(res.roundOffAmount).toBe(80);
  });

  it('18. 抹零规则 yuan（四舍五入到元进位）', () => {
    const res = calculateOrderPricing({
      roundOffRule: 'yuan',
      items: [{ unitPrice: 1560, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.payableAmount).toBe(1600);
    expect(res.roundOffAmount).toBe(-40);
  });

  it('19. 次卡抵扣单件不计入应收，其余正常计费', () => {
    const res = calculateOrderPricing({
      isMember: true,
      memberDiscountPermille: 900,
      items: [
        { unitPrice: 1500, priceMode: 'piece', quantityX100: 100, useMemberCard: true },
        { unitPrice: 2000, priceMode: 'piece', quantityX100: 100, useMemberCard: false }
      ]
    });
    expect(res.originalAmount).toBe(3500);
    expect(res.cardDeductAmount).toBe(1500);
    expect(res.payableAmount).toBe(1800);
    expect(res.items[0].finalAmount).toBe(0);
    expect(res.items[1].finalAmount).toBe(1800);
  });

  it('20. 全部衣物均用次卡抵扣得 0 元单', () => {
    const res = calculateOrderPricing({
      items: [
        { unitPrice: 1500, priceMode: 'piece', quantityX100: 100, useMemberCard: true },
        { unitPrice: 1500, priceMode: 'piece', quantityX100: 100, useMemberCard: true }
      ]
    });
    expect(res.cardDeductAmount).toBe(3000);
    expect(res.payableAmount).toBe(0);
  });

  it('21. 三件等额衣物遇整单减免 100 分，分摊之和严格等于应收（末件吃尾差）', () => {
    const res = calculateOrderPricing({
      orderDiscountFen: 100,
      items: [
        { unitPrice: 1000, priceMode: 'piece', quantityX100: 100 },
        { unitPrice: 1000, priceMode: 'piece', quantityX100: 100 },
        { unitPrice: 1000, priceMode: 'piece', quantityX100: 100 }
      ]
    });
    expect(res.payableAmount).toBe(2900);
    expect(res.items.map((i) => i.finalAmount)).toEqual([966, 966, 968]);
    expect(res.items.reduce((s, i) => s + i.finalAmount, 0)).toBe(res.payableAmount);
  });

  it('22. 多重优惠叠加（会员折 + 整单折 + 固定减 + 积分 + 抹零）尾差分摊严格守恒', () => {
    const res = calculateOrderPricing({
      isMember: true,
      memberDiscountPermille: 880,
      orderDiscountPermille: 950,
      orderDiscountFen: 300,
      pointsDeductFen: 200,
      roundOffRule: 'jiao',
      items: [
        { unitPrice: 3500, priceMode: 'piece', quantityX100: 100 },
        { unitPrice: 4500, priceMode: 'piece', quantityX100: 100 },
        {
          unitPrice: 1500,
          priceMode: 'piece',
          quantityX100: 100,
          addons: [{ name: '去渍', priceType: 'fixed', value: 1000 }]
        }
      ]
    });
    const sumFinal = res.items.reduce((s, i) => s + i.finalAmount, 0);
    expect(sumFinal).toBe(res.payableAmount);
    expect(res.payableAmount % 100).toBe(0);
  });

  it('23. 空衣物列表返回全 0', () => {
    const res = calculateOrderPricing({ items: [] });
    expect(res.originalAmount).toBe(0);
    expect(res.payableAmount).toBe(0);
  });

  it('24. 0 元单价衣物不出错', () => {
    const res = calculateOrderPricing({
      items: [{ unitPrice: 0, priceMode: 'piece', quantityX100: 100 }]
    });
    expect(res.payableAmount).toBe(0);
  });

  it('25. 按双计价（鞋类）计算正确', () => {
    const res = calculateOrderPricing({
      items: [{ unitPrice: 2500, priceMode: 'pair', quantityX100: 200 }]
    });
    expect(res.payableAmount).toBe(5000);
  });

  it('26. 负数面积/数量应抛出异常', () => {
    expect(() =>
      calculateOrderPricing({
        items: [{ unitPrice: 1000, priceMode: 'sqm', quantityX100: -100 }]
      })
    ).toThrow();
  });
});
