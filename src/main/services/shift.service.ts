import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { getDb, transaction, type AppDatabase } from '@main/db';
import {
  expense,
  memberCardLog,
  orderItem,
  orders,
  payment,
  shift,
  staff
} from '@main/db/schema';
import { nowDateTime, todayDateStr } from '@main/utils/time';
import { AppError, ERROR_CODES, type PageResult } from '@shared/ipc';
import { assertFen, formatMoney } from '@shared/money';
import type {
  CloseShiftDTO,
  OpenShiftDTO,
  ShiftQuery,
  ShiftStatsVO,
  ShiftVO
} from '@shared/finance';
import { operationLogService } from './operationLog.service';

export const shiftService = {
  /**
   * 在事务内查询指定员工当前未结班次 ID（用于 payment / expense 自动归属班次）
   */
  getOpenShiftIdInTx(txDb: AppDatabase, staffId: number): number | null {
    const row = txDb
      .select({ id: shift.id })
      .from(shift)
      .where(and(eq(shift.staffId, staffId), eq(shift.status, 'open')))
      .orderBy(desc(shift.id))
      .get();
    return row?.id ?? null;
  },

  /**
   * 基于 payment.shift_id 精确汇总班次财务数据与应有现金公式：
   * 应有现金 = 备用金 + 现金收入 - 现金退款 - 现金支出
   */
  calculateStats(shiftRow: typeof shift.$inferSelect): ShiftStatsVO {
    const db = getDb();
    const endBoundary = shiftRow.endAt ?? nowDateTime();

    const payRows = db
      .select()
      .from(payment)
      .where(eq(payment.shiftId, shiftRow.id))
      .all();

    let orderIncomeCash = 0;
    let orderIncomeWechat = 0;
    let orderIncomeAlipay = 0;
    let orderIncomeBalance = 0;
    let rechargeCash = 0;
    let rechargeWechat = 0;
    let rechargeAlipay = 0;
    let cardSaleCash = 0;
    let cardSaleWechat = 0;
    let cardSaleAlipay = 0;
    let storageFeeTotal = 0;
    let storageFeeCash = 0;
    let refundCash = 0;
    let refundWechat = 0;
    let refundAlipay = 0;
    let refundBalance = 0;

    for (const p of payRows) {
      if (p.direction === 'in') {
        if (p.bizType === 'order') {
          if (p.payMethod === 'cash') orderIncomeCash += p.amount;
          else if (p.payMethod === 'wechat') orderIncomeWechat += p.amount;
          else if (p.payMethod === 'alipay') orderIncomeAlipay += p.amount;
          else if (p.payMethod === 'balance') orderIncomeBalance += p.amount;
        } else if (p.bizType === 'recharge') {
          if (p.payMethod === 'cash') rechargeCash += p.amount;
          else if (p.payMethod === 'wechat') rechargeWechat += p.amount;
          else if (p.payMethod === 'alipay') rechargeAlipay += p.amount;
        } else if (p.bizType === 'card_sale') {
          if (p.payMethod === 'cash') cardSaleCash += p.amount;
          else if (p.payMethod === 'wechat') cardSaleWechat += p.amount;
          else if (p.payMethod === 'alipay') cardSaleAlipay += p.amount;
        } else if (p.bizType === 'storage_fee') {
          storageFeeTotal += p.amount;
          if (p.payMethod === 'cash') storageFeeCash += p.amount;
        }
      } else {
        // direction === 'out'：所有退款与撤销（amount 按绝对值累记）
        const absAmt = Math.abs(p.amount);
        if (p.payMethod === 'cash') refundCash += absAmt;
        else if (p.payMethod === 'wechat') refundWechat += absAmt;
        else if (p.payMethod === 'alipay') refundAlipay += absAmt;
        else if (p.payMethod === 'balance') refundBalance += absAmt;
      }
    }

    // 支出汇总（归属本班次）
    const expRows = db
      .select()
      .from(expense)
      .where(eq(expense.shiftId, shiftRow.id))
      .all();
    let expenseCash = 0;
    let expenseOther = 0;
    for (const e of expRows) {
      if (e.payMethod === 'cash') expenseCash += e.amount;
      else expenseOther += e.amount;
    }

    // 当班收衣单数与件数
    const ordStats = db
      .select({
        cnt: sql<number>`count(*)`,
        items: sql<number>`coalesce(sum(${orders.totalCount}), 0)`
      })
      .from(orders)
      .where(
        and(
          eq(orders.staffId, shiftRow.staffId),
          gte(orders.createdAt, shiftRow.startAt),
          lte(orders.createdAt, endBoundary)
        )
      )
      .get();

    // 当班取衣件数
    const pickStats = db
      .select({ cnt: sql<number>`count(*)` })
      .from(orderItem)
      .where(
        and(
          eq(orderItem.pickupStaffId, shiftRow.staffId),
          gte(orderItem.pickedUpAt, shiftRow.startAt),
          lte(orderItem.pickedUpAt, endBoundary)
        )
      )
      .get();

    // 当班次卡抵扣次数
    const cardStats = db
      .select({ cnt: sql<number>`coalesce(sum(abs(${memberCardLog.timesChange})), 0)` })
      .from(memberCardLog)
      .where(
        and(
          eq(memberCardLog.staffId, shiftRow.staffId),
          sql`${memberCardLog.timesChange} < 0`,
          gte(memberCardLog.createdAt, shiftRow.startAt),
          lte(memberCardLog.createdAt, endBoundary)
        )
      )
      .get();

    const totalCashIn = orderIncomeCash + rechargeCash + cardSaleCash + storageFeeCash;
    const expectedCashFen = shiftRow.openingCashFen + totalCashIn - refundCash - expenseCash;

    return {
      orderCount: ordStats?.cnt ?? 0,
      receivedItemCount: ordStats?.items ?? 0,
      pickedItemCount: pickStats?.cnt ?? 0,
      orderIncomeCash,
      orderIncomeWechat,
      orderIncomeAlipay,
      orderIncomeBalance,
      rechargeCash,
      rechargeWechat,
      rechargeAlipay,
      cardSaleCash,
      cardSaleWechat,
      cardSaleAlipay,
      storageFeeTotal,
      refundCash,
      refundWechat,
      refundAlipay,
      refundBalance,
      expenseCash,
      expenseOther,
      cardDeductTimes: cardStats?.cnt ?? 0,
      totalCashIn,
      expectedCashFen
    };
  },

  mapShiftVO(row: typeof shift.$inferSelect, staffName: string): ShiftVO {
    const today = todayDateStr();
    const isCrossDay = row.status === 'open' && row.startAt.slice(0, 10) < today;
    let stats: ShiftStatsVO;
    if (row.status === 'closed' && row.summaryJson && row.summaryJson !== '{}') {
      try {
        stats = JSON.parse(row.summaryJson) as ShiftStatsVO;
      } catch {
        stats = this.calculateStats(row);
      }
    } else {
      stats = this.calculateStats(row);
    }

    return {
      id: row.id,
      staffId: row.staffId,
      staffName,
      startAt: row.startAt,
      endAt: row.endAt,
      openingCashFen: row.openingCashFen,
      expectedCashFen: row.status === 'closed' ? row.expectedCashFen : stats.expectedCashFen,
      actualCashFen: row.actualCashFen,
      cashDiffFen: row.cashDiffFen,
      diffReason: row.diffReason,
      status: row.status === 'closed' ? 'closed' : 'open',
      isCrossDay,
      stats
    };
  },

  getCurrent(staffId: number): ShiftVO | null {
    const db = getDb();
    const row = db
      .select()
      .from(shift)
      .where(and(eq(shift.staffId, staffId), eq(shift.status, 'open')))
      .orderBy(desc(shift.id))
      .get();
    if (!row) return null;
    const s = db.select({ name: staff.name }).from(staff).where(eq(staff.id, staffId)).get();
    return this.mapShiftVO(row, s?.name ?? '未知');
  },

  open(dto: OpenShiftDTO, staffId: number): ShiftVO {
    assertFen(dto.openingCashFen);
    if (dto.openingCashFen < 0) {
      throw new AppError(ERROR_CODES.SYS_002, '备用金不能为负数');
    }

    const existing = this.getCurrent(staffId);
    if (existing) {
      return existing;
    }

    const db = getDb();
    const now = nowDateTime();
    const inserted = db
      .insert(shift)
      .values({
        staffId,
        startAt: now,
        endAt: null,
        openingCashFen: dto.openingCashFen,
        expectedCashFen: dto.openingCashFen,
        actualCashFen: null,
        cashDiffFen: 0,
        diffReason: null,
        summaryJson: '{}',
        status: 'open'
      })
      .returning()
      .get();

    operationLogService.log({
      staffId,
      action: 'SHIFT_OPEN',
      targetType: 'shift',
      targetId: String(inserted.id),
      after: { openingCashFen: dto.openingCashFen },
      remark: `开班录入备用金 ${formatMoney(dto.openingCashFen)}`
    });

    const s = db.select({ name: staff.name }).from(staff).where(eq(staff.id, staffId)).get();
    return this.mapShiftVO(inserted, s?.name ?? '未知');
  },

  close(dto: CloseShiftDTO, staffId: number): ShiftVO {
    assertFen(dto.actualCashFen);
    if (dto.actualCashFen < 0) {
      throw new AppError(ERROR_CODES.SYS_002, '实点现金不能为负数');
    }

    const db = getDb();
    const row = db.select().from(shift).where(eq(shift.id, dto.shiftId)).get();
    if (!row) {
      throw new AppError(ERROR_CODES.SHIFT_001, '班次不存在');
    }
    if (row.status === 'closed') {
      throw new AppError(ERROR_CODES.SHIFT_002, '该班次已完成交班，请勿重复操作');
    }

    const now = nowDateTime();
    const stats = this.calculateStats({ ...row, endAt: now });
    const diffFen = dto.actualCashFen - stats.expectedCashFen;
    const reason = dto.diffReason?.trim() || null;

    if (diffFen !== 0 && !reason) {
      throw new AppError(
        ERROR_CODES.SYS_002,
        `实点现金与应有现金存在差额（${formatMoney(diffFen)}），必须填写差额说明`
      );
    }

    const updated = transaction((txDb) =>
      txDb
        .update(shift)
        .set({
          endAt: now,
          expectedCashFen: stats.expectedCashFen,
          actualCashFen: dto.actualCashFen,
          cashDiffFen: diffFen,
          diffReason: reason,
          summaryJson: JSON.stringify(stats),
          status: 'closed'
        })
        .where(eq(shift.id, row.id))
        .returning()
        .get()
    );

    operationLogService.log({
      staffId,
      action: 'SHIFT_CLOSE',
      targetType: 'shift',
      targetId: String(row.id),
      after: {
        openingCashFen: row.openingCashFen,
        expectedCashFen: stats.expectedCashFen,
        actualCashFen: dto.actualCashFen,
        cashDiffFen: diffFen,
        diffReason: reason
      },
      remark: `完成交班（应有现金 ${formatMoney(stats.expectedCashFen)}，实点 ${formatMoney(dto.actualCashFen)}，差额 ${formatMoney(diffFen)}）`
    });

    const s = db.select({ name: staff.name }).from(staff).where(eq(staff.id, row.staffId)).get();
    return this.mapShiftVO(updated, s?.name ?? '未知');
  },

  list(
    query: ShiftQuery,
    viewer: { staffId: number; isManager: boolean }
  ): PageResult<ShiftVO> {
    const db = getDb();
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (!viewer.isManager) {
      conditions.push(eq(shift.staffId, viewer.staffId));
    } else if (query.staffId) {
      conditions.push(eq(shift.staffId, query.staffId));
    }
    if (query.startDate) {
      conditions.push(gte(shift.startAt, `${query.startDate} 00:00:00`));
    }
    if (query.endDate) {
      conditions.push(lte(shift.startAt, `${query.endDate} 23:59:59`));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const total =
      db.select({ count: sql<number>`count(*)` }).from(shift).where(whereClause).get()?.count ?? 0;

    const rows = db
      .select()
      .from(shift)
      .where(whereClause)
      .orderBy(desc(shift.id))
      .limit(pageSize)
      .offset(offset)
      .all();

    const staffRows = db.select({ id: staff.id, name: staff.name }).from(staff).all();
    const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

    return {
      items: rows.map((r) => this.mapShiftVO(r, staffMap.get(r.staffId) ?? '未知')),
      total,
      page,
      pageSize
    };
  }
};
