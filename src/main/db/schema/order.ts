import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';
import { staff } from './core';
import { category, serviceType } from './catalog';

/**
 * 订单表（物理表名 orders 规避 SQL 保留字）
 */
export const orders = sqliteTable(
  'orders',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderNo: text('order_no').notNull().unique(),
    memberId: integer('member_id'),
    customerName: text('customer_name').notNull().default(''),
    customerPhone: text('customer_phone').notNull().default(''),
    totalCount: integer('total_count').notNull().default(0),
    originalAmount: integer('original_amount').notNull().default(0),
    memberDiscountAmount: integer('member_discount_amount').notNull().default(0),
    orderDiscountAmount: integer('order_discount_amount').notNull().default(0),
    roundOffAmount: integer('round_off_amount').notNull().default(0),
    cardDeductAmount: integer('card_deduct_amount').notNull().default(0),
    pointsDeductAmount: integer('points_deduct_amount').notNull().default(0),
    payableAmount: integer('payable_amount').notNull().default(0),
    paidAmount: integer('paid_amount').notNull().default(0),
    refundedAmount: integer('refunded_amount').notNull().default(0),
    payStatus: text('pay_status').notNull().default('unpaid'), // unpaid | partial | paid | refunded
    orderStatus: text('order_status').notNull().default('in_progress'), // in_progress | partial_picked | completed | voided
    expectedPickupDate: text('expected_pickup_date').notNull(),
    isUrgent: integer('is_urgent').notNull().default(0),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    remark: text('remark'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    voidedAt: text('voided_at'),
    voidReason: text('void_reason')
  },
  (table) => [
    index('idx_orders_created').on(table.createdAt),
    index('idx_orders_member').on(table.memberId),
    index('idx_orders_phone').on(table.customerPhone),
    index('idx_orders_status').on(table.orderStatus, table.payStatus)
  ]
);

/**
 * 衣物明细表
 */
export const orderItem = sqliteTable(
  'order_item',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id),
    itemNo: text('item_no').notNull().unique(),
    categoryId: integer('category_id')
      .notNull()
      .references(() => category.id),
    categoryName: text('category_name').notNull(),
    serviceTypeId: integer('service_type_id')
      .notNull()
      .references(() => serviceType.id),
    serviceTypeName: text('service_type_name').notNull(),
    priceMode: text('price_mode').notNull().default('piece'),
    unitPrice: integer('unit_price').notNull(),
    quantityX100: integer('quantity_x100').notNull().default(100),
    addonsJson: text('addons_json').notNull().default('[]'),
    addonAmount: integer('addon_amount').notNull().default(0),
    originalAmount: integer('original_amount').notNull().default(0),
    finalAmount: integer('final_amount').notNull().default(0),
    memberCardId: integer('member_card_id'),
    color: text('color'),
    brand: text('brand'),
    defectsJson: text('defects_json').notNull().default('[]'),
    accessoriesJson: text('accessories_json').notNull().default('[]'),
    isUrgent: integer('is_urgent').notNull().default(0),
    status: text('status').notNull().default('RECEIVED'), // RECEIVED | WASHING | DONE | PICKED | REWASH | EXCEPTION | VOIDED
    rackNo: text('rack_no'),
    doneAt: text('done_at'),
    pickedUpAt: text('picked_up_at'),
    pickupStaffId: integer('pickup_staff_id').references(() => staff.id),
    exceptionType: text('exception_type'),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_item_order').on(table.orderId),
    index('idx_item_status').on(table.status),
    index('idx_item_rack').on(table.rackNo),
    index('idx_item_created').on(table.createdAt)
  ]
);

/**
 * 衣物照片表
 */
export const orderItemPhoto = sqliteTable(
  'order_item_photo',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderItemId: integer('order_item_id')
      .notNull()
      .references(() => orderItem.id),
    filePath: text('file_path').notNull(),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_photo_item').on(table.orderItemId)]
);

/**
 * 衣物状态流转日志
 */
export const orderItemStatusLog = sqliteTable(
  'order_item_status_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderItemId: integer('order_item_id')
      .notNull()
      .references(() => orderItem.id),
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_item_status_log').on(table.orderItemId, table.createdAt)]
);

/**
 * 支付/退款流水表（只增不改不删）
 */
export const payment = sqliteTable(
  'payment',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id').references(() => orders.id),
    rechargeId: integer('recharge_id'),
    memberCardId: integer('member_card_id'),
    bizType: text('biz_type').notNull(), // order | recharge | card_sale | storage_fee | order_refund | recharge_revoke | card_refund
    payMethod: text('pay_method').notNull(), // cash | wechat | alipay | balance
    amount: integer('amount').notNull(), // 分，收款为正，退款为负
    direction: text('direction').notNull(), // in | out
    balancePrincipal: integer('balance_principal').notNull().default(0),
    balanceGift: integer('balance_gift').notNull().default(0),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    shiftId: integer('shift_id'),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_payment_created').on(table.createdAt),
    index('idx_payment_shift').on(table.shiftId),
    index('idx_payment_order').on(table.orderId),
    index('idx_payment_biz_method').on(table.bizType, table.payMethod, table.createdAt)
  ]
);

/**
 * 挂单暂存表
 */
export const heldOrder = sqliteTable('held_order', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  customerName: text('customer_name').notNull().default(''),
  customerPhone: text('customer_phone').notNull().default(''),
  itemCount: integer('item_count').notNull().default(0),
  dataJson: text('data_json').notNull(),
  staffId: integer('staff_id')
    .notNull()
    .references(() => staff.id),
  createdAt: text('created_at').notNull()
});

/**
 * 每日单号计数器表
 */
export const dailyCounter = sqliteTable('daily_counter', {
  date: text('date').primaryKey(), // YYMMDD
  counter: integer('counter').notNull().default(0)
});
