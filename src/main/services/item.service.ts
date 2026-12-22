import { and, desc, eq, gte, inArray, like, lte, or, sql } from 'drizzle-orm';
import { getDb, transaction, type AppDatabase } from '@main/db';
import {
  expense,
  orderItem,
  orderItemPhoto,
  orderItemStatusLog,
  orders,
  staff
} from '@main/db/schema';
import { nowDateTime, todayDateStr } from '@main/utils/time';
import { AppError, ERROR_CODES, type PageResult } from '@shared/ipc';
import {
  canTransition,
  deriveOrderStatus,
  getTransitionErrorReason,
  ITEM_STATUS_LABELS
} from '@shared/itemStateMachine';
import { assertFen, formatMoney } from '@shared/money';
import type { ItemAccessoryInput, ItemStatus, OrderStatus, PayStatus } from '@shared/order';
import type {
  HomeReminderItemVO,
  HomeRemindersVO,
  ItemDetailVO,
  ItemListQuery,
  ItemListVO,
  RegisterExceptionDTO,
  RewashItemDTO,
  TransitionItemsDTO,
  TransitionResultItem
} from '@shared/ops';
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

function diffDaysFromToday(dateTimeStr: string | null | undefined, today: string): number {
  if (!dateTimeStr) return 0;
  const m1 = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateTimeStr);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(today);
  if (!m1 || !m2) return 0;
  const d1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const d2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.max(0, Math.floor((d2 - d1) / 86400_000));
}

/**
 * 事务内重算并更新订单状态
 */
export function syncOrderStatusInTx(txDb: AppDatabase, orderId: number): OrderStatus {
  const ord = txDb.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!ord) return 'in_progress';
  const items = txDb
    .select({ status: orderItem.status })
    .from(orderItem)
    .where(eq(orderItem.orderId, orderId))
    .all();

  const nextStatus = deriveOrderStatus(
    items.map((i) => ({ status: i.status as ItemStatus })),
    Boolean(ord.voidedAt)
  );
  if (nextStatus !== ord.orderStatus) {
    txDb
      .update(orders)
      .set({ orderStatus: nextStatus, updatedAt: nowDateTime() })
      .where(eq(orders.id, orderId))
      .run();
  }
  return nextStatus;
}

