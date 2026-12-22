import ExcelJS from 'exceljs';
import { and, desc, eq, gte, inArray, like, lte, or, sql } from 'drizzle-orm';
import { getDb, transaction } from '@main/db';
import {
  category,
  heldOrder,
  member,
  memberCard,
  memberCardLog,
  memberLevel,
  orderItem,
  orderItemPhoto,
  orderItemStatusLog,
  orders,
  payment,
  price,
  serviceType,
  staff
} from '@main/db/schema';
import { nowDateTime, todayDateStr } from '@main/utils/time';
import { allocateDeduction } from '@shared/allocate';
import { AppError, ERROR_CODES, type PageResult } from '@shared/ipc';
import type { CardApplicableRule } from '@shared/member';
import { calculateOrderPricing, type PriceMode } from '@shared/pricing';
import type {
  CreateOrderDTO,
  HeldOrderVO,
  ItemAccessoryInput,
  ItemStatus,
  OrderDetailVO,
  OrderItemVO,
  OrderQuery,
  OrderStatus,
  OrderSummaryVO,
  PayMethod,
  PaymentRecordVO,
  PayStatus,
  SaveHeldOrderDTO
} from '@shared/order';
import { ledgerService } from './ledger.service';
import { changePointsInTx, checkAndUpgradeLevelInTx } from './member.service';
import { orderNoService } from './orderNo.service';
import { operationLogService } from './operationLog.service';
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

