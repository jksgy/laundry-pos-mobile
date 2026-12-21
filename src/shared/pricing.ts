import { assertFen, mulFenByPermille, roundOff } from './money';
import type { RoundOffRule } from './settings';

export type PriceMode = 'piece' | 'sqm' | 'kg' | 'pair';

export interface PricingAddonInput {
  id?: number;
  name: string;
  priceType: 'fixed' | 'percent';
  /** fixed 时为分；percent 时为千分比（如 500 表示 +50%） */
  value: number;
}

export interface PricingItemInput {
  /** 单价（分） */
  unitPrice: number;
  /** 计价方式 */
  priceMode: PriceMode;
  /** 数量/面积/重量 × 100（1 件 = 100，7.5 平方米 = 750） */
  quantityX100: number;
  /** 附加服务列表 */
  addons?: PricingAddonInput[];
  /** 是否参与会员折扣（默认 true） */
  allowDiscount?: boolean;
  /** 专属会员价（分，可选） */
  memberPrice?: number | null;
  /** 是否使用次卡抵扣 */
  useMemberCard?: boolean;
}

export interface PricingInput {
  items: PricingItemInput[];
  /** 会员等级折扣千分比（1000=不打折，880=88 折） */
  memberDiscountPermille?: number;
  /** 是否为会员（影响 memberPrice 与会员折扣是否生效） */
  isMember?: boolean;
  /** 整单固定优惠金额（分） */
  orderDiscountFen?: number;
  /** 整单折扣千分比（如 900=9 折；1000 或不传表示不打整单折） */
  orderDiscountPermille?: number;
  /** 积分抵现金额（分） */
  pointsDeductFen?: number;
  /** 抹零规则 */
  roundOffRule?: RoundOffRule;
}

export interface PricingItemResult {
  baseAmount: number;
  addonAmount: number;
  originalAmount: number;
  memberDiscountAmount: number;
  afterMemberAmount: number;
  cardDeductAmount: number;
  /** 分摊整单优惠、积分与抹零后的最终实付金额（分，便于单件退款） */
  finalAmount: number;
}

export interface PricingResult {
  items: PricingItemResult[];
  /** 所有衣物原价合计（含附加服务，分） */
  originalAmount: number;
  /** 次卡抵扣原价合计（分） */
  cardDeductAmount: number;
  /** 会员折扣减免额（分） */
  memberDiscountAmount: number;
  /** 整单优惠减免额（分） */
  orderDiscountAmount: number;
  /** 积分抵现额（分） */
  pointsDeductAmount: number;
  /** 抹零额（分，正数表示抹去金额，负数表示四舍五入进位） */
  roundOffAmount: number;
  /** 最终应收金额（分） */
  payableAmount: number;
}

/**
 * 纯整数计算 (unitPrice * quantityX100) / 100（四舍五入）
 */
function calcBaseAmount(unitPrice: number, quantityX100: number): number {
  assertFen(unitPrice);
  if (!Number.isSafeInteger(quantityX100) || quantityX100 < 0) {
    throw new RangeError(`非法数量/面积/重量: ${quantityX100}`);
  }
  const product = BigInt(unitPrice) * BigInt(quantityX100);
  const quotient = product / 100n;
  const remainder = product % 100n;
  const rounded = remainder * 2n >= 100n ? quotient + 1n : quotient;
  return Number(rounded);
}

/**
 * 洗衣店核心计价引擎（纯函数，全整数分运算）
 * 顺序严格遵守需求第 6 节：
 * 单件(基础价 + 附加服务) -> 原价汇总 -> 次卡抵扣 -> 会员折扣 -> 整单优惠 -> 积分抵现 -> 抹零 -> 分摊到单件（末件吃尾差）
 */
