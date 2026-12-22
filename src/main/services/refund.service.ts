import { and, eq } from 'drizzle-orm';
import { getDb, transaction, type AppDatabase } from '@main/db';
import {
  category,
  memberCard,
  memberCardLog,
  orderItem,
  orderItemStatusLog,
  orders,
  payment,
  pointsLog,
  serviceType
} from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import { allocateRefund } from '@shared/allocate';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { assertFen, formatMoney } from '@shared/money';
import type {
  AddOrderItemDTO,
  RefundBreakdown,
  RefundItemDTO,
  RefundOrderDTO,
  RefundResultVO,
  VoidOrderDTO
} from '@shared/finance';
import type { OrderDetailVO, PayMethod } from '@shared/order';
import { calculateOrderPricing } from '@shared/pricing';
import { syncOrderStatusInTx } from './item.service';
import { ledgerService } from './ledger.service';
import { changePointsInTx } from './member.service';
import { operationLogService } from './operationLog.service';
import { orderService } from './order.service';
import { orderNoService } from './orderNo.service';
import { rackService } from './rack.service';
import { shiftService } from './shift.service';

interface OperatorCtx {
  staffId: number;
  authorizerId?: number | null;
}

/**
 * 混合支付退款顺序（已在 docs/决策记录.md 确认）：
 * 优先退会员余额 -> 微信 -> 支付宝 -> 现金，避免混合支付后部分退款套现。
 * 全额作废时各方式剩余可退金额将全部原路退清。
 */
const REFUND_METHOD_PRIORITY: PayMethod[] = ['balance', 'wechat', 'alipay', 'cash'];