export const orderService = {
  /**
   * 创建收衣订单（单事务强一致）：
   * 1. 校验衣物列表非空；
   * 2. 后端调用计价引擎重算金额并与 expectedPayableAmount 严格比对（不一致直接拒绝）；
   * 3. 生成唯一订单号与衣物编号；
   * 4. 写入 orders / order_item / order_item_photo / order_item_status_log / payment / operation_log；
   * 5. 如来自挂单，删除对应挂单记录。
   */
  create(dto: CreateOrderDTO, ctx: OperatorCtx): OrderDetailVO {
    if (!dto.items || dto.items.length === 0) {
      throw new AppError(ERROR_CODES.SYS_002, '请至少添加一件衣物');
    }

    const db = getDb();
    const settings = settingService.getAll();
    const catRows = db.select().from(category).all();
    const catMap = new Map(catRows.map((c) => [c.id, c]));
    const srvRows = db.select().from(serviceType).all();
    const srvMap = new Map(srvRows.map((s) => [s.id, s]));
    const priceRows = db.select().from(price).all();
    const priceMap = new Map(priceRows.map((p) => [`${p.categoryId}_${p.serviceTypeId}`, p]));

    // 校验会员信息与等级折扣
    let isMember = false;
    let memberDiscountPermille = 1000;
    if (dto.memberId) {
      const mRow = db.select().from(member).where(eq(member.id, dto.memberId)).get();
      if (!mRow) {
        throw new AppError(ERROR_CODES.MEMBER_001, '关联会员不存在');
      }
      if (mRow.status !== 'active') {
        throw new AppError(ERROR_CODES.SYS_002, '该会员已停用或已退卡，无法使用会员权益');
      }
      const lvl = db.select().from(memberLevel).where(eq(memberLevel.id, mRow.levelId)).get();
      isMember = true;
      memberDiscountPermille = lvl?.discountRate ?? 1000;
    }

    const pointsDeductFen = dto.pointsDeductFen ?? 0;
    if (pointsDeductFen > 0) {
      if (!dto.memberId) {
        throw new AppError(ERROR_CODES.SYS_002, '仅会员可使用积分抵现');
      }
      if (!settings.pointsEnabled || settings.pointsPerYuanRedeem <= 0) {
        throw new AppError(ERROR_CODES.SYS_002, '当前未开启积分抵现功能');
      }
    }

    // 后端重算计价
    const pricingInputs = dto.items.map((item) => {
      const cat = catMap.get(item.categoryId);
      const srv = srvMap.get(item.serviceTypeId);
      if (!cat || !srv) {
        throw new AppError(ERROR_CODES.SYS_002, '包含无效的品类或服务类型');
      }
      if (item.memberCardId && !dto.memberId) {
        throw new AppError(ERROR_CODES.SYS_002, '散客订单不能使用会员次卡');
      }
      const priceRow = priceMap.get(`${item.categoryId}_${item.serviceTypeId}`);
      return {
        unitPrice: item.unitPrice,
        priceMode: item.priceMode,
        quantityX100: item.quantityX100,
        addons: item.addons ?? [],
        allowDiscount: cat.allowDiscount === 1 && srv.allowDiscount === 1,
        memberPrice: priceRow?.memberPrice ?? null,
        useMemberCard: Boolean(item.memberCardId)
      };
    });

    const pricing = calculateOrderPricing({
      items: pricingInputs,
      isMember,
      memberDiscountPermille,
      orderDiscountFen: dto.orderDiscountFen ?? 0,
      orderDiscountPermille: dto.orderDiscountPermille ?? 1000,
      pointsDeductFen,
      roundOffRule: dto.roundOffRule ?? 'none'
    });

    if (pricing.payableAmount !== dto.expectedPayableAmount) {
      throw new AppError(
        ERROR_CODES.ORDER_002,
        `前后端金额校验不一致（前端 ${dto.expectedPayableAmount} 分，后端 ${pricing.payableAmount} 分），已拒绝建单`
      );
    }

    // 校验支付金额
    const validPayments = (dto.payments ?? []).filter((p) => p.amount > 0);
    const totalPaid = validPayments.reduce((sum, p) => sum + p.amount, 0);
    if (totalPaid > pricing.payableAmount) {
      throw new AppError(ERROR_CODES.SYS_002, '实付金额不能超过应收金额（现金找零请传入实收折算后金额）');
    }

    let payStatus: PayStatus = 'unpaid';
    if (pricing.payableAmount === 0 || totalPaid >= pricing.payableAmount) {
      payStatus = 'paid';
    } else if (totalPaid > 0) {
      payStatus = 'partial';
    }

    const now = nowDateTime();
    const today = todayDateStr();
    const hasUrgent = dto.items.some((it) => Boolean(it.isUrgent));

    const createdOrderId = transaction((txDb) => {
      const orderNo = orderNoService.nextInTx(txDb);

      const insertedOrder = txDb
        .insert(orders)
        .values({
          orderNo,
          memberId: dto.memberId ?? null,
          customerName: dto.customerName.trim(),
          customerPhone: dto.customerPhone.trim(),
          totalCount: dto.items.length,
          originalAmount: pricing.originalAmount,
          memberDiscountAmount: pricing.memberDiscountAmount,
          orderDiscountAmount: pricing.orderDiscountAmount,
          roundOffAmount: pricing.roundOffAmount,
          cardDeductAmount: pricing.cardDeductAmount,
          pointsDeductAmount: pricing.pointsDeductAmount,
          payableAmount: pricing.payableAmount,
          paidAmount: totalPaid,
          refundedAmount: 0,
          payStatus,
          orderStatus: 'in_progress',
          expectedPickupDate: dto.expectedPickupDate,
          isUrgent: hasUrgent ? 1 : 0,
          staffId: ctx.staffId,
          remark: dto.remark?.trim() || null,
          createdAt: now,
          updatedAt: now
        })
        .returning()
        .get();

      for (let i = 0; i < dto.items.length; i++) {
        const item = dto.items[i];
        const pricedItem = pricing.items[i];
        const cat = catMap.get(item.categoryId)!;
        const srv = srvMap.get(item.serviceTypeId)!;
        const itemNo = orderNoService.formatItemNo(orderNo, i + 1);

        const defectsList = [...(item.defects ?? [])];
        if (item.defectRemark?.trim()) {
          defectsList.push(item.defectRemark.trim());
        }

        const insertedItem = txDb
          .insert(orderItem)
          .values({
            orderId: insertedOrder.id,
            itemNo,
            categoryId: item.categoryId,
            categoryName: cat.name,
            serviceTypeId: item.serviceTypeId,
            serviceTypeName: srv.name,
            priceMode: item.priceMode,
            unitPrice: item.unitPrice,
            quantityX100: item.quantityX100,
            addonsJson: JSON.stringify(item.addons ?? []),
            addonAmount: pricedItem.addonAmount,
            originalAmount: pricedItem.originalAmount,
            finalAmount: pricedItem.finalAmount,
            memberCardId: item.memberCardId ?? null,
            color: item.color ?? null,
            brand: item.brand?.trim() || null,
            defectsJson: JSON.stringify(defectsList),
            accessoriesJson: JSON.stringify(item.accessories ?? []),
            isUrgent: item.isUrgent ? 1 : 0,
            status: 'RECEIVED',
            remark: item.remark?.trim() || null,
            createdAt: now
          })
          .returning()
          .get();

        // 若使用次卡抵扣，在事务内校验并扣减 1 次
        if (item.memberCardId) {
          const cardRow = txDb
            .select()
            .from(memberCard)
            .where(eq(memberCard.id, item.memberCardId))
            .get();
          if (!cardRow || cardRow.memberId !== dto.memberId) {
            throw new AppError(ERROR_CODES.MEMBER_003, '所选次卡不存在或不属于该会员');
          }
          if (cardRow.status !== 'active' || cardRow.remainingTimes <= 0) {
            throw new AppError(ERROR_CODES.MEMBER_003, `次卡「${cardRow.name}」剩余次数不足或已失效`);
          }
          if (cardRow.expiresAt && cardRow.expiresAt < today) {
            throw new AppError(ERROR_CODES.MEMBER_003, `次卡「${cardRow.name}」已过期（有效期至 ${cardRow.expiresAt}）`);
          }
          const rules = parseJsonArray<CardApplicableRule>(cardRow.applicableRulesJson);
          if (
            rules.length > 0 &&
            !rules.some(
              (r) => r.categoryId === item.categoryId && (!r.serviceTypeId || r.serviceTypeId === item.serviceTypeId)
            )
          ) {
            throw new AppError(ERROR_CODES.MEMBER_003, `次卡「${cardRow.name}」不适用于「${cat.name}-${srv.name}」`);
          }

          const remainingAfter = cardRow.remainingTimes - 1;
          txDb
            .update(memberCard)
            .set({
              remainingTimes: remainingAfter,
              status: remainingAfter === 0 ? 'used_up' : 'active'
            })
            .where(eq(memberCard.id, cardRow.id))
            .run();

          txDb
            .insert(memberCardLog)
            .values({
              memberCardId: cardRow.id,
              orderId: insertedOrder.id,
              orderItemId: insertedItem.id,
              timesChange: -1,
              remainingAfter,
              staffId: ctx.staffId,
              remark: `订单 ${orderNo} 衣物 ${itemNo} 次卡抵扣`,
              createdAt: now
            })
            .run();
        }

        // 写入衣物初始状态日志
        txDb
          .insert(orderItemStatusLog)
          .values({
            orderItemId: insertedItem.id,
            fromStatus: null,
            toStatus: 'RECEIVED',
            staffId: ctx.staffId,
            remark: '门店收衣建单',
            createdAt: now
          })
          .run();

        // 写入衣物照片
        for (const relPath of item.photoPaths ?? []) {
          txDb
            .insert(orderItemPhoto)
            .values({
              orderItemId: insertedItem.id,
              filePath: relPath,
              createdAt: now
            })
            .run();
        }
      }

      // 扣减积分抵现
      if (dto.memberId && pricing.pointsDeductAmount > 0) {
        const pointsNeeded = Math.ceil((pricing.pointsDeductAmount * settings.pointsPerYuanRedeem) / 100);
        if (pointsNeeded > 0) {
          changePointsInTx(txDb, {
            memberId: dto.memberId,
            type: 'redeem',
            pointsChange: -pointsNeeded,
            orderId: insertedOrder.id,
            staffId: ctx.staffId,
            remark: `订单 ${orderNo} 积分抵现`
          });
        }
      }

      // 写入支付流水（支持会员余额支付与混合支付，自动绑定当班 shiftId）
      const openShiftId = shiftService.getOpenShiftIdInTx(txDb, ctx.staffId);
      for (const p of validPayments) {
        let balancePrincipal = 0;
        let balanceGift = 0;

        if (p.payMethod === 'balance') {
          if (!dto.memberId) {
            throw new AppError(ERROR_CODES.MEMBER_001, '散客订单不能使用会员余额支付');
          }
          const latestMember = txDb.select().from(member).where(eq(member.id, dto.memberId)).get();
          if (!latestMember) {
            throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');
          }
          if (p.amount > latestMember.principalBalance + latestMember.giftBalance) {
            throw new AppError(ERROR_CODES.MEMBER_002, '会员余额不足，请使用混合支付或先充值');
          }
          const split = allocateDeduction(
            p.amount,
            latestMember.principalBalance,
            latestMember.giftBalance,
            settings.balanceDeductOrder
          );
          balancePrincipal = split.principal;
          balanceGift = split.gift;

          ledgerService.changeBalanceInTx(txDb, {
            memberId: dto.memberId,
            type: 'consume',
            principalChange: -split.principal,
            giftChange: -split.gift,
            orderId: insertedOrder.id,
            staffId: ctx.staffId,
            remark: `订单 ${orderNo} 余额消费`
          });
        }

        txDb
          .insert(payment)
          .values({
            orderId: insertedOrder.id,
            bizType: 'order',
            payMethod: p.payMethod,
            amount: p.amount,
            direction: 'in',
            balancePrincipal,
            balanceGift,
            staffId: ctx.staffId,
            shiftId: openShiftId,
            remark: '收衣开单收款',
            createdAt: now
          })
          .run();
      }

      // 更新会员消费统计、消费得积分及等级自动升级
      if (dto.memberId) {
        const mNow = txDb.select().from(member).where(eq(member.id, dto.memberId)).get();
        if (mNow) {
          txDb
            .update(member)
            .set({
              totalConsume: mNow.totalConsume + totalPaid,
              visitCount: mNow.visitCount + 1,
              lastVisitAt: now,
              updatedAt: now
            })
            .where(eq(member.id, dto.memberId))
            .run();

          if (settings.pointsEnabled && settings.pointsPerYuan > 0 && totalPaid >= 100) {
            const earnPoints = Math.floor(totalPaid / 100) * settings.pointsPerYuan;
            if (earnPoints > 0) {
              changePointsInTx(txDb, {
                memberId: dto.memberId,
                type: 'earn',
                pointsChange: earnPoints,
                orderId: insertedOrder.id,
                staffId: ctx.staffId,
                remark: `订单 ${orderNo} 消费得积分`
              });
            }
          }

          checkAndUpgradeLevelInTx(txDb, dto.memberId);
        }
      }

      // 删除对应挂单
      if (dto.heldOrderId) {
        txDb.delete(heldOrder).where(eq(heldOrder.id, dto.heldOrderId)).run();
      }

      return insertedOrder.id;
    });

    const detail = this.detail({ id: createdOrderId });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'ORDER_CREATE',
      targetType: 'order',
      targetId: detail.orderNo,
      after: {
        orderNo: detail.orderNo,
        totalCount: detail.totalCount,
        payableAmount: detail.payableAmount,
        paidAmount: detail.paidAmount
      },
      remark: `收衣开单 ${detail.orderNo}（${detail.totalCount} 件）`
    });

    return detail;
  },

  list(query: OrderQuery): PageResult<OrderSummaryVO> {
    const db = getDb();
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (query.keyword?.trim()) {
      const kw = `%${query.keyword.trim()}%`;
      conditions.push(
        or(
          like(orders.orderNo, kw),
          like(orders.customerPhone, kw),
          like(orders.customerName, kw)
        )
      );
    }
    if (query.startDate) {
      conditions.push(gte(orders.createdAt, `${query.startDate} 00:00:00`));
    }
    if (query.endDate) {
      conditions.push(lte(orders.createdAt, `${query.endDate} 23:59:59`));
    }
    if (query.orderStatus) {
      conditions.push(eq(orders.orderStatus, query.orderStatus));
    }
    if (query.payStatus) {
      conditions.push(eq(orders.payStatus, query.payStatus));
    }
    if (query.staffId) {
      conditions.push(eq(orders.staffId, query.staffId));
    }
    if (query.isUrgent !== undefined) {
      conditions.push(eq(orders.isUrgent, query.isUrgent ? 1 : 0));
    }
    if (query.payMethod) {
      const matchedOrderIds = db
        .select({ orderId: payment.orderId })
        .from(payment)
        .where(and(eq(payment.payMethod, query.payMethod), eq(payment.direction, 'in')))
        .all()
        .map((r) => r.orderId)
        .filter((id): id is number => id !== null);
      if (matchedOrderIds.length === 0) {
        return { items: [], total: 0, page, pageSize };
      }
      conditions.push(inArray(orders.id, Array.from(new Set(matchedOrderIds))));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const totalRow = db
      .select({ count: sql<number>`count(*)` })
      .from(orders)
      .where(whereClause)
      .get();

    const rows = db
      .select()
      .from(orders)
      .where(whereClause)
      .orderBy(desc(orders.id))
      .limit(pageSize)
      .offset(offset)
      .all();

    const staffRows = db.select({ id: staff.id, name: staff.name }).from(staff).all();
    const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

    return {
      items: rows.map((r) => ({
        id: r.id,
        orderNo: r.orderNo,
        memberId: r.memberId,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        totalCount: r.totalCount,
        originalAmount: r.originalAmount,
        payableAmount: r.payableAmount,
        paidAmount: r.paidAmount,
        refundedAmount: r.refundedAmount,
        payStatus: r.payStatus as PayStatus,
        orderStatus: r.orderStatus as OrderStatus,
        expectedPickupDate: r.expectedPickupDate,
        isUrgent: r.isUrgent === 1,
        staffId: r.staffId,
        staffName: staffMap.get(r.staffId) ?? '未知',
        remark: r.remark,
        createdAt: r.createdAt
      })),
      total: totalRow?.count ?? 0,
      page,
      pageSize
    };
  },

  detail(params: { id?: number; orderNo?: string }): OrderDetailVO {
    const db = getDb();
    const row = params.id
      ? db.select().from(orders).where(eq(orders.id, params.id)).get()
      : params.orderNo
        ? db.select().from(orders).where(eq(orders.orderNo, params.orderNo)).get()
        : undefined;

    if (!row) {
      throw new AppError(ERROR_CODES.ORDER_001, '订单不存在');
    }

    const staffRows = db.select({ id: staff.id, name: staff.name }).from(staff).all();
    const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

    const itemRows = db.select().from(orderItem).where(eq(orderItem.orderId, row.id)).all();
    const itemIds = itemRows.map((i) => i.id);
    const photoRows =
      itemIds.length > 0
        ? db
            .select()
            .from(orderItemPhoto)
            .where(inArray(orderItemPhoto.orderItemId, itemIds))
            .all()
        : [];
    const photoMap = new Map<number, string[]>();
    for (const p of photoRows) {
      const list = photoMap.get(p.orderItemId) ?? [];
      list.push(p.filePath);
      photoMap.set(p.orderItemId, list);
    }

    const paymentRows = db
      .select()
      .from(payment)
      .where(eq(payment.orderId, row.id))
      .orderBy(desc(payment.id))
      .all();

    const items: OrderItemVO[] = itemRows.map((it) => ({
      id: it.id,
      orderId: it.orderId,
      itemNo: it.itemNo,
      categoryId: it.categoryId,
      categoryName: it.categoryName,
      serviceTypeId: it.serviceTypeId,
      serviceTypeName: it.serviceTypeName,
      priceMode: it.priceMode as PriceMode,
      unitPrice: it.unitPrice,
      quantityX100: it.quantityX100,
      addons: parseJsonArray(it.addonsJson),
      addonAmount: it.addonAmount,
      originalAmount: it.originalAmount,
      finalAmount: it.finalAmount,
      memberCardId: it.memberCardId,
      color: it.color,
      brand: it.brand,
      defects: parseJsonArray<string>(it.defectsJson),
      accessories: parseJsonArray<ItemAccessoryInput>(it.accessoriesJson),
      photos: photoMap.get(it.id) ?? [],
      isUrgent: it.isUrgent === 1,
      status: it.status as ItemStatus,
      rackNo: it.rackNo,
      doneAt: it.doneAt,
      pickedUpAt: it.pickedUpAt,
      remark: it.remark,
      createdAt: it.createdAt
    }));

    const payments: PaymentRecordVO[] = paymentRows.map((p) => ({
      id: p.id,
      orderId: p.orderId,
      bizType: p.bizType,
      payMethod: p.payMethod as PayMethod,
      amount: p.amount,
      direction: p.direction === 'out' ? 'out' : 'in',
      balancePrincipal: p.balancePrincipal,
      balanceGift: p.balanceGift,
      staffId: p.staffId,
      staffName: staffMap.get(p.staffId) ?? '未知',
      remark: p.remark,
      createdAt: p.createdAt
    }));

    return {
      id: row.id,
      orderNo: row.orderNo,
      memberId: row.memberId,
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      totalCount: row.totalCount,
      originalAmount: row.originalAmount,
      memberDiscountAmount: row.memberDiscountAmount,
      orderDiscountAmount: row.orderDiscountAmount,
      roundOffAmount: row.roundOffAmount,
      cardDeductAmount: row.cardDeductAmount,
      pointsDeductAmount: row.pointsDeductAmount,
      payableAmount: row.payableAmount,
      paidAmount: row.paidAmount,
      refundedAmount: row.refundedAmount,
      payStatus: row.payStatus as PayStatus,
      orderStatus: row.orderStatus as OrderStatus,
      expectedPickupDate: row.expectedPickupDate,
      isUrgent: row.isUrgent === 1,
      staffId: row.staffId,
      staffName: staffMap.get(row.staffId) ?? '未知',
      remark: row.remark,
      createdAt: row.createdAt,
      voidedAt: row.voidedAt,
      voidReason: row.voidReason,
      items,
      payments
    };
  },

  // ==================== 挂单暂存 ====================

  listHeld(): HeldOrderVO[] {
    const db = getDb();
    const rows = db.select().from(heldOrder).orderBy(desc(heldOrder.id)).all();
    const staffRows = db.select({ id: staff.id, name: staff.name }).from(staff).all();
    const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

    return rows.map((r) => ({
      id: r.id,
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      itemCount: r.itemCount,
      dataJson: r.dataJson,
      staffId: r.staffId,
      staffName: staffMap.get(r.staffId) ?? '未知',
      createdAt: r.createdAt
    }));
  },

  saveHeld(dto: SaveHeldOrderDTO, staffId: number): HeldOrderVO {
    const db = getDb();
    const now = nowDateTime();
    const row = dto.id
      ? db
          .update(heldOrder)
          .set({
            customerName: dto.customerName,
            customerPhone: dto.customerPhone,
            itemCount: dto.itemCount,
            dataJson: dto.dataJson,
            createdAt: now
          })
          .where(eq(heldOrder.id, dto.id))
          .returning()
          .get()
      : db
          .insert(heldOrder)
          .values({
            customerName: dto.customerName,
            customerPhone: dto.customerPhone,
            itemCount: dto.itemCount,
            dataJson: dto.dataJson,
            staffId,
            createdAt: now
          })
          .returning()
          .get();

    const staffRow = db.select({ name: staff.name }).from(staff).where(eq(staff.id, row.staffId)).get();
    return {
      id: row.id,
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      itemCount: row.itemCount,
      dataJson: row.dataJson,
      staffId: row.staffId,
      staffName: staffRow?.name ?? '未知',
      createdAt: row.createdAt
    };
  },

  deleteHeld(id: number): void {
    const db = getDb();
    db.delete(heldOrder).where(eq(heldOrder.id, id)).run();
  },

  async exportOrdersExcel(query: OrderQuery, filePath: string): Promise<void> {
    const res = this.list({ ...query, page: 1, pageSize: 10000 });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('订单列表');
    ws.columns = [
      { header: '订单号', key: 'orderNo', width: 16 },
      { header: '顾客姓名', key: 'customerName', width: 12 },
      { header: '手机号', key: 'customerPhone', width: 14 },
      { header: '件数', key: 'totalCount', width: 8 },
      { header: '原价(元)', key: 'original', width: 12 },
      { header: '应收(元)', key: 'payable', width: 12 },
      { header: '实付(元)', key: 'paid', width: 12 },
      { header: '已退(元)', key: 'refunded', width: 12 },
      { header: '支付状态', key: 'payStatus', width: 10 },
      { header: '订单状态', key: 'orderStatus', width: 12 },
      { header: '收银员', key: 'staffName', width: 10 },
      { header: '开单时间', key: 'createdAt', width: 20 }
    ];
    ws.getRow(1).font = { bold: true };
    for (const o of res.items) {
      ws.addRow({
        orderNo: o.orderNo,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        totalCount: o.totalCount,
        original: Number((o.originalAmount / 100).toFixed(2)),
        payable: Number((o.payableAmount / 100).toFixed(2)),
        paid: Number((o.paidAmount / 100).toFixed(2)),
        refunded: Number((o.refundedAmount / 100).toFixed(2)),
        payStatus: o.payStatus,
        orderStatus: o.orderStatus,
        staffName: o.staffName,
        createdAt: o.createdAt
      });
    }
    await wb.xlsx.writeFile(filePath);
  }
};
