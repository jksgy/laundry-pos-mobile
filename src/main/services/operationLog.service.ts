import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { getDb } from '@main/db';
import { operationLog, staff } from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import type { OperationLogQuery, OperationLogVO, PageResult } from '@shared/ipc';

export interface LogOperationInput {
  staffId?: number | null;
  authorizerId?: number | null;
  action: string;
  targetType: string;
  targetId?: string | number | null;
  before?: unknown;
  after?: unknown;
  remark?: string | null;
}

/**
 * 操作日志服务（只增不改不删）
 */
export const operationLogService = {
  log(input: LogOperationInput): void {
    const db = getDb();
    db.insert(operationLog)
      .values({
        staffId: input.staffId ?? null,
        authorizerId: input.authorizerId ?? null,
        action: input.action,
        targetType: input.targetType,
        targetId:
          input.targetId !== undefined && input.targetId !== null ? String(input.targetId) : null,
        beforeJson: input.before !== undefined ? JSON.stringify(input.before) : null,
        afterJson: input.after !== undefined ? JSON.stringify(input.after) : null,
        remark: input.remark ?? null,
        createdAt: nowDateTime()
      })
      .run();
  },

  query(query: OperationLogQuery): PageResult<OperationLogVO> {
    const db = getDb();
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (query.staffId) {
      conditions.push(eq(operationLog.staffId, query.staffId));
    }
    if (query.action) {
      conditions.push(eq(operationLog.action, query.action));
    }
    if (query.targetId) {
      conditions.push(eq(operationLog.targetId, query.targetId));
    }
    if (query.startDate) {
      conditions.push(gte(operationLog.createdAt, `${query.startDate} 00:00:00`));
    }
    if (query.endDate) {
      conditions.push(lte(operationLog.createdAt, `${query.endDate} 23:59:59`));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const totalRow = db
      .select({ count: sql<number>`count(*)` })
      .from(operationLog)
      .where(whereClause)
      .get();

    const rows = db
      .select()
      .from(operationLog)
      .where(whereClause)
      .orderBy(desc(operationLog.id))
      .limit(pageSize)
      .offset(offset)
      .all();

    const staffRows = db.select({ id: staff.id, name: staff.name }).from(staff).all();
    const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

    const items: OperationLogVO[] = rows.map((row) => ({
      id: row.id,
      staffId: row.staffId,
      staffName: row.staffId ? (staffMap.get(row.staffId) ?? null) : null,
      authorizerId: row.authorizerId,
      authorizerName: row.authorizerId ? (staffMap.get(row.authorizerId) ?? null) : null,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      beforeJson: row.beforeJson,
      afterJson: row.afterJson,
      remark: row.remark,
      createdAt: row.createdAt
    }));

    return {
      items,
      total: totalRow?.count ?? 0,
      page,
      pageSize
    };
  }
};
