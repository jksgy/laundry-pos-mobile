import { desc, eq, inArray, like, or, sql } from 'drizzle-orm';
import { getDb, transaction } from '@main/db';
import {
  member,
  orderItem,
  orderItemPhoto,
  orderItemStatusLog,
  orders,
  payment
} from '@main/db/schema';
import { nowDateTime, todayDateStr } from '@main/utils/time';
import { allocateDeduction } from '@shared/allocate';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { assertFen, formatMoney } from '@shared/money';
import type { ItemAccessoryInput, ItemStatus, OrderStatus, PayStatus } from '@shared/order';
import type {
  ExecutePickupDTO,
  ExecutePickupResultVO,
  PickupCustomerCandidate,
  PickupOrderGroupVO,
  PickupSearchResultVO
} from '@shared/ops';
import { calculateStorageFee } from '@shared/storageFee';
import { syncOrderStatusInTx } from './item.service';
import { ledgerService } from './ledger.service';
import { operationLogService } from './operationLog.service';
import { rackService } from './rack.service';
import { settingService } from './setting.service';
import { shiftService } from './shift.service';

interface OperatorCtx {
  staffId: number;
  authorizerId?: number | null;
}

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const pickupService = {
  /**
   * 扫码/单号/衣物号/手机号/尾号/姓名取衣查询
   */
  search(keyword: string): PickupSearchResultVO {
    const kw = keyword.trim();
    if (!kw) {
      return { candidates: [], customer: null, orders: [] };
    }

    const db = getDb();
    const settings = settingService.getAll();
    const today = todayDateStr();

    // 1. 先精确匹配衣物编号或订单号
    let matchedOrders: Array<typeof orders.$inferSelect> = [];
    const exactItem = db.select().from(orderItem).where(eq(orderItem.itemNo, kw)).get();
    if (exactItem) {
      const ord = db.select().from(orders).where(eq(orders.id, exactItem.orderId)).get();
      if (ord) matchedOrders = [ord];
    } else {
      const exactOrd = db.select().from(orders).where(eq(orders.orderNo, kw)).get();
      if (exactOrd) matchedOrders = [exactOrd];
    }

    // 2. 若未精确命中，按手机号/尾号/姓名模糊查询所有含未取衣物的订单
    if (matchedOrders.length === 0) {
      const pattern = `%${kw}%`;
      matchedOrders = db
        .select()
        .from(orders)
        .where(
          or(
            like(orders.orderNo, pattern),
            like(orders.customerPhone, pattern),
            like(orders.customerName, pattern)
          )
        )
        .orderBy(desc(orders.id))
        .all();
    }

    if (matchedOrders.length === 0) {
      return { candidates: [], customer: null, orders: [] };
    }

    // 只保留存在未取走且未作废衣物的订单
    const orderIds = matchedOrders.map((o) => o.id);
    const allItems = db
      .select()
      .from(orderItem)
      .where(inArray(orderItem.orderId, orderIds))
      .all();

    const unpickedByOrder = new Map<number, Array<typeof orderItem.$inferSelect>>();
    for (const it of allItems) {
      if (it.status === 'PICKED' || it.status === 'VOIDED') continue;
      const list = unpickedByOrder.get(it.orderId) ?? [];
      list.push(it);
      unpickedByOrder.set(it.orderId, list);
    }

    const activeOrders = matchedOrders.filter((o) => (unpickedByOrder.get(o.id)?.length ?? 0) > 0);
    if (activeOrders.length === 0) {
      return { candidates: [], customer: null, orders: [] };
    }

    // 按顾客手机号+姓名分组，若匹配多位顾客则返回候选列表
    const customerMap = new Map<string, { candidate: PickupCustomerCandidate; orders: Array<typeof orders.$inferSelect> }>();
    for (const o of activeOrders) {
      const key = o.customerPhone ? `phone:${o.customerPhone}` : `name:${o.customerName}`;
      const cnt = unpickedByOrder.get(o.id)?.length ?? 0;
      const exist = customerMap.get(key);
      if (exist) {
        exist.candidate.unpickedCount += cnt;
        exist.orders.push(o);
      } else {
        customerMap.set(key, {
          candidate: {
            customerName: o.customerName || '散客',
            customerPhone: o.customerPhone,
            memberId: o.memberId,
            unpickedCount: cnt
          },
          orders: [o]
        });
      }
    }

    if (customerMap.size > 1) {
      return {
        candidates: Array.from(customerMap.values()).map((v) => v.candidate),
        customer: null,
        orders: []
      };
    }

    // 唯一定位到顾客后，拉取该顾客全部未取订单（即使通过单个订单号扫码，也聚合该顾客其他未取衣物方便一并取走）
    const onlyGroup = Array.from(customerMap.values())[0];
    let customerOrders = onlyGroup.orders;
    if (onlyGroup.candidate.customerPhone) {
      const moreOrders = db
        .select()
        .from(orders)
        .where(eq(orders.customerPhone, onlyGroup.candidate.customerPhone))
        .orderBy(desc(orders.id))
        .all();
      const moreIds = moreOrders.map((o) => o.id);
      const moreItems =
        moreIds.length > 0
          ? db.select().from(orderItem).where(inArray(orderItem.orderId, moreIds)).all()
          : [];
      unpickedByOrder.clear();
      for (const it of moreItems) {
        if (it.status === 'PICKED' || it.status === 'VOIDED') continue;
        const list = unpickedByOrder.get(it.orderId) ?? [];
        list.push(it);
        unpickedByOrder.set(it.orderId, list);
      }
      customerOrders = moreOrders.filter((o) => (unpickedByOrder.get(o.id)?.length ?? 0) > 0);
    }

    // 照片映射
    const targetItemIds = customerOrders.flatMap((o) => (unpickedByOrder.get(o.id) ?? []).map((i) => i.id));
    const photoRows =
      targetItemIds.length > 0
        ? db
            .select()
            .from(orderItemPhoto)
            .where(inArray(orderItemPhoto.orderItemId, targetItemIds))
            .all()
        : [];
    const photoMap = new Map<number, string[]>();
    for (const p of photoRows) {
      const list = photoMap.get(p.orderItemId) ?? [];
      list.push(p.filePath);
      photoMap.set(p.orderItemId, list);
    }

    // 会员余额
    let memberBalanceFen = 0;
    const memberId = onlyGroup.candidate.memberId;
    if (memberId) {
      const mRow = db.select().from(member).where(eq(member.id, memberId)).get();
      if (mRow) {
        memberBalanceFen = mRow.principalBalance + mRow.giftBalance;
      }
    }

    const orderGroups: PickupOrderGroupVO[] = customerOrders.map((o) => {
      const items = (unpickedByOrder.get(o.id) ?? []).map((it) => {
        const feeRes = calculateStorageFee({
          doneAt: it.doneAt,
          todayDate: today,
          enabled: settings.storageFeeEnabled,
          freeDays: settings.storageFreeDays,
          mode: settings.storageFeeMode,
          unitFen: settings.storageFeeUnitFen,
          capFen: settings.storageFeeCapFen
        });
        return {
          id: it.id,
          orderId: it.orderId,
          itemNo: it.itemNo,
          categoryName: it.categoryName,
          serviceTypeName: it.serviceTypeName,
          color: it.color,
          status: it.status as ItemStatus,
          rackNo: it.rackNo,
          defects: parseJsonArray<string>(it.defectsJson),
          accessories: parseJsonArray<ItemAccessoryInput>(it.accessoriesJson),
          photos: photoMap.get(it.id) ?? [],
          doneAt: it.doneAt,
          storageFeeFen: feeRes.feeFen,
          daysSinceDone: feeRes.daysSinceDone,
          isUrgent: it.isUrgent === 1
        };
      });

      return {
        orderId: o.id,
        orderNo: o.orderNo,
        createdAt: o.createdAt,
        expectedPickupDate: o.expectedPickupDate,
        payableAmount: o.payableAmount,
        paidAmount: o.paidAmount,
        unpaidAmount: Math.max(0, o.payableAmount - o.paidAmount),
        payStatus: o.payStatus as PayStatus,
        orderStatus: o.orderStatus as OrderStatus,
        items
      };
    });

    return {
      candidates: [],
      customer: {
        customerName: onlyGroup.candidate.customerName,
        customerPhone: onlyGroup.candidate.customerPhone,
        memberId,
        memberBalanceFen
      },
      orders: orderGroups
    };
  },

  /**
   * 执行取衣（单事务强一致）：
   * 1. 校验衣物状态（非 DONE 且未 forceUnfinished 直接拒绝）
   * 2. 计算超期保管费 + 关联订单欠款，校验减免与支付总额
   * 3. 写入支付流水（支持余额扣款与混合支付，区分 bizType='order' 与 'storage_fee'）
   * 4. 更新衣物状态为 PICKED、释放格架、写状态日志
   * 5. 更新所属订单 payStatus / paidAmount / orderStatus
   */
  executePickup(dto: ExecutePickupDTO, ctx: OperatorCtx): ExecutePickupResultVO {
    if (!dto.itemIds || dto.itemIds.length === 0) {
      throw new AppError(ERROR_CODES.SYS_002, '请至少勾选一件衣物');
    }

    const waiveFen = dto.waiveStorageFeeFen ?? 0;
    assertFen(waiveFen);
    if (waiveFen < 0) {
      throw new AppError(ERROR_CODES.SYS_002, '保管费减免金额不能为负数');
    }

    const settings = settingService.getAll();
    const now = nowDateTime();
    const today = todayDateStr();

    let storageFeeChargedFen = 0;
    let debtPaidFen = 0;
    const affectedOrderNos: string[] = [];

    transaction((txDb) => {
      const items = txDb
        .select()
        .from(orderItem)
        .where(inArray(orderItem.id, dto.itemIds))
        .all();

      if (items.length !== dto.itemIds.length) {
        throw new AppError(ERROR_CODES.ITEM_001, '部分勾选衣物不存在');
      }

      for (const it of items) {
        if (it.status === 'PICKED' || it.status === 'VOIDED') {
          throw new AppError(ERROR_CODES.ITEM_002, `衣物 ${it.itemNo} 已取走或已作废，不可重复取衣`);
        }
        if (it.status !== 'DONE' && !dto.forceUnfinished) {
          throw new AppError(
            ERROR_CODES.ITEM_002,
            `衣物 ${it.itemNo} 尚未清洗完成，需店长授权才可强制取衣`
          );
        }
      }

      // 计算总保管费
      let rawStorageFee = 0;
      for (const it of items) {
        const feeRes = calculateStorageFee({
          doneAt: it.doneAt,
          todayDate: today,
          enabled: settings.storageFeeEnabled,
          freeDays: settings.storageFreeDays,
          mode: settings.storageFeeMode,
          unitFen: settings.storageFeeUnitFen,
          capFen: settings.storageFeeCapFen
        });
        rawStorageFee += feeRes.feeFen;
      }

      if (waiveFen > rawStorageFee) {
        throw new AppError(ERROR_CODES.SYS_002, '保管费减免金额不能超过应收保管费');
      }
      storageFeeChargedFen = rawStorageFee - waiveFen;

      // 计算涉及订单的未付欠款
      const orderIds = Array.from(new Set(items.map((i) => i.orderId)));
      const ordRows = txDb
        .select()
        .from(orders)
        .where(inArray(orders.id, orderIds))
        .all();
      affectedOrderNos.push(...ordRows.map((o) => o.orderNo));

      const totalDebtFen = ordRows.reduce(
        (sum, o) => sum + Math.max(0, o.payableAmount - o.paidAmount),
        0
      );
      const totalRequiredFen = totalDebtFen + storageFeeChargedFen;

      const validPayments = (dto.payments ?? []).filter((p) => p.amount > 0);
      const totalPaidFen = validPayments.reduce((sum, p) => sum + p.amount, 0);

      if (totalPaidFen < totalRequiredFen) {
        throw new AppError(
          ERROR_CODES.ORDER_002,
          `尚需结清 ${formatMoney(totalRequiredFen)}（欠款 ${formatMoney(totalDebtFen)} + 保管费 ${formatMoney(storageFeeChargedFen)}），实付不足`
        );
      }

      const memberId = ordRows.find((o) => o.memberId)?.memberId ?? null;
      const firstOrderId = ordRows[0]?.id ?? null;

      // 扣款写 payment（先结清订单欠款，再结清保管费）
      let remainingDebt = totalDebtFen;
      let remainingStorage = storageFeeChargedFen;

      for (const p of validPayments) {
        let amt = p.amount;

        // 分配给订单欠款
        if (remainingDebt > 0 && amt > 0) {
          const forDebt = Math.min(amt, remainingDebt);
          let balPrincipal = 0;
          let balGift = 0;

          if (p.payMethod === 'balance') {
            if (!memberId) {
              throw new AppError(ERROR_CODES.MEMBER_001, '非会员不可使用余额付款');
            }
            const m = txDb.select().from(member).where(eq(member.id, memberId)).get();
            if (!m || m.principalBalance + m.giftBalance < forDebt) {
              throw new AppError(ERROR_CODES.MEMBER_002, '会员余额不足');
            }
            const split = allocateDeduction(
              forDebt,
              m.principalBalance,
              m.giftBalance,
              settings.balanceDeductOrder
            );
            balPrincipal = split.principal;
            balGift = split.gift;
            ledgerService.changeBalanceInTx(txDb, {
              memberId,
              type: 'consume',
              principalChange: -split.principal,
              giftChange: -split.gift,
              orderId: firstOrderId,
              staffId: ctx.staffId,
              remark: '取衣结清订单欠款'
            });
          }

          txDb
            .insert(payment)
            .values({
              orderId: firstOrderId,
              bizType: 'order',
              payMethod: p.payMethod,
              amount: forDebt,
              direction: 'in',
              balancePrincipal: balPrincipal,
              balanceGift: balGift,
              staffId: ctx.staffId,
              shiftId: shiftService.getOpenShiftIdInTx(txDb, ctx.staffId),
              remark: '取衣补交尾款',
              createdAt: now
            })
            .run();

          remainingDebt -= forDebt;
          debtPaidFen += forDebt;
          amt -= forDebt;
        }

        // 分配给超期保管费
        if (remainingStorage > 0 && amt > 0) {
          const forStorage = Math.min(amt, remainingStorage);
          let balPrincipal = 0;
          let balGift = 0;

          if (p.payMethod === 'balance') {
            if (!memberId) {
              throw new AppError(ERROR_CODES.MEMBER_001, '非会员不可使用余额付款');
            }
            const m = txDb.select().from(member).where(eq(member.id, memberId)).get();
            if (!m || m.principalBalance + m.giftBalance < forStorage) {
              throw new AppError(ERROR_CODES.MEMBER_002, '会员余额不足');
            }
            const split = allocateDeduction(
              forStorage,
              m.principalBalance,
              m.giftBalance,
              settings.balanceDeductOrder
            );
            balPrincipal = split.principal;
            balGift = split.gift;
            ledgerService.changeBalanceInTx(txDb, {
              memberId,
              type: 'consume',
              principalChange: -split.principal,
              giftChange: -split.gift,
              orderId: firstOrderId,
              staffId: ctx.staffId,
              remark: '取衣支付超期保管费'
            });
          }

          txDb
            .insert(payment)
            .values({
              orderId: firstOrderId,
              bizType: 'storage_fee',
              payMethod: p.payMethod,
              amount: forStorage,
              direction: 'in',
              balancePrincipal: balPrincipal,
              balanceGift: balGift,
              staffId: ctx.staffId,
              shiftId: shiftService.getOpenShiftIdInTx(txDb, ctx.staffId),
              remark: '超期保管费',
              createdAt: now
            })
            .run();

          remainingStorage -= forStorage;
          amt -= forStorage;
        }
      }

      // 将涉及订单的欠款标记已结清
      for (const ord of ordRows) {
        if (ord.paidAmount < ord.payableAmount) {
          txDb
            .update(orders)
            .set({
              paidAmount: ord.payableAmount,
              payStatus: 'paid',
              updatedAt: now
            })
            .where(eq(orders.id, ord.id))
            .run();
        }
      }

      // 更新每件衣物为 PICKED、释放格架、写状态日志
      for (const it of items) {
        rackService.releaseRackByItemInTx(txDb, it.id);
        txDb
          .update(orderItem)
          .set({
            status: 'PICKED',
            rackNo: null,
            pickedUpAt: now,
            pickupStaffId: ctx.staffId
          })
          .where(eq(orderItem.id, it.id))
          .run();

        txDb
          .insert(orderItemStatusLog)
          .values({
            orderItemId: it.id,
            fromStatus: it.status,
            toStatus: 'PICKED',
            staffId: ctx.staffId,
            remark: dto.forceUnfinished ? '店长授权强制取衣' : '顾客取衣完成',
            createdAt: now
          })
          .run();
      }

      // 重算每笔涉及订单的 orderStatus
      for (const ordId of orderIds) {
        syncOrderStatusInTx(txDb, ordId);
      }

      // 若有会员累计消费增加
      if (memberId && totalRequiredFen > 0) {
        txDb
          .update(member)
          .set({
            totalConsume: sql`${member.totalConsume} + ${totalRequiredFen}`,
            lastVisitAt: now,
            updatedAt: now
          })
          .where(eq(member.id, memberId))
          .run();
      }
    });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'ORDER_PICKUP',
      targetType: 'order',
      targetId: affectedOrderNos.join(','),
      after: {
        itemIds: dto.itemIds,
        debtPaidFen,
        storageFeeChargedFen,
        waiveStorageFeeFen: waiveFen,
        waiveReason: dto.waiveReason ?? null,
        forceUnfinished: Boolean(dto.forceUnfinished)
      },
      remark: `取衣 ${dto.itemIds.length} 件（单号 ${affectedOrderNos.join(',')}）${
        waiveFen > 0 ? `，减免保管费 ${formatMoney(waiveFen)}` : ''
      }`
    });

    return {
      pickedCount: dto.itemIds.length,
      storageFeeChargedFen,
      debtPaidFen,
      affectedOrderNos
    };
  }
};
