import { and, desc, eq, gte, inArray, like, lte, or, sql } from 'drizzle-orm';
import { getDb, transaction } from '@main/db';
import {
  category,
  heldOrder,
  orderItem,
  orderItemPhoto,
  orderItemStatusLog,
  orders,
  payment,
  price,
  serviceType,
  staff
} from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import { AppError, ERROR_CODES, type PageResult } from '@shared/ipc';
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
import { orderNoService } from './orderNo.service';
import { operationLogService } from './operationLog.service';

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
    const catRows = db.select().from(category).all();
    const catMap = new Map(catRows.map((c) => [c.id, c]));
    const srvRows = db.select().from(serviceType).all();
    const srvMap = new Map(srvRows.map((s) => [s.id, s]));
    const priceRows = db.select().from(price).all();
    const priceMap = new Map(priceRows.map((p) => [`${p.categoryId}_${p.serviceTypeId}`, p]));

    // 后端重算计价
    const pricingInputs = dto.items.map((item) => {
      const cat = catMap.get(item.categoryId);
      const srv = srvMap.get(item.serviceTypeId);
      if (!cat || !srv) {
        throw new AppError(ERROR_CODES.SYS_002, '包含无效的品类或服务类型');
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
      isMember: false,
      memberDiscountPermille: 1000,
      orderDiscountFen: dto.orderDiscountFen ?? 0,
      orderDiscountPermille: dto.orderDiscountPermille ?? 1000,
      pointsDeductFen: dto.pointsDeductFen ?? 0,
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

      // 写入支付流水
      for (const p of validPayments) {
        txDb
          .insert(payment)
          .values({
            orderId: insertedOrder.id,
            bizType: 'order',
            payMethod: p.payMethod,
            amount: p.amount,
            direction: 'in',
            balancePrincipal: 0,
            balanceGift: 0,
            staffId: ctx.staffId,
            shiftId: null,
            remark: '收衣开单收款',
            createdAt: now
          })
          .run();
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
  }
};