export const itemService = {
  list(query: ItemListQuery): PageResult<ItemListVO> {
    const db = getDb();
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const offset = (page - 1) * pageSize;
    const today = todayDateStr();

    const conditions = [];
    if (query.status) {
      conditions.push(eq(orderItem.status, query.status));
    }
    if (query.categoryId) {
      conditions.push(eq(orderItem.categoryId, query.categoryId));
    }
    if (query.startDate) {
      conditions.push(gte(orderItem.createdAt, `${query.startDate} 00:00:00`));
    }
    if (query.endDate) {
      conditions.push(lte(orderItem.createdAt, `${query.endDate} 23:59:59`));
    }
    if (query.keyword?.trim()) {
      const kw = `%${query.keyword.trim()}%`;
      conditions.push(
        or(
          like(orderItem.itemNo, kw),
          like(orderItem.rackNo, kw),
          like(orders.orderNo, kw),
          like(orders.customerName, kw),
          like(orders.customerPhone, kw)
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const allJoined = db
      .select({
        item: orderItem,
        orderNo: orders.orderNo,
        customerName: orders.customerName,
        customerPhone: orders.customerPhone,
        expectedPickupDate: orders.expectedPickupDate
      })
      .from(orderItem)
      .innerJoin(orders, eq(orderItem.orderId, orders.id))
      .where(whereClause)
      .orderBy(desc(orderItem.id))
      .all();

    let mapped: ItemListVO[] = allJoined.map((row) => ({
      id: row.item.id,
      orderId: row.item.orderId,
      orderNo: row.orderNo,
      itemNo: row.item.itemNo,
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      categoryId: row.item.categoryId,
      categoryName: row.item.categoryName,
      serviceTypeName: row.item.serviceTypeName,
      color: row.item.color,
      status: row.item.status as ItemStatus,
      rackNo: row.item.rackNo,
      isUrgent: row.item.isUrgent === 1,
      expectedPickupDate: row.expectedPickupDate,
      doneAt: row.item.doneAt,
      pickedUpAt: row.item.pickedUpAt,
      exceptionType: row.item.exceptionType,
      daysInShop: diffDaysFromToday(row.item.createdAt, today),
      daysSinceDone: diffDaysFromToday(row.item.doneAt, today),
      createdAt: row.item.createdAt
    }));

    if (query.overdueDays && query.overdueDays > 0) {
      mapped = mapped.filter(
        (it) => it.status === 'DONE' && it.daysSinceDone >= query.overdueDays!
      );
    }

    const total = mapped.length;
    const items = mapped.slice(offset, offset + pageSize);

    return { items, total, page, pageSize };
  },

  detail(params: { id?: number; itemNo?: string }): ItemDetailVO {
    const db = getDb();
    const row = params.id
      ? db.select().from(orderItem).where(eq(orderItem.id, params.id)).get()
      : params.itemNo
        ? db.select().from(orderItem).where(eq(orderItem.itemNo, params.itemNo.trim())).get()
        : undefined;

    if (!row) {
      throw new AppError(ERROR_CODES.ITEM_001, '未找到对应衣物记录');
    }

    const ord = db.select().from(orders).where(eq(orders.id, row.orderId)).get();
    if (!ord) {
      throw new AppError(ERROR_CODES.ORDER_001, '所属订单不存在');
    }

    const staffRows = db.select({ id: staff.id, name: staff.name }).from(staff).all();
    const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

    const photos = db
      .select({ filePath: orderItemPhoto.filePath })
      .from(orderItemPhoto)
      .where(eq(orderItemPhoto.orderItemId, row.id))
      .all()
      .map((p) => p.filePath);

    const logRows = db
      .select()
      .from(orderItemStatusLog)
      .where(eq(orderItemStatusLog.orderItemId, row.id))
      .orderBy(desc(orderItemStatusLog.id))
      .all();

    const today = todayDateStr();

    return {
      id: row.id,
      orderId: row.orderId,
      orderNo: ord.orderNo,
      itemNo: row.itemNo,
      customerName: ord.customerName,
      customerPhone: ord.customerPhone,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      serviceTypeName: row.serviceTypeName,
      color: row.color,
      brand: row.brand,
      status: row.status as ItemStatus,
      rackNo: row.rackNo,
      isUrgent: row.isUrgent === 1,
      expectedPickupDate: ord.expectedPickupDate,
      doneAt: row.doneAt,
      pickedUpAt: row.pickedUpAt,
      exceptionType: row.exceptionType,
      daysInShop: diffDaysFromToday(row.createdAt, today),
      daysSinceDone: diffDaysFromToday(row.doneAt, today),
      createdAt: row.createdAt,
      defects: parseJsonArray<string>(row.defectsJson),
      accessories: parseJsonArray<ItemAccessoryInput>(row.accessoriesJson),
      photos,
      remark: row.remark,
      finalAmount: row.finalAmount,
      orderStatus: ord.orderStatus as OrderStatus,
      payStatus: ord.payStatus as PayStatus,
      logs: logRows.map((l) => ({
        id: l.id,
        fromStatus: (l.fromStatus as ItemStatus | null) ?? null,
        toStatus: l.toStatus as ItemStatus,
        staffId: l.staffId,
        staffName: staffMap.get(l.staffId) ?? '未知',
        remark: l.remark,
        createdAt: l.createdAt
      }))
    };
  },

  /**
   * 批量/单件流转衣物状态（支持按 itemIds 或 itemNos 扫码流转）
   * - 严格校验状态机（不合法则该件失败并返回明确原因，不阻断批量扫码其他衣物）
   * - 设为 DONE 时自动推荐并占用相邻空闲格架（也可指定 rackNo）
   * - 设为 PICKED / VOIDED / REWASH 时自动释放格架
   */
  transition(dto: TransitionItemsDTO, ctx: OperatorCtx): TransitionResultItem[] {
    const db = getDb();
    const targets: Array<typeof orderItem.$inferSelect> = [];

    if (dto.itemIds && dto.itemIds.length > 0) {
      targets.push(...db.select().from(orderItem).where(inArray(orderItem.id, dto.itemIds)).all());
    } else if (dto.itemNos && dto.itemNos.length > 0) {
      const cleanNos = dto.itemNos.map((n) => n.trim()).filter(Boolean);
      const found = db.select().from(orderItem).where(inArray(orderItem.itemNo, cleanNos)).all();
      const mapByNo = new Map(found.map((f) => [f.itemNo, f]));
      for (const no of cleanNos) {
        const hit = mapByNo.get(no);
        if (hit) {
          targets.push(hit);
        } else {
          // 找不到衣物号时直接返回失败项
          return [
            {
              itemId: 0,
              itemNo: no,
              categoryName: '',
              customerName: '',
              ok: false,
              rackNo: null,
              message: `未找到衣物编号 ${no}`
            }
          ];
        }
      }
    }

    if (targets.length === 0) {
      throw new AppError(ERROR_CODES.ITEM_001, '未找到需要流转的衣物');
    }

    const orderIds = Array.from(new Set(targets.map((t) => t.orderId)));
    const ordRows = db
      .select({ id: orders.id, customerName: orders.customerName })
      .from(orders)
      .where(inArray(orders.id, orderIds))
      .all();
    const customerMap = new Map(ordRows.map((o) => [o.id, o.customerName]));

    const results: TransitionResultItem[] = [];
    const now = nowDateTime();

    for (const item of targets) {
      const fromStatus = item.status as ItemStatus;
      if (!canTransition(fromStatus, dto.toStatus)) {
        results.push({
          itemId: item.id,
          itemNo: item.itemNo,
          categoryName: item.categoryName,
          customerName: customerMap.get(item.orderId) ?? '',
          ok: false,
          rackNo: item.rackNo,
          message: getTransitionErrorReason(fromStatus, dto.toStatus)
        });
        continue;
      }

      try {
        let assignedRack: string | null = item.rackNo;

        transaction((txDb) => {
          const patch: Partial<typeof orderItem.$inferInsert> = {
            status: dto.toStatus
          };

          if (dto.toStatus === 'DONE') {
            patch.doneAt = now;
            const targetRack =
              dto.rackNo?.trim() ||
              item.rackNo ||
              rackService.recommendFreeRackInTx(txDb, item.orderId);
            if (targetRack) {
              rackService.occupyRackInTx(txDb, targetRack, item.id);
              patch.rackNo = targetRack;
              assignedRack = targetRack;
            }
          } else if (
            dto.toStatus === 'PICKED' ||
            dto.toStatus === 'VOIDED' ||
            dto.toStatus === 'REWASH'
          ) {
            rackService.releaseRackByItemInTx(txDb, item.id);
            patch.rackNo = null;
            assignedRack = null;
            if (dto.toStatus === 'PICKED') {
              patch.pickedUpAt = now;
              patch.pickupStaffId = ctx.staffId;
            }
          }

          txDb.update(orderItem).set(patch).where(eq(orderItem.id, item.id)).run();

          txDb
            .insert(orderItemStatusLog)
            .values({
              orderItemId: item.id,
              fromStatus,
              toStatus: dto.toStatus,
              staffId: ctx.staffId,
              remark:
                dto.remark?.trim() ||
                (dto.toStatus === 'DONE' && assignedRack
                  ? `洗完上架，分配格架 ${assignedRack}`
                  : `状态流转：${ITEM_STATUS_LABELS[fromStatus]} -> ${ITEM_STATUS_LABELS[dto.toStatus]}`),
              createdAt: now
            })
            .run();

          syncOrderStatusInTx(txDb, item.orderId);
        });

        results.push({
          itemId: item.id,
          itemNo: item.itemNo,
          categoryName: item.categoryName,
          customerName: customerMap.get(item.orderId) ?? '',
          ok: true,
          rackNo: assignedRack,
          message:
            dto.toStatus === 'DONE' && assignedRack
              ? `已完成，上架格架 ${assignedRack}`
              : `已更新为「${ITEM_STATUS_LABELS[dto.toStatus]}」`
        });
      } catch (err) {
        results.push({
          itemId: item.id,
          itemNo: item.itemNo,
          categoryName: item.categoryName,
          customerName: customerMap.get(item.orderId) ?? '',
          ok: false,
          rackNo: item.rackNo,
          message: (err as Error).message
        });
      }
    }

    return results;
  },

  /**
   * 修改单件衣物所在格架
   */
  assignRack(itemId: number, rackNo: string, ctx: OperatorCtx): ItemDetailVO {
    const cleanRackNo = rackNo.trim().toUpperCase();
    if (!cleanRackNo) {
      throw new AppError(ERROR_CODES.SYS_002, '格架号不能为空');
    }
    transaction((txDb) => {
      const it = txDb.select().from(orderItem).where(eq(orderItem.id, itemId)).get();
      if (!it) throw new AppError(ERROR_CODES.ITEM_001, '衣物不存在');
      rackService.occupyRackInTx(txDb, cleanRackNo, itemId);
      txDb.update(orderItem).set({ rackNo: cleanRackNo }).where(eq(orderItem.id, itemId)).run();
      txDb
        .insert(orderItemStatusLog)
        .values({
          orderItemId: itemId,
          fromStatus: it.status,
          toStatus: it.status,
          staffId: ctx.staffId,
          remark: `手动调整格架：${it.rackNo ?? '无'} -> ${cleanRackNo}`,
          createdAt: nowDateTime()
        })
        .run();
    });
    return this.detail({ id: itemId });
  },

  /**
   * 免费返洗登记（仅限 DONE 或取走不超过 rewashAllowedDays 天的 PICKED 衣物）
   */
  registerRewash(dto: RewashItemDTO, ctx: OperatorCtx): ItemDetailVO {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new AppError(ERROR_CODES.SYS_002, '登记返洗必须填写返洗原因');
    }
    const allowedDays = settingService.get('rewashAllowedDays');
    const now = nowDateTime();
    const today = todayDateStr();

    transaction((txDb) => {
      const it = txDb.select().from(orderItem).where(eq(orderItem.id, dto.itemId)).get();
      if (!it) throw new AppError(ERROR_CODES.ITEM_001, '衣物不存在');

      const fromStatus = it.status as ItemStatus;
      if (fromStatus !== 'DONE' && fromStatus !== 'PICKED') {
        throw new AppError(ERROR_CODES.ITEM_002, '仅「已完成」或「已取走」的衣物支持返洗登记');
      }

      if (fromStatus === 'PICKED' && it.pickedUpAt) {
        const passedDays = diffDaysFromToday(it.pickedUpAt, today);
        if (passedDays > allowedDays) {
          throw new AppError(
            ERROR_CODES.ITEM_002,
            `该衣物已取走 ${passedDays} 天，超过门店规定的 ${allowedDays} 天返洗期限`
          );
        }
      }

      rackService.releaseRackByItemInTx(txDb, it.id);
      txDb
        .update(orderItem)
        .set({ status: 'REWASH', rackNo: null })
        .where(eq(orderItem.id, it.id))
        .run();

      txDb
        .insert(orderItemStatusLog)
        .values({
          orderItemId: it.id,
          fromStatus,
          toStatus: 'REWASH',
          staffId: ctx.staffId,
          remark: `免费返洗登记：${reason}`,
          createdAt: now
        })
        .run();

      syncOrderStatusInTx(txDb, it.orderId);
    });

    operationLogService.log({
      staffId: ctx.staffId,
      action: 'ITEM_REWASH',
      targetType: 'order_item',
      targetId: String(dto.itemId),
      after: { reason },
      remark: `登记衣物返洗：${reason}`
    });

    return this.detail({ id: dto.itemId });
  },

  /**
   * 异常登记（丢失/损坏/无法清洗）+ 赔付自动记入支出表（需 ORDER_VOID 权限或店长授权）
   */
  registerException(dto: RegisterExceptionDTO, ctx: OperatorCtx): ItemDetailVO {
    const desc = dto.description.trim();
    if (!desc) {
      throw new AppError(ERROR_CODES.SYS_002, '请填写异常情况说明');
    }
    assertFen(dto.compensationFen);
    if (dto.compensationFen < 0) {
      throw new AppError(ERROR_CODES.SYS_002, '赔付金额不能为负数');
    }

    const typeLabels: Record<RegisterExceptionDTO['exceptionType'], string> = {
      lost: '衣物丢失',
      damaged: '衣物损坏',
      unwashable: '无法清洗'
    };
    const now = nowDateTime();

    transaction((txDb) => {
      const it = txDb.select().from(orderItem).where(eq(orderItem.id, dto.itemId)).get();
      if (!it) throw new AppError(ERROR_CODES.ITEM_001, '衣物不存在');
      if (it.status === 'VOIDED') {
        throw new AppError(ERROR_CODES.ITEM_002, '已作废衣物不可登记异常');
      }

      rackService.releaseRackByItemInTx(txDb, it.id);

      txDb
        .update(orderItem)
        .set({
          status: 'EXCEPTION',
          exceptionType: dto.exceptionType,
          rackNo: null
        })
        .where(eq(orderItem.id, it.id))
        .run();

      txDb
        .insert(orderItemStatusLog)
        .values({
          orderItemId: it.id,
          fromStatus: it.status,
          toStatus: 'EXCEPTION',
          staffId: ctx.staffId,
          remark: `异常登记【${typeLabels[dto.exceptionType]}】：${desc}${
            dto.compensationFen > 0 ? `（赔付 ${formatMoney(dto.compensationFen)}）` : ''
          }`,
          createdAt: now
        })
        .run();

      if (dto.compensationFen > 0) {
        txDb
          .insert(expense)
          .values({
            category: '赔付支出',
            amount: dto.compensationFen,
            payMethod: dto.payMethod,
            occurredAt: now,
            orderId: it.orderId,
            orderItemId: it.id,
            staffId: ctx.staffId,
            shiftId: shiftService.getOpenShiftIdInTx(txDb, ctx.staffId),
            remark: `衣物 ${it.itemNo} ${typeLabels[dto.exceptionType]}赔付：${desc}`,
            createdAt: now
          })
          .run();
      }

      syncOrderStatusInTx(txDb, it.orderId);
    });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'ITEM_EXCEPTION',
      targetType: 'order_item',
      targetId: String(dto.itemId),
      after: {
        exceptionType: dto.exceptionType,
        description: desc,
        compensationFen: dto.compensationFen,
        payMethod: dto.payMethod
      },
      remark: `登记异常【${typeLabels[dto.exceptionType]}】，赔付 ${formatMoney(dto.compensationFen)}`
    });

    return this.detail({ id: dto.itemId });
  },

  /**
   * 首页待取与超期提醒统计
   */
  getHomeReminders(): HomeRemindersVO {
    const db = getDb();
    const today = todayDateStr();

    const rows = db
      .select({
        itemId: orderItem.id,
        itemNo: orderItem.itemNo,
        orderNo: orders.orderNo,
        customerName: orders.customerName,
        customerPhone: orders.customerPhone,
        categoryName: orderItem.categoryName,
        rackNo: orderItem.rackNo,
        status: orderItem.status,
        expectedPickupDate: orders.expectedPickupDate,
        doneAt: orderItem.doneAt
      })
      .from(orderItem)
      .innerJoin(orders, eq(orderItem.orderId, orders.id))
      .where(sql`${orderItem.status} NOT IN ('PICKED', 'VOIDED')`)
      .all();

    let readyCount = 0;
    const todayDueItems: HomeReminderItemVO[] = [];
    const overdue7Items: HomeReminderItemVO[] = [];
    const overdue30Items: HomeReminderItemVO[] = [];
    const overdue90Items: HomeReminderItemVO[] = [];

    for (const r of rows) {
      const overdueDays = r.status === 'DONE' ? diffDaysFromToday(r.doneAt, today) : 0;
      const vo: HomeReminderItemVO = {
        itemId: r.itemId,
        itemNo: r.itemNo,
        orderNo: r.orderNo,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        categoryName: r.categoryName,
        rackNo: r.rackNo,
        expectedPickupDate: r.expectedPickupDate,
        doneAt: r.doneAt,
        overdueDays
      };

      if (r.expectedPickupDate === today) {
        todayDueItems.push(vo);
      }
      if (r.status === 'DONE') {
        readyCount += 1;
        if (overdueDays >= 7) overdue7Items.push(vo);
        if (overdueDays >= 30) overdue30Items.push(vo);
        if (overdueDays >= 90) overdue90Items.push(vo);
      }
    }

    return {
      readyCount,
      todayDueCount: todayDueItems.length,
      overdue7Count: overdue7Items.length,
      overdue30Count: overdue30Items.length,
      overdue90Count: overdue90Items.length,
      todayDueItems,
      overdue7Items,
      overdue30Items,
      overdue90Items
    };
  }
};