export const refundService = {
  /**
   * 事务内唯一退款入口（所有退款必须经过此处）
   */
  refundInTx(
    txDb: AppDatabase,
    params: {
      orderId: number;
      amount: number;
      reason: string;
      restoreCardItemIds?: number[];
      restorePoints?: boolean;
      staffId: number;
      authorizerId?: number | null;
    }
  ): RefundResultVO {
    assertFen(params.amount);
    if (params.amount < 0) {
      throw new AppError(ERROR_CODES.SYS_002, '退款金额不能为负数');
    }

    const ord = txDb.select().from(orders).where(eq(orders.id, params.orderId)).get();
    if (!ord) {
      throw new AppError(ERROR_CODES.ORDER_001, '订单不存在');
    }

    const maxRefundable = Math.max(0, ord.paidAmount - ord.refundedAmount);
    if (params.amount > maxRefundable) {
      throw new AppError(
        ERROR_CODES.ORDER_005,
        `退款金额（${formatMoney(params.amount)}）超过可退余额（${formatMoney(maxRefundable)}），已拒绝重复或超额退款`
      );
    }

    const now = nowDateTime();
    const shiftId = shiftService.getOpenShiftIdInTx(txDb, params.staffId);

    // 统计各支付方式已收与已退金额
    const orderPayments = txDb
      .select()
      .from(payment)
      .where(and(eq(payment.orderId, ord.id)))
      .all()
      .filter((p) => p.bizType === 'order' || p.bizType === 'order_refund');

    const paidByMethod: Record<PayMethod, number> = {
      balance: 0,
      wechat: 0,
      alipay: 0,
      cash: 0
    };
    const refundedByMethod: Record<PayMethod, number> = {
      balance: 0,
      wechat: 0,
      alipay: 0,
      cash: 0
    };
    let origBalPrincipal = 0;
    let origBalGift = 0;
    let refundedBalPrincipal = 0;
    let refundedBalGift = 0;

    for (const p of orderPayments) {
      const m = p.payMethod as PayMethod;
      if (!(m in paidByMethod)) continue;
      if (p.direction === 'in') {
        paidByMethod[m] += p.amount;
        if (m === 'balance') {
          origBalPrincipal += p.balancePrincipal;
          origBalGift += p.balanceGift;
        }
      } else {
        refundedByMethod[m] += Math.abs(p.amount);
        if (m === 'balance') {
          refundedBalPrincipal += Math.abs(p.balancePrincipal);
          refundedBalGift += Math.abs(p.balanceGift);
        }
      }
    }

    const breakdown: RefundBreakdown = {
      balanceFen: 0,
      balancePrincipalFen: 0,
      balanceGiftFen: 0,
      wechatFen: 0,
      alipayFen: 0,
      cashFen: 0,
      restoredCardTimes: 0,
      restoredPoints: 0
    };

    let remaining = params.amount;

    for (const method of REFUND_METHOD_PRIORITY) {
      if (remaining <= 0) break;
      const available = Math.max(0, paidByMethod[method] - refundedByMethod[method]);
      if (available <= 0) continue;

      const toRefund = Math.min(remaining, available);
      let balPrincipal = 0;
      let balGift = 0;

      if (method === 'balance') {
        if (!ord.memberId) {
          throw new AppError(ERROR_CODES.MEMBER_001, '订单缺少会员关联，无法退回会员余额');
        }
        const remPrincipal = Math.max(0, origBalPrincipal - refundedBalPrincipal);
        const remGift = Math.max(0, origBalGift - refundedBalGift);
        const split = allocateRefund(
          { principal: remPrincipal, gift: remGift },
          toRefund
        );
        balPrincipal = split.principal;
        balGift = split.gift;

        ledgerService.changeBalanceInTx(txDb, {
          memberId: ord.memberId,
          type: 'refund',
          principalChange: split.principal,
          giftChange: split.gift,
          orderId: ord.id,
          staffId: params.staffId,
          remark: `订单 ${ord.orderNo} 退款原路退回：${params.reason}`
        });

        breakdown.balanceFen = toRefund;
        breakdown.balancePrincipalFen = split.principal;
        breakdown.balanceGiftFen = split.gift;
      } else if (method === 'wechat') {
        breakdown.wechatFen = toRefund;
      } else if (method === 'alipay') {
        breakdown.alipayFen = toRefund;
      } else if (method === 'cash') {
        breakdown.cashFen = toRefund;
      }

      txDb
        .insert(payment)
        .values({
          orderId: ord.id,
          bizType: 'order_refund',
          payMethod: method,
          amount: toRefund,
          direction: 'out',
          balancePrincipal: balPrincipal,
          balanceGift: balGift,
          staffId: params.staffId,
          shiftId,
          remark: `订单退款：${params.reason}`,
          createdAt: now
        })
        .run();

      remaining -= toRefund;
    }

    // 退回次卡次数
    if (params.restoreCardItemIds && params.restoreCardItemIds.length > 0) {
      const items = txDb
        .select()
        .from(orderItem)
        .where(eq(orderItem.orderId, ord.id))
        .all()
        .filter((i) => params.restoreCardItemIds!.includes(i.id) && i.memberCardId);

      for (const it of items) {
        const card = txDb
          .select()
          .from(memberCard)
          .where(eq(memberCard.id, it.memberCardId!))
          .get();
        if (!card) continue;
        const nextRem = card.remainingTimes + 1;
        txDb
          .update(memberCard)
          .set({
            remainingTimes: nextRem,
            status: card.status === 'used_up' ? 'active' : card.status
          })
          .where(eq(memberCard.id, card.id))
          .run();

        txDb
          .insert(memberCardLog)
          .values({
            memberCardId: card.id,
            orderId: ord.id,
            orderItemId: it.id,
            timesChange: 1,
            remainingAfter: nextRem,
            staffId: params.staffId,
            remark: `订单 ${ord.orderNo} 退款退回次卡次数`,
            createdAt: now
          })
          .run();

        breakdown.restoredCardTimes += 1;
      }
    }

    // 若全额退且原单使用了积分抵现，退回抵现积分
    if (params.restorePoints && ord.memberId) {
      const redeemedLogs = txDb
        .select()
        .from(pointsLog)
        .where(and(eq(pointsLog.orderId, ord.id), eq(pointsLog.type, 'redeem')))
        .all();
      const totalRedeemed = redeemedLogs.reduce((sum, l) => sum + Math.abs(l.pointsChange), 0);
      if (totalRedeemed > 0) {
        changePointsInTx(txDb, {
          memberId: ord.memberId,
          type: 'refund',
          pointsChange: totalRedeemed,
          orderId: ord.id,
          staffId: params.staffId,
          remark: `订单 ${ord.orderNo} 退回抵现积分`
        });
        breakdown.restoredPoints = totalRedeemed;
      }
    }

    const nextRefunded = ord.refundedAmount + params.amount;
    const nextPayStatus =
      ord.paidAmount > 0 && nextRefunded >= ord.paidAmount ? 'refunded' : ord.payStatus;

    txDb
      .update(orders)
      .set({
        refundedAmount: nextRefunded,
        payStatus: nextPayStatus,
        updatedAt: now
      })
      .where(eq(orders.id, ord.id))
      .run();

    return {
      orderId: ord.id,
      orderNo: ord.orderNo,
      refundedFen: params.amount,
      breakdown
    };
  },

  /**
   * 独立部分/全额退款接口
   */
  refund(dto: RefundOrderDTO, ctx: OperatorCtx): RefundResultVO {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new AppError(ERROR_CODES.SYS_002, '退款必须填写原因');
    }
    const res = transaction((txDb) =>
      this.refundInTx(txDb, {
        orderId: dto.orderId,
        amount: dto.amount,
        reason,
        staffId: ctx.staffId,
        authorizerId: ctx.authorizerId
      })
    );

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'ORDER_REFUND',
      targetType: 'order',
      targetId: res.orderNo,
      after: { refundedFen: res.refundedFen, breakdown: res.breakdown, reason },
      remark: `订单退款 ${formatMoney(res.refundedFen)}：${reason}`
    });

    return res;
  },

  /**
   * 作废整单（条件：无已取走衣物；全额原路退款 + 所有衣物 VOIDED + 释放格架）
   */
  voidOrder(dto: VoidOrderDTO, ctx: OperatorCtx): RefundResultVO {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new AppError(ERROR_CODES.SYS_002, '作废订单必须填写原因');
    }

    const now = nowDateTime();
    let result!: RefundResultVO;

    transaction((txDb) => {
      const ord = txDb.select().from(orders).where(eq(orders.id, dto.orderId)).get();
      if (!ord) throw new AppError(ERROR_CODES.ORDER_001, '订单不存在');
      if (ord.orderStatus === 'voided' || ord.voidedAt) {
        throw new AppError(ERROR_CODES.ORDER_003, '该订单已作废，请勿重复操作');
      }

      const items = txDb.select().from(orderItem).where(eq(orderItem.orderId, ord.id)).all();
      if (items.some((i) => i.status === 'PICKED')) {
        throw new AppError(ERROR_CODES.ORDER_003, '该订单已有衣物被顾客取走，不允许整单作废');
      }

      const refundable = Math.max(0, ord.paidAmount - ord.refundedAmount);
      result = this.refundInTx(txDb, {
        orderId: ord.id,
        amount: refundable,
        reason: `作废订单：${reason}`,
        restoreCardItemIds: items.filter((i) => i.status !== 'VOIDED').map((i) => i.id),
        restorePoints: true,
        staffId: ctx.staffId,
        authorizerId: ctx.authorizerId
      });

      for (const it of items) {
        if (it.status === 'VOIDED') continue;
        rackService.releaseRackByItemInTx(txDb, it.id);
        txDb
          .update(orderItem)
          .set({ status: 'VOIDED', rackNo: null })
          .where(eq(orderItem.id, it.id))
          .run();

        txDb
          .insert(orderItemStatusLog)
          .values({
            orderItemId: it.id,
            fromStatus: it.status,
            toStatus: 'VOIDED',
            staffId: ctx.staffId,
            remark: `订单作废：${reason}`,
            createdAt: now
          })
          .run();
      }

      txDb
        .update(orders)
        .set({
          orderStatus: 'voided',
          voidedAt: now,
          voidReason: reason,
          updatedAt: now
        })
        .where(eq(orders.id, ord.id))
        .run();
    });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'ORDER_VOID',
      targetType: 'order',
      targetId: result.orderNo,
      after: { reason, refundedFen: result.refundedFen, breakdown: result.breakdown },
      remark: `作废订单 ${result.orderNo}（退回 ${formatMoney(result.refundedFen)}）：${reason}`
    });

    return result;
  },

  /**
   * 单件退款（衣物无法清洗或删除未处理衣物）：
   * 按该件在订单有效衣物中的金额占比分摊实付，全整数分退回并将该件标记 VOIDED
   */
  refundSingleItem(dto: RefundItemDTO, ctx: OperatorCtx): RefundResultVO {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new AppError(ERROR_CODES.SYS_002, '单件退款必须填写原因');
    }

    const now = nowDateTime();
    let result!: RefundResultVO;
    let itemNo = '';

    transaction((txDb) => {
      const ord = txDb.select().from(orders).where(eq(orders.id, dto.orderId)).get();
      if (!ord) throw new AppError(ERROR_CODES.ORDER_001, '订单不存在');
      if (ord.orderStatus === 'voided') {
        throw new AppError(ERROR_CODES.ORDER_003, '已作废订单不可再单件退款');
      }

      const items = txDb.select().from(orderItem).where(eq(orderItem.orderId, ord.id)).all();
      const target = items.find((i) => i.id === dto.itemId);
      if (!target) throw new AppError(ERROR_CODES.ITEM_001, '订单中未找到该衣物');
      if (target.status === 'VOIDED') {
        throw new AppError(ERROR_CODES.ITEM_002, '该衣物已作废/退款，请勿重复操作');
      }
      if (target.status === 'PICKED') {
        throw new AppError(ERROR_CODES.ITEM_002, '已取走衣物不支持直接单件退款');
      }
      itemNo = target.itemNo;

      // 计算该件分摊后的实付金额
      const activeItems = items.filter((i) => i.status !== 'VOIDED');
      const sumActiveFinal = activeItems.reduce((sum, i) => sum + i.finalAmount, 0);
      const netPaid = Math.max(0, ord.paidAmount - ord.refundedAmount);

      let refundFen = 0;
      if (activeItems.length === 1) {
        refundFen = netPaid;
      } else if (sumActiveFinal > 0 && target.finalAmount > 0 && netPaid > 0) {
        refundFen = Number(
          (BigInt(netPaid) * BigInt(target.finalAmount)) / BigInt(sumActiveFinal)
        );
        refundFen = Math.min(refundFen, netPaid);
      }

      result = this.refundInTx(txDb, {
        orderId: ord.id,
        amount: refundFen,
        reason: `单件退款(${target.itemNo})：${reason}`,
        restoreCardItemIds: target.memberCardId ? [target.id] : [],
        staffId: ctx.staffId,
        authorizerId: ctx.authorizerId
      });

      rackService.releaseRackByItemInTx(txDb, target.id);
      txDb
        .update(orderItem)
        .set({ status: 'VOIDED', rackNo: null })
        .where(eq(orderItem.id, target.id))
        .run();

      txDb
        .insert(orderItemStatusLog)
        .values({
          orderItemId: target.id,
          fromStatus: target.status,
          toStatus: 'VOIDED',
          staffId: ctx.staffId,
          remark: `单件退款作废：${reason}`,
          createdAt: now
        })
        .run();

      syncOrderStatusInTx(txDb, ord.id);
    });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'ORDER_ITEM_REFUND',
      targetType: 'order',
      targetId: result.orderNo,
      after: { itemNo, refundedFen: result.refundedFen, breakdown: result.breakdown, reason },
      remark: `单件退款 ${itemNo}（退 ${formatMoney(result.refundedFen)}）：${reason}`
    });

    return result;
  },

  /**
   * 修改未完成订单：增加一件衣物并按差额补收（保留修改前后快照到 operation_log）
   */
  addItemToOrder(dto: AddOrderItemDTO, ctx: OperatorCtx): OrderDetailVO {
    const db = getDb();
    const beforeDetail = orderService.detail({ id: dto.orderId });
    if (beforeDetail.orderStatus === 'completed' || beforeDetail.orderStatus === 'voided') {
      throw new AppError(ERROR_CODES.ORDER_003, '已完成或已作废的订单不可修改');
    }

    const cat = db.select().from(category).where(eq(category.id, dto.item.categoryId)).get();
    const srv = db.select().from(serviceType).where(eq(serviceType.id, dto.item.serviceTypeId)).get();
    if (!cat || !srv) {
      throw new AppError(ERROR_CODES.SYS_002, '无效的品类或服务类型');
    }

    const priced = calculateOrderPricing({
      items: [
        {
          unitPrice: dto.item.unitPrice,
          priceMode: dto.item.priceMode,
          quantityX100: dto.item.quantityX100,
          addons: dto.item.addons ?? [],
          allowDiscount: cat.allowDiscount === 1 && srv.allowDiscount === 1
        }
      ]
    });
    const addAmount = priced.payableAmount;
    const pricedItem = priced.items[0];
    const validPayments = (dto.payments ?? []).filter((p) => p.amount > 0);
    const paidAdd = validPayments.reduce((s, p) => s + p.amount, 0);

    const now = nowDateTime();

    transaction((txDb) => {
      const ord = txDb.select().from(orders).where(eq(orders.id, dto.orderId)).get()!;
      const existingItems = txDb.select().from(orderItem).where(eq(orderItem.orderId, ord.id)).all();
      const nextSeq = existingItems.length + 1;
      const itemNo = orderNoService.formatItemNo(ord.orderNo, nextSeq);

      const insertedItem = txDb
        .insert(orderItem)
        .values({
          orderId: ord.id,
          itemNo,
          categoryId: cat.id,
          categoryName: cat.name,
          serviceTypeId: srv.id,
          serviceTypeName: srv.name,
          priceMode: dto.item.priceMode,
          unitPrice: dto.item.unitPrice,
          quantityX100: dto.item.quantityX100,
          addonsJson: JSON.stringify(dto.item.addons ?? []),
          addonAmount: pricedItem.addonAmount,
          originalAmount: pricedItem.originalAmount,
          finalAmount: pricedItem.finalAmount,
          color: dto.item.color ?? null,
          brand: dto.item.brand ?? null,
          defectsJson: JSON.stringify(dto.item.defects ?? []),
          accessoriesJson: JSON.stringify(dto.item.accessories ?? []),
          isUrgent: dto.item.isUrgent ? 1 : 0,
          status: 'RECEIVED',
          remark: dto.item.remark ?? null,
          createdAt: now
        })
        .returning()
        .get();

      txDb
        .insert(orderItemStatusLog)
        .values({
          orderItemId: insertedItem.id,
          fromStatus: null,
          toStatus: 'RECEIVED',
          staffId: ctx.staffId,
          remark: dto.remark?.trim() || '修改订单新增衣物',
          createdAt: now
        })
        .run();

      const shiftId = shiftService.getOpenShiftIdInTx(txDb, ctx.staffId);
      for (const p of validPayments) {
        txDb
          .insert(payment)
          .values({
            orderId: ord.id,
            bizType: 'order',
            payMethod: p.payMethod,
            amount: p.amount,
            direction: 'in',
            balancePrincipal: 0,
            balanceGift: 0,
            staffId: ctx.staffId,
            shiftId,
            remark: `修改订单加衣补差（${itemNo}）`,
            createdAt: now
          })
          .run();
      }

      const nextPayable = ord.payableAmount + addAmount;
      const nextPaid = ord.paidAmount + paidAdd;
      const nextPayStatus =
        nextPaid >= nextPayable ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid';

      txDb
        .update(orders)
        .set({
          totalCount: ord.totalCount + 1,
          originalAmount: ord.originalAmount + priced.originalAmount,
          payableAmount: nextPayable,
          paidAmount: nextPaid,
          payStatus: nextPayStatus,
          updatedAt: now
        })
        .where(eq(orders.id, ord.id))
        .run();

      syncOrderStatusInTx(txDb, ord.id);
    });

    const afterDetail = orderService.detail({ id: dto.orderId });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'ORDER_MODIFY',
      targetType: 'order',
      targetId: afterDetail.orderNo,
      before: {
        totalCount: beforeDetail.totalCount,
        payableAmount: beforeDetail.payableAmount,
        paidAmount: beforeDetail.paidAmount
      },
      after: {
        totalCount: afterDetail.totalCount,
        payableAmount: afterDetail.payableAmount,
        paidAmount: afterDetail.paidAmount,
        addedCategory: cat.name,
        addedAmount: addAmount
      },
      remark: `修改订单新增「${cat.name}-${srv.name}」，增加应收 ${formatMoney(addAmount)}，补收 ${formatMoney(paidAdd)}`
    });

    return afterDetail;
  }
};
