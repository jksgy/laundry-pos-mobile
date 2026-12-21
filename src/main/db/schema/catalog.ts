import { sqliteTable, integer, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * 品类分组表（上衣/裤装/外套/羽绒服/皮衣皮草/西装礼服/鞋类/包类/家纺/窗帘地毯/其他）
 */
export const categoryGroup = sqliteTable('category_group', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  sort: integer('sort').notNull().default(0),
  status: text('status').notNull().default('active')
});

/**
 * 衣物品类表
 */
export const category = sqliteTable(
  'category',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    groupId: integer('group_id')
      .notNull()
      .references(() => categoryGroup.id),
    name: text('name').notNull(),
    pinyin: text('pinyin').notNull().default(''),
    icon: text('icon'),
    isCommon: integer('is_common').notNull().default(0),
    allowDiscount: integer('allow_discount').notNull().default(1),
    sort: integer('sort').notNull().default(0),
    status: text('status').notNull().default('active')
  },
  (table) => [
    index('idx_category_group').on(table.groupId, table.sort),
    index('idx_category_pinyin').on(table.pinyin)
  ]
);

/**
 * 服务类型表（干洗/水洗/熨烫/精洗/奢护/改衣）
 */
export const serviceType = sqliteTable('service_type', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  defaultDays: integer('default_days').notNull().default(3),
  allowDiscount: integer('allow_discount').notNull().default(1),
  sort: integer('sort').notNull().default(0),
  status: text('status').notNull().default('active')
});

/**
 * 价格矩阵表（品类 × 服务类型）
 */
export const price = sqliteTable(
  'price',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    categoryId: integer('category_id')
      .notNull()
      .references(() => category.id),
    serviceTypeId: integer('service_type_id')
      .notNull()
      .references(() => serviceType.id),
    priceMode: text('price_mode').notNull().default('piece'), // piece | sqm | kg | pair
    price: integer('price').notNull(), // 单位：分
    memberPrice: integer('member_price'), // 专属会员价（分，可选）
    status: text('status').notNull().default('active')
  },
  (table) => [uniqueIndex('uq_price_cat_srv').on(table.categoryId, table.serviceTypeId)]
);

/**
 * 附加服务表（加急/去渍/上浆/防水/消毒/手工洗）
 */
export const addonService = sqliteTable('addon_service', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  priceType: text('price_type').notNull().default('fixed'), // fixed(分) | percent(千分比)
  value: integer('value').notNull().default(0),
  isUrgent: integer('is_urgent').notNull().default(0),
  sort: integer('sort').notNull().default(0),
  status: text('status').notNull().default('active')
});

/**
 * 业务字典表（color / defect / accessory / expense_category）
 */
export const dictItem = sqliteTable(
  'dict_item',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    type: text('type').notNull(),
    name: text('name').notNull(),
    extra: text('extra'),
    sort: integer('sort').notNull().default(0),
    status: text('status').notNull().default('active')
  },
  (table) => [index('idx_dict_type').on(table.type, table.sort)]
);
