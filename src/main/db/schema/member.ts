import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';
import { staff } from './core';
import { orders, orderItem } from './order';

/**
 * 会员等级表
 */
export const memberLevel = sqliteTable('member_level', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  discountRate: integer('discount_rate').notNull().default(1000), // 千分比：900=9折
  minRecharge: integer('min_recharge').notNull().default(0), // 分
  minConsume: integer('min_consume').notNull().default(0), // 分
  sort: integer('sort').notNull().default(0)
});

/**
 * 会员档案表
 */
export const member = sqliteTable(
  'member',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    phone: text('phone').notNull().unique(),
    name: text('name').notNull(),
    pinyin: text('pinyin').notNull().default(''),
    gender: text('gender').notNull().default('unknown'), // male | female | unknown
    birthday: text('birthday'),
    address: text('address'),
    levelId: integer('level_id')
      .notNull()
      .references(() => memberLevel.id),
    principalBalance: integer('principal_balance').notNull().default(0), // 本金余额（分）
    giftBalance: integer('gift_balance').notNull().default(0), // 赠送余额（分）
    points: integer('points').notNull().default(0),
    totalRecharge: integer('total_recharge').notNull().default(0),
    totalConsume: integer('total_consume').notNull().default(0),
    visitCount: integer('visit_count').notNull().default(0),
    lastVisitAt: text('last_visit_at'),
    tagsJson: text('tags_json').notNull().default('[]'),
    remark: text('remark'),
    status: text('status').notNull().default('active'), // active | disabled | refunded
    createdBy: integer('created_by')
      .notNull()
      .references(() => staff.id),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    index('idx_member_pinyin').on(table.pinyin),
    index('idx_member_level').on(table.levelId),
    index('idx_member_last_visit').on(table.lastVisitAt),
    index('idx_member_birthday').on(table.birthday)
  ]
);

/**
 * 会员余额流水表（只允许 INSERT）
 */
export const memberBalanceLog = sqliteTable(
  'member_balance_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    memberId: integer('member_id')
      .notNull()
      .references(() => member.id),
    type: text('type').notNull(), // recharge | consume | refund | gift | adjust | card_refund | init_import | recharge_revoke
    principalChange: integer('principal_change').notNull().default(0),
    giftChange: integer('gift_change').notNull().default(0),
    principalBefore: integer('principal_before').notNull(),
    giftBefore: integer('gift_before').notNull(),
    principalAfter: integer('principal_after').notNull(),
    giftAfter: integer('gift_after').notNull(),
    orderId: integer('order_id').references(() => orders.id),
    rechargeId: integer('recharge_id'),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_bal_log_member').on(table.memberId, table.createdAt),
    index('idx_bal_log_order').on(table.orderId)
  ]
);

/**
 * 充值规则表
 */
export const rechargeRule = sqliteTable('recharge_rule', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  payAmount: integer('pay_amount').notNull(), // 分
  giftAmount: integer('gift_amount').notNull().default(0), // 分
  giftCardTemplateId: integer('gift_card_template_id'),
  upgradeLevelId: integer('upgrade_level_id').references(() => memberLevel.id),
  sort: integer('sort').notNull().default(0),
  status: text('status').notNull().default('active')
});

/**
 * 充值记录表
 */
export const rechargeRecord = sqliteTable(
  'recharge_record',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    memberId: integer('member_id')
      .notNull()
      .references(() => member.id),
    ruleId: integer('rule_id').references(() => rechargeRule.id),
    payAmount: integer('pay_amount').notNull(),
    giftAmount: integer('gift_amount').notNull().default(0),
    payMethod: text('pay_method').notNull(), // cash | wechat | alipay
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    status: text('status').notNull().default('completed'), // completed | revoked
    revokedAt: text('revoked_at'),
    revokeReason: text('revoke_reason'),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_recharge_member').on(table.memberId, table.createdAt)]
);

/**
 * 次卡模板表
 */
export const cardTemplate = sqliteTable('card_template', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  price: integer('price').notNull(), // 售价（分）
  totalTimes: integer('total_times').notNull(),
  validDays: integer('valid_days').notNull().default(365), // 0 表示永久有效
  applicableRulesJson: text('applicable_rules_json').notNull().default('[]'),
  status: text('status').notNull().default('active'),
  createdAt: text('created_at').notNull()
});

/**
 * 会员持有次卡表
 */
export const memberCard = sqliteTable(
  'member_card',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    memberId: integer('member_id')
      .notNull()
      .references(() => member.id),
    templateId: integer('template_id')
      .notNull()
      .references(() => cardTemplate.id),
    name: text('name').notNull(),
    applicableRulesJson: text('applicable_rules_json').notNull().default('[]'),
    totalTimes: integer('total_times').notNull(),
    remainingTimes: integer('remaining_times').notNull(),
    paidAmount: integer('paid_amount').notNull().default(0),
    expiresAt: text('expires_at'),
    status: text('status').notNull().default('active'), // active | used_up | expired | revoked
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_member_card_member').on(table.memberId, table.status)]
);

/**
 * 次卡使用流水表
 */
export const memberCardLog = sqliteTable(
  'member_card_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    memberCardId: integer('member_card_id')
      .notNull()
      .references(() => memberCard.id),
    orderId: integer('order_id').references(() => orders.id),
    orderItemId: integer('order_item_id').references(() => orderItem.id),
    timesChange: integer('times_change').notNull(),
    remainingAfter: integer('remaining_after').notNull(),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_card_log_card').on(table.memberCardId, table.createdAt)]
);

/**
 * 积分流水表
 */
export const pointsLog = sqliteTable(
  'points_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    memberId: integer('member_id')
      .notNull()
      .references(() => member.id),
    type: text('type').notNull(), // earn | redeem | refund | adjust
    pointsChange: integer('points_change').notNull(),
    pointsAfter: integer('points_after').notNull(),
    orderId: integer('order_id').references(() => orders.id),
    staffId: integer('staff_id')
      .notNull()
      .references(() => staff.id),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_points_member').on(table.memberId, table.createdAt)]
);
