import { asc, eq, sql } from 'drizzle-orm';
import { getDb, transaction, type AppDatabase } from '@main/db';
import { orderItem, orders, rack } from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import { AppError, ERROR_CODES } from '@shared/ipc';
import type { GenerateRacksDTO, RackVO } from '@shared/ops';
import { operationLogService } from './operationLog.service';

function formatRackNo(rowCode: string, slotNo: number): string {
  return `${rowCode.toUpperCase()}-${String(slotNo).padStart(3, '0')}`;
}

/**
 * 首次启动自动初始化默认格架（A/B/C 3 排 × 每排 20 格 = 60 格，幂等）
 */
export function seedDefaultRacksIfNeeded(): { seeded: boolean; count: number } {
  const db = getDb();
  const existing = db.select({ count: sql<number>`count(*)` }).from(rack).get();
  if ((existing?.count ?? 0) > 0) {
    return { seeded: false, count: existing?.count ?? 0 };
  }

  const now = nowDateTime();
  const rows = ['A', 'B', 'C'];
  let count = 0;

  transaction((txDb) => {
    for (const rowCode of rows) {
      for (let slot = 1; slot <= 20; slot++) {
        txDb
          .insert(rack)
          .values({
            rackNo: formatRackNo(rowCode, slot),
            rowCode,
            slotNo: slot,
            status: 'free',
            orderItemId: null,
            updatedAt: now
          })
          .run();
        count += 1;
      }
    }
  });

  return { seeded: true, count };
}

