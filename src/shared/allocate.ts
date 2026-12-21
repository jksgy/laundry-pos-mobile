import { assertFen } from './money';
import type { BalanceDeductOrder } from './settings';

export interface BalanceSplit {
  principal: number;
  gift: number;
}

/**
 * 根据扣款策略将消费金额拆分到“本金余额”与“赠送余额”（全整数分运算）
 */
export function allocateDeduction(
  amount: number,
  principalBalance: number,
  giftBalance: number,
  strategy: BalanceDeductOrder
): BalanceSplit {
  assertFen(amount);
  assertFen(principalBalance);
  assertFen(giftBalance);

  if (amount < 0) {
    throw new RangeError('扣款金额不能为负数');
  }
  if (amount === 0) {
    return { principal: 0, gift: 0 };
  }
  const total = principalBalance + giftBalance;
  if (amount > total) {
    throw new RangeError(`会员余额不足：需要 ${amount} 分，当前可用 ${total} 分`);
  }

  if (strategy === 'principal_first') {
    const p = Math.min(amount, principalBalance);
    return { principal: p, gift: amount - p };
  }

  if (strategy === 'gift_first') {
    const g = Math.min(amount, giftBalance);
    return { principal: amount - g, gift: g };
  }

  // proportional：按比例扣除，尾差归本金
  if (amount === total) {
    return { principal: principalBalance, gift: giftBalance };
  }
  const rawGift = Number((BigInt(amount) * BigInt(giftBalance)) / BigInt(total));
  const gift = Math.min(giftBalance, rawGift);
  const principal = amount - gift;
  if (principal > principalBalance) {
    return { principal: principalBalance, gift: amount - principalBalance };
  }
  return { principal, gift };
}

/**
 * 退款按原扣款记录的本金/赠送比例原路退回
 */
export function allocateRefund(
  originalPaid: BalanceSplit,
  refundAmount: number
): BalanceSplit {
  assertFen(originalPaid.principal);
  assertFen(originalPaid.gift);
  assertFen(refundAmount);

  if (refundAmount < 0) {
    throw new RangeError('退款金额不能为负数');
  }
  const originalTotal = originalPaid.principal + originalPaid.gift;
  if (refundAmount === 0 || originalTotal === 0) {
    return { principal: 0, gift: 0 };
  }
  if (refundAmount > originalTotal) {
    throw new RangeError('退款金额不能超过原余额支付金额');
  }
  if (refundAmount === originalTotal) {
    return { principal: originalPaid.principal, gift: originalPaid.gift };
  }

  const gift = Math.min(
    originalPaid.gift,
    Number((BigInt(refundAmount) * BigInt(originalPaid.gift)) / BigInt(originalTotal))
  );
  const principal = refundAmount - gift;
  if (principal > originalPaid.principal) {
    return { principal: originalPaid.principal, gift: refundAmount - originalPaid.principal };
  }
  return { principal, gift };
}
