import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { getDb, transaction } from '@main/db';
import { expense, staff } from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { assertFen, formatMoney } from '@shared/money';
import type {
  CreateExpenseDTO,
  ExpenseListResultVO,
  ExpenseQuery,
  ExpenseVO
} from '@shared/finance';
import { operationLogService } from './operationLog.service';
import { shiftService } from './shift.service';

export const expenseService = {
  create(dto: CreateExpenseDTO, staffId: number): ExpenseVO {
    const category = dto.category.trim();
    if (!category) {
      throw new AppError(ERROR_CODES.SYS_002, '请选择或输入支出分类');
    }
    assertFen(dto.amount);
    if (dto.amount <= 0) {
      throw new AppError(ERROR_CODES.SYS_002, '支出金额必须大于 0');
    }

    const now = nowDateTime();
    const occurredAt = dto.occurredAt?.trim()
      ? dto.occurredAt.length === 10
        ? `${dto.occurredAt} 12:00:00`
        : dto.occurredAt
      : now;

    const inserted = transaction((txDb) => {
      const shiftId = shiftService.getOpenShiftIdInTx(txDb, staffId);
      return txDb
        .insert(expense)
        .values({
          category,
          amount: dto.amount,
          payMethod: dto.payMethod,
          occurredAt,
          orderId: null,
          orderItemId: null,
          staffId,
          shiftId,
          remark: dto.remark?.trim() || null,
          createdAt: now
        })
        .returning()
        .get();
    });

    operationLogService.log({
      staffId,
      action: 'EXPENSE_CREATE',
      targetType: 'expense',
      targetId: String(inserted.id),
      after: { category, amount: dto.amount, payMethod: dto.payMethod, remark: dto.remark },
      remark: `登记支出【${category}】${formatMoney(dto.amount)}`
    });

    const staffRow = getDb()
      .select({ name: staff.name })
      .from(staff)
      .where(eq(staff.id, staffId))
      .get();

    return {
      id: inserted.id,
      category: inserted.category,
      amount: inserted.amount,
      payMethod: inserted.payMethod as ExpenseVO['payMethod'],
      occurredAt: inserted.occurredAt,
      orderId: inserted.orderId,
      orderItemId: inserted.orderItemId,
      staffId: inserted.staffId,
      staffName: staffRow?.name ?? '未知',
      shiftId: inserted.shiftId,
      remark: inserted.remark,
      createdAt: inserted.createdAt
    };
  },

  list(query: ExpenseQuery): ExpenseListResultVO {
    const db = getDb();
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (query.category) conditions.push(eq(expense.category, query.category));
    if (query.payMethod) conditions.push(eq(expense.payMethod, query.payMethod));
    if (query.startDate) conditions.push(gte(expense.occurredAt, `${query.startDate} 00:00:00`));
    if (query.endDate) conditions.push(lte(expense.occurredAt, `${query.endDate} 23:59:59`));

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const total =
      db.select({ count: sql<number>`count(*)` }).from(expense).where(whereClause).get()?.count ??
      0;

    const allMatched = db.select().from(expense).where(whereClause).all();
    let totalAmountFen = 0;
    const catMap = new Map<string, { category: string; amountFen: number; count: number }>();
    for (const r of allMatched) {
      totalAmountFen += r.amount;
      const exist = catMap.get(r.category);
      if (exist) {
        exist.amountFen += r.amount;
        exist.count += 1;
      } else {
        catMap.set(r.category, { category: r.category, amountFen: r.amount, count: 1 });
      }
    }

    const rows = db
      .select()
      .from(expense)
      .where(whereClause)
      .orderBy(desc(expense.id))
      .limit(pageSize)
      .offset(offset)
      .all();

    const staffRows = db.select({ id: staff.id, name: staff.name }).from(staff).all();
    const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

    return {
      items: rows.map((r) => ({
        id: r.id,
        category: r.category,
        amount: r.amount,
        payMethod: r.payMethod as ExpenseVO['payMethod'],
        occurredAt: r.occurredAt,
        orderId: r.orderId,
        orderItemId: r.orderItemId,
        staffId: r.staffId,
        staffName: staffMap.get(r.staffId) ?? '未知',
        shiftId: r.shiftId,
        remark: r.remark,
        createdAt: r.createdAt
      })),
      total,
      page,
      pageSize,
      totalAmountFen,
      byCategory: Array.from(catMap.values()).sort((a, b) => b.amountFen - a.amountFen)
    };
  }
};