export const rackService = {
  list(): RackVO[] {
    const db = getDb();
    const rackRows = db
      .select()
      .from(rack)
      .orderBy(asc(rack.rowCode), asc(rack.slotNo))
      .all();

    const itemRows = db
      .select({
        id: orderItem.id,
        itemNo: orderItem.itemNo,
        orderId: orderItem.orderId,
        categoryName: orderItem.categoryName,
        doneAt: orderItem.doneAt
      })
      .from(orderItem)
      .all();
    const itemMap = new Map(itemRows.map((i) => [i.id, i]));

    const orderRows = db
      .select({
        id: orders.id,
        orderNo: orders.orderNo,
        customerName: orders.customerName,
        customerPhone: orders.customerPhone
      })
      .from(orders)
      .all();
    const orderMap = new Map(orderRows.map((o) => [o.id, o]));

    return rackRows.map((r) => {
      const it = r.orderItemId ? itemMap.get(r.orderItemId) : undefined;
      const ord = it ? orderMap.get(it.orderId) : undefined;
      return {
        id: r.id,
        rackNo: r.rackNo,
        rowCode: r.rowCode,
        slotNo: r.slotNo,
        status: r.status as RackVO['status'],
        orderItemId: r.orderItemId,
        itemNo: it?.itemNo ?? null,
        orderNo: ord?.orderNo ?? null,
        categoryName: it?.categoryName ?? null,
        customerName: ord?.customerName ?? null,
        customerPhone: ord?.customerPhone ?? null,
        doneAt: it?.doneAt ?? null
      };
    });
  },

  generate(
    dto: GenerateRacksDTO,
    ctx: { staffId: number; authorizerId?: number | null }
  ): { created: number; total: number } {
    const cleanRows = Array.from(
      new Set(
        dto.rows
          .map((r) => r.trim().toUpperCase())
          .filter((r) => /^[A-Z0-9]{1,4}$/.test(r))
      )
    );
    if (cleanRows.length === 0) {
      throw new AppError(ERROR_CODES.SYS_002, '请至少输入一个有效排号（如 A、B、C）');
    }
    if (!Number.isInteger(dto.countPerRow) || dto.countPerRow < 1 || dto.countPerRow > 200) {
      throw new AppError(ERROR_CODES.SYS_002, '每排格架数量需在 1 ~ 200 之间');
    }

    const now = nowDateTime();
    let created = 0;

    transaction((txDb) => {
      const existingNos = new Set(
        txDb.select({ rackNo: rack.rackNo }).from(rack).all().map((r) => r.rackNo)
      );

      for (const rowCode of cleanRows) {
        for (let slot = 1; slot <= dto.countPerRow; slot++) {
          const rackNo = formatRackNo(rowCode, slot);
          if (existingNos.has(rackNo)) continue;
          txDb
            .insert(rack)
            .values({
              rackNo,
              rowCode,
              slotNo: slot,
              status: 'free',
              orderItemId: null,
              updatedAt: now
            })
            .run();
          existingNos.add(rackNo);
          created += 1;
        }
      }
    });

    const total = getDb().select({ count: sql<number>`count(*)` }).from(rack).get()?.count ?? 0;

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'RACK_GENERATE',
      targetType: 'rack',
      after: { rows: cleanRows, countPerRow: dto.countPerRow, created, total },
      remark: `批量生成格架：新增 ${created} 格（当前共 ${total} 格）`
    });

    return { created, total };
  },

  /**
   * 事务内智能推荐空闲格架：
   * 优先选择与同一订单已有衣物所在格架同一排且序号最相邻的空闲格架，其次取全局首个空闲格架
   */
  recommendFreeRackInTx(txDb: AppDatabase, orderId: number): string | null {
    const freeRacks = txDb
      .select()
      .from(rack)
      .where(eq(rack.status, 'free'))
      .orderBy(asc(rack.rowCode), asc(rack.slotNo))
      .all();

    if (freeRacks.length === 0) return null;

    // 查询同订单已占用格架
    const siblingItems = txDb
      .select({ rackNo: orderItem.rackNo })
      .from(orderItem)
      .where(eq(orderItem.orderId, orderId))
      .all()
      .map((i) => i.rackNo)
      .filter((rn): rn is string => Boolean(rn));

    if (siblingItems.length > 0) {
      const allRacks = txDb.select().from(rack).all();
      const rackByNo = new Map(allRacks.map((r) => [r.rackNo, r]));
      const siblingAnchors = siblingItems
        .map((no) => rackByNo.get(no))
        .filter((r): r is typeof rack.$inferSelect => Boolean(r));

      if (siblingAnchors.length > 0) {
        let bestRack: typeof rack.$inferSelect | null = null;
        let bestDist = Number.MAX_SAFE_INTEGER;

        for (const anchor of siblingAnchors) {
          for (const candidate of freeRacks) {
            if (candidate.rowCode !== anchor.rowCode) continue;
            const dist = Math.abs(candidate.slotNo - anchor.slotNo);
            if (dist < bestDist) {
              bestDist = dist;
              bestRack = candidate;
            }
          }
        }
        if (bestRack) return bestRack.rackNo;
      }
    }

    return freeRacks[0].rackNo;
  },

  /**
   * 事务内占用格架（若该衣物之前已占其他格架，先自动释放旧格架）
   */
  occupyRackInTx(txDb: AppDatabase, rackNo: string, orderItemId: number): void {
    const now = nowDateTime();
    const target = txDb.select().from(rack).where(eq(rack.rackNo, rackNo)).get();
    if (!target) {
      throw new AppError(ERROR_CODES.SYS_002, `格架 ${rackNo} 不存在`);
    }
    if (target.status === 'disabled') {
      throw new AppError(ERROR_CODES.SYS_002, `格架 ${rackNo} 已停用`);
    }
    if (target.status === 'occupied' && target.orderItemId !== orderItemId) {
      throw new AppError(ERROR_CODES.SYS_002, `格架 ${rackNo} 已被其他衣物占用`);
    }

    // 释放该衣物此前可能占用的旧格架
    txDb
      .update(rack)
      .set({ status: 'free', orderItemId: null, updatedAt: now })
      .where(eq(rack.orderItemId, orderItemId))
      .run();

    txDb
      .update(rack)
      .set({ status: 'occupied', orderItemId, updatedAt: now })
      .where(eq(rack.id, target.id))
      .run();
  },

  /**
   * 事务内释放指定衣物占用的格架
   */
  releaseRackByItemInTx(txDb: AppDatabase, orderItemId: number): void {
    txDb
      .update(rack)
      .set({ status: 'free', orderItemId: null, updatedAt: nowDateTime() })
      .where(eq(rack.orderItemId, orderItemId))
      .run();
  }
};