export function calculateOrderPricing(input: PricingInput): PricingResult {
  const isMember = input.isMember ?? false;
  const memberDiscountPermille = input.memberDiscountPermille ?? 1000;
  const orderDiscountPermille = input.orderDiscountPermille ?? 1000;
  const orderDiscountFen = input.orderDiscountFen ?? 0;
  const rawPointsDeductFen = input.pointsDeductFen ?? 0;
  const roundOffRule: RoundOffRule = input.roundOffRule ?? 'none';

  assertFen(orderDiscountFen);
  assertFen(rawPointsDeductFen);

  const itemResults: PricingItemResult[] = [];
  let totalOriginal = 0;
  let totalCardDeduct = 0;
  let totalMemberDiscount = 0;
  let totalAfterMember = 0;

  for (const item of input.items) {
    const baseAmount = calcBaseAmount(item.unitPrice, item.quantityX100);
    let addonAmount = 0;

    for (const addon of item.addons ?? []) {
      if (addon.priceType === 'fixed') {
        assertFen(addon.value);
        addonAmount += addon.value;
      } else {
        addonAmount += mulFenByPermille(baseAmount, addon.value, 'round');
      }
    }

    const originalAmount = baseAmount + addonAmount;
    totalOriginal += originalAmount;

    if (item.useMemberCard) {
      totalCardDeduct += originalAmount;
      itemResults.push({
        baseAmount,
        addonAmount,
        originalAmount,
        memberDiscountAmount: 0,
        afterMemberAmount: 0,
        cardDeductAmount: originalAmount,
        finalAmount: 0
      });
      continue;
    }

    let afterMemberAmount = originalAmount;
    const allowDiscount = item.allowDiscount !== false;

    if (isMember && allowDiscount) {
      // 若配置了专属会员价且低于标准单价，按专属会员价计算基础价 + 附加服务，再与等级折扣取更优
      let byMemberPrice = originalAmount;
      if (item.memberPrice !== undefined && item.memberPrice !== null && item.memberPrice >= 0) {
        const memberBase = calcBaseAmount(item.memberPrice, item.quantityX100);
        byMemberPrice = memberBase + addonAmount;
      }

      const byLevelDiscount =
        memberDiscountPermille < 1000
          ? mulFenByPermille(originalAmount, memberDiscountPermille, 'round')
          : originalAmount;

      afterMemberAmount = Math.min(originalAmount, byMemberPrice, byLevelDiscount);
    }

    const memberDiscountAmount = originalAmount - afterMemberAmount;
    totalMemberDiscount += memberDiscountAmount;
    totalAfterMember += afterMemberAmount;

    itemResults.push({
      baseAmount,
      addonAmount,
      originalAmount,
      memberDiscountAmount,
      afterMemberAmount,
      cardDeductAmount: 0,
      finalAmount: afterMemberAmount
    });
  }

  // 整单优惠（先整单折扣，再减整单固定优惠金额，最低不低于 0）
  let afterOrderDiscount = totalAfterMember;
  if (orderDiscountPermille < 1000 && afterOrderDiscount > 0) {
    afterOrderDiscount = mulFenByPermille(afterOrderDiscount, orderDiscountPermille, 'round');
  }
  if (orderDiscountFen > 0) {
    afterOrderDiscount = Math.max(0, afterOrderDiscount - orderDiscountFen);
  }
  const orderDiscountAmount = totalAfterMember - afterOrderDiscount;

  // 积分抵现
  const pointsDeductAmount = Math.min(afterOrderDiscount, Math.max(0, rawPointsDeductFen));
  const afterPoints = afterOrderDiscount - pointsDeductAmount;

  // 抹零
  const payableAmount = Math.max(0, roundOff(afterPoints, roundOffRule));
  const roundOffAmount = afterPoints - payableAmount;

  // 将最终 payableAmount 分摊到每件非次卡衣物（按 afterMemberAmount 权重，最后一件吃尾差）
  const chargeableIndices = itemResults
    .map((it, idx) => (it.afterMemberAmount > 0 ? idx : -1))
    .filter((idx) => idx >= 0);

  if (chargeableIndices.length > 0) {
    if (payableAmount === 0) {
      for (const idx of chargeableIndices) {
        itemResults[idx].finalAmount = 0;
      }
    } else {
      let allocated = 0;
      const weightSum = BigInt(totalAfterMember);
      for (let i = 0; i < chargeableIndices.length; i++) {
        const idx = chargeableIndices[i];
        if (i === chargeableIndices.length - 1) {
          itemResults[idx].finalAmount = payableAmount - allocated;
        } else {
          const share = Number(
            (BigInt(payableAmount) * BigInt(itemResults[idx].afterMemberAmount)) / weightSum
          );
          itemResults[idx].finalAmount = share;
          allocated += share;
        }
      }
    }
  }

  return {
    items: itemResults,
    originalAmount: totalOriginal,
    cardDeductAmount: totalCardDeduct,
    memberDiscountAmount: totalMemberDiscount,
    orderDiscountAmount,
    pointsDeductAmount,
    roundOffAmount,
    payableAmount
  };
}
