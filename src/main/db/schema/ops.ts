import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';
import { staff } from './core';
import { orders, orderItem } from './order';

/**
 * 格架表
 */
export const rack = sqliteTable(
  'rack',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    rackNo: text('rack_no').notNull().unique(), // 如 A-001
    rowCode: text('row_code').notNull(), // 如 A
    slotNo: integer('slot_no').notNull(), // 排内序号
    status: text('status').notNull().default('free'), // free | occupied | disabled
    orderItemId: integer('order_item_id').references(() => orderItem.id),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    index('idx_rack_status').on(table.status),
    index('idx_rack_row_slot').on(table.rowCode, table.slotNo)
  ]
);

/**
 * 支出表（阶段 4 异常赔付记账，阶段 5 复用于日常支出管理）
 */
export const expense = sqliteTable(
  'expense',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    category: text('category').notNull(),
    amount: integer('amount').notNull(), // 分
    payMethod: text('pay_method').notNull().default('cash'), // cash | wechat | alipay | bank
    occurredAt: text('occurred_at').notNull(),
    orderId: integer('order_id').references(() => orders.id),
    orderItemId: integer('order_item_id').references(() => orderItem.id),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    shiftId: integer('shift_id'),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_expense_occurred').on(table.occurredAt),
    index('idx_expense_category').on(table.category)
  ]
);

/**
 * 交班记录表
 */
export const shift = sqliteTable(
  'shift',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    startAt: text('start_at').notNull(),
    endAt: text('end_at'),
    openingCashFen: integer('opening_cash_fen').notNull().default(0),
    expectedCashFen: integer('expected_cash_fen').notNull().default(0),
    actualCashFen: integer('actual_cash_fen'),
    cashDiffFen: integer('cash_diff_fen').notNull().default(0),
    diffReason: text('diff_reason'),
    summaryJson: text('summary_json').notNull().default('{}'),
    status: text('status').notNull().default('open') // open | closed
  },
  (table) => [
    index('idx_shift_staff_status').on(table.staffId, table.status),
    index('idx_shift_start').on(table.startAt)
  ]
);

/**
 * 耗材档案表（可选模块）
 */
export const consumable = sqliteTable('consumable', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  unit: text('unit').notNull().default('瓶'),
  spec: text('spec'),
  stock: integer('stock').notNull().default(0),
  minStock: integer('min_stock').notNull().default(5),
  unitPriceFen: integer('unit_price_fen').notNull().default(0),
  status: text('status').notNull().default('active'),
  updatedAt: text('updated_at').notNull()
});

/**
 * 耗材出入库流水表
 */
export const consumableLog = sqliteTable(
  'consumable_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    consumableId: integer('consumable_id')
      .notNull()
      .references(() => consumable.id),
    type: text('type').notNull(), // in | out
    quantity: integer('quantity').notNull(),
    stockAfter: integer('stock_after').notNull(),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_consumable_log_item').on(table.consumableId, table.createdAt)]
);
