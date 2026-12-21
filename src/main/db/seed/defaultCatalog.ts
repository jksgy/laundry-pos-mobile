import { eq } from 'drizzle-orm';
import { pinyin } from 'pinyin-pro';
import { getDb, transaction } from '@main/db';
import {
  addonService,
  category,
  categoryGroup,
  dictItem,
  price,
  serviceType,
  setting
} from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import type { PriceMode } from '@shared/pricing';

const SEED_VERSION_KEY = 'seed.catalogVersion';
const CURRENT_SEED_VERSION = '1.0.0';

interface SeedCategoryDef {
  group: string;
  name: string;
  common?: boolean;
  allowDiscount?: boolean;
  priceMode?: PriceMode;
  /** 服务名 -> 单价（元） */
  prices: Record<string, number>;
}

const DEFAULT_GROUPS = [
  '上衣',
  '裤装',
  '裙装',
  '外套',
  '羽绒服',
  '皮衣皮草',
  '西装礼服',
  '鞋类',
  '包类',
  '家纺',
  '窗帘地毯',
  '其他'
];

const DEFAULT_SERVICES = [
  { name: '干洗', defaultDays: 3, allowDiscount: 1, sort: 1 },
  { name: '水洗', defaultDays: 2, allowDiscount: 1, sort: 2 },
  { name: '熨烫', defaultDays: 1, allowDiscount: 1, sort: 3 },
  { name: '精洗', defaultDays: 5, allowDiscount: 1, sort: 4 },
  { name: '奢护', defaultDays: 7, allowDiscount: 0, sort: 5 },
  { name: '改衣', defaultDays: 3, allowDiscount: 0, sort: 6 }
];

const DEFAULT_ADDONS = [
  { name: '加急', priceType: 'percent', value: 500, isUrgent: 1, sort: 1 }, // +50%
  { name: '去渍', priceType: 'fixed', value: 1000, isUrgent: 0, sort: 2 }, // +10 元
  { name: '上浆', priceType: 'fixed', value: 500, isUrgent: 0, sort: 3 }, // +5 元
  { name: '防水', priceType: 'fixed', value: 1500, isUrgent: 0, sort: 4 }, // +15 元
  { name: '消毒', priceType: 'fixed', value: 500, isUrgent: 0, sort: 5 }, // +5 元
  { name: '手工洗', priceType: 'fixed', value: 1000, isUrgent: 0, sort: 6 } // +10 元
];

/**
 * 84 个洗衣店常见品类与参考价格表（单位：元，入库自动转分）
 */
const DEFAULT_CATEGORIES: SeedCategoryDef[] = [
  // 1. 上衣（10）
  { group: '上衣', name: '衬衫', common: true, prices: { 干洗: 15, 水洗: 10, 熨烫: 8, 精洗: 22 } },
  { group: '上衣', name: 'T恤', common: true, prices: { 干洗: 12, 水洗: 10, 熨烫: 6 } },
  { group: '上衣', name: 'POLO衫', prices: { 干洗: 15, 水洗: 12, 熨烫: 8 } },
  { group: '上衣', name: '卫衣', common: true, prices: { 干洗: 18, 水洗: 15, 熨烫: 8 } },
  { group: '上衣', name: '毛衣', common: true, prices: { 干洗: 20, 水洗: 18, 精洗: 28 } },
  { group: '上衣', name: '羊绒衫', prices: { 干洗: 30, 精洗: 42, 奢护: 60 } },
  { group: '上衣', name: '针织开衫', prices: { 干洗: 22, 水洗: 18, 精洗: 30 } },
  { group: '上衣', name: '马甲', prices: { 干洗: 16, 水洗: 14, 熨烫: 8 } },
  { group: '上衣', name: '真丝上衣', prices: { 干洗: 28, 精洗: 38, 熨烫: 15 } },
  { group: '上衣', name: '保暖内衣', prices: { 水洗: 10, 干洗: 14 } },

  // 2. 裤装（8）
  { group: '裤装', name: '西裤', common: true, prices: { 干洗: 15, 水洗: 12, 熨烫: 8, 精洗: 22 } },
  { group: '裤装', name: '休闲裤', common: true, prices: { 干洗: 15, 水洗: 12, 熨烫: 8 } },
  { group: '裤装', name: '牛仔裤', common: true, prices: { 干洗: 16, 水洗: 14, 熨烫: 8 } },
  { group: '裤装', name: '运动裤', prices: { 水洗: 12, 干洗: 15 } },
  { group: '裤装', name: '短裤', prices: { 水洗: 10, 干洗: 12, 熨烫: 6 } },
  { group: '裤装', name: '羊毛裤', prices: { 干洗: 20, 精洗: 28, 熨烫: 10 } },
  { group: '裤装', name: '灯芯绒裤', prices: { 干洗: 18, 水洗: 15 } },
  { group: '裤装', name: '羽绒裤', prices: { 干洗: 28, 水洗: 25, 精洗: 35 } },

  // 3. 裙装（7）
  { group: '裙装', name: '连衣裙', common: true, prices: { 干洗: 25, 水洗: 20, 熨烫: 12, 精洗: 35 } },
  { group: '裙装', name: '半身裙', prices: { 干洗: 18, 水洗: 15, 熨烫: 10 } },
  { group: '裙装', name: '百褶裙', prices: { 干洗: 22, 精洗: 30, 熨烫: 15 } },
  { group: '裙装', name: '真丝连衣裙', prices: { 干洗: 38, 精洗: 52, 奢护: 78 } },
  { group: '裙装', name: '毛呢裙', prices: { 干洗: 26, 精洗: 35 } },
  { group: '裙装', name: '旗袍', prices: { 干洗: 45, 精洗: 65, 熨烫: 20 } },
  { group: '裙装', name: '汉服套装', prices: { 干洗: 40, 精洗: 58, 水洗: 32 } },

  // 4. 外套（9）
  { group: '外套', name: '夹克', common: true, prices: { 干洗: 25, 水洗: 20, 精洗: 35 } },
  { group: '外套', name: '风衣', common: true, prices: { 干洗: 32, 水洗: 26, 熨烫: 15, 精洗: 45 } },
  { group: '外套', name: '大衣（短款）', common: true, prices: { 干洗: 35, 精洗: 48, 熨烫: 15 } },
  { group: '外套', name: '大衣（长款）', common: true, prices: { 干洗: 40, 精洗: 55, 熨烫: 18 } },
  { group: '外套', name: '羊绒大衣', prices: { 干洗: 55, 精洗: 78, 奢护: 110 } },
  { group: '外套', name: '冲锋衣', common: true, prices: { 干洗: 30, 水洗: 26, 精洗: 40 } },
  { group: '外套', name: '牛仔外套', prices: { 干洗: 22, 水洗: 18 } },
  { group: '外套', name: '棉服（短款）', prices: { 干洗: 28, 水洗: 24, 精洗: 38 } },
  { group: '外套', name: '棉服（长款）', prices: { 干洗: 36, 水洗: 30, 精洗: 48 } },

  // 5. 羽绒服（6）
  { group: '羽绒服', name: '羽绒服（短款）', common: true, prices: { 干洗: 35, 水洗: 30, 精洗: 48 } },
  { group: '羽绒服', name: '羽绒服（中长款）', common: true, prices: { 干洗: 40, 水洗: 35, 精洗: 55 } },
  { group: '羽绒服', name: '羽绒服（长款）', common: true, prices: { 干洗: 45, 水洗: 40, 精洗: 62 } },
  { group: '羽绒服', name: '轻薄羽绒服', prices: { 干洗: 28, 水洗: 24, 精洗: 38 } },
  { group: '羽绒服', name: '羽绒马甲', prices: { 干洗: 25, 水洗: 20 } },
  { group: '羽绒服', name: '高端品牌羽绒服', allowDiscount: false, prices: { 精洗: 88, 奢护: 138 } },

  // 6. 皮衣皮草（7）
  { group: '皮衣皮草', name: '光面皮衣（短款）', allowDiscount: false, prices: { 干洗: 120, 奢护: 180 } },
  { group: '皮衣皮草', name: '光面皮衣（长款）', allowDiscount: false, prices: { 干洗: 160, 奢护: 220 } },
  { group: '皮衣皮草', name: '磨砂皮衣', allowDiscount: false, prices: { 干洗: 150, 奢护: 210 } },
  { group: '皮衣皮草', name: '皮毛一体', allowDiscount: false, prices: { 干洗: 180, 奢护: 260 } },
  { group: '皮衣皮草', name: '貂皮大衣', allowDiscount: false, prices: { 干洗: 260, 奢护: 380 } },
  { group: '皮衣皮草', name: '仿皮衣/PU皮', prices: { 干洗: 45, 精洗: 60 } },
  { group: '皮衣皮草', name: '皮裤/皮裙', allowDiscount: false, prices: { 干洗: 90, 奢护: 130 } },

  // 7. 西装礼服（7）
  { group: '西装礼服', name: '西装上衣', common: true, prices: { 干洗: 25, 熨烫: 12, 精洗: 38 } },
  { group: '西装礼服', name: '西装套装（两件）', common: true, prices: { 干洗: 38, 熨烫: 18, 精洗: 55 } },
  { group: '西装礼服', name: '西装三件套', prices: { 干洗: 48, 熨烫: 22, 精洗: 68 } },
  { group: '西装礼服', name: '晚礼服', allowDiscount: false, prices: { 干洗: 68, 精洗: 98, 奢护: 150 } },
  { group: '西装礼服', name: '婚纱', allowDiscount: false, prices: { 精洗: 160, 奢护: 260 } },
  { group: '西装礼服', name: '中山装', prices: { 干洗: 30, 熨烫: 15, 精洗: 42 } },
  { group: '西装礼服', name: '领带', prices: { 干洗: 12, 熨烫: 6 } },

  // 8. 鞋类（8）
  { group: '鞋类', name: '运动鞋', common: true, priceMode: 'pair', prices: { 水洗: 25, 精洗: 38 } },
  { group: '鞋类', name: '帆布鞋', priceMode: 'pair', prices: { 水洗: 20, 精洗: 30 } },
  { group: '鞋类', name: '板鞋/小白鞋', common: true, priceMode: 'pair', prices: { 水洗: 25, 精洗: 38 } },
  { group: '鞋类', name: '皮鞋', priceMode: 'pair', prices: { 精洗: 40, 奢护: 68 } },
  { group: '鞋类', name: '雪地靴', priceMode: 'pair', prices: { 精洗: 48, 奢护: 78 } },
  { group: '鞋类', name: '短靴/马丁靴', priceMode: 'pair', prices: { 精洗: 45, 奢护: 72 } },
  { group: '鞋类', name: '长靴', priceMode: 'pair', prices: { 精洗: 58, 奢护: 95 } },
  { group: '鞋类', name: '奢品运动鞋', allowDiscount: false, priceMode: 'pair', prices: { 精洗: 68, 奢护: 128 } },

  // 9. 包类（6）
  { group: '包类', name: '帆布包/双肩包', prices: { 水洗: 25, 精洗: 38 } },
  { group: '包类', name: '普通皮包（小）', prices: { 精洗: 68, 奢护: 118 } },
  { group: '包类', name: '普通皮包（大）', prices: { 精洗: 88, 奢护: 148 } },
  { group: '包类', name: '奢品包护理（小）', allowDiscount: false, prices: { 奢护: 220 } },
  { group: '包类', name: '奢品包护理（大）', allowDiscount: false, prices: { 奢护: 298 } },
  { group: '包类', name: '行李箱清洁', prices: { 精洗: 45 } },

  // 10. 家纺（8）
  { group: '家纺', name: '床单', common: true, prices: { 水洗: 15, 干洗: 20, 熨烫: 10 } },
  { group: '家纺', name: '被罩', common: true, prices: { 水洗: 20, 干洗: 26, 熨烫: 12 } },
  { group: '家纺', name: '四件套', common: true, prices: { 水洗: 38, 干洗: 48 } },
  { group: '家纺', name: '枕套', prices: { 水洗: 6, 干洗: 8 } },
  { group: '家纺', name: '枕芯', prices: { 水洗: 20, 精洗: 28 } },
  { group: '家纺', name: '蚕丝被/羽绒被', prices: { 干洗: 58, 精洗: 78 } },
  { group: '家纺', name: '毛毯/空调被', prices: { 水洗: 28, 干洗: 35 } },
  { group: '家纺', name: '沙发套（单人位）', prices: { 水洗: 25, 干洗: 32 } },

  // 11. 窗帘地毯（4）
  { group: '窗帘地毯', name: '普通窗帘（按㎡）', common: true, priceMode: 'sqm', prices: { 水洗: 8, 干洗: 12 } },
  { group: '窗帘地毯', name: '窗纱（按㎡）', priceMode: 'sqm', prices: { 水洗: 6, 干洗: 10 } },
  { group: '窗帘地毯', name: '化纤地毯（按㎡）', priceMode: 'sqm', prices: { 水洗: 18, 干洗: 26 } },
  { group: '窗帘地毯', name: '羊毛地毯（按㎡）', priceMode: 'sqm', prices: { 干洗: 38, 精洗: 52 } },

  // 12. 其他（6）
  { group: '其他', name: '围巾', prices: { 干洗: 15, 水洗: 12, 精洗: 22 } },
  { group: '其他', name: '羊绒围巾', prices: { 干洗: 25, 精洗: 35 } },
  { group: '其他', name: '帽子', prices: { 水洗: 15, 干洗: 18 } },
  { group: '其他', name: '毛绒玩具（中）', prices: { 水洗: 20, 精洗: 30 } },
  { group: '其他', name: '汽车坐垫（套）', prices: { 水洗: 58, 干洗: 78 } },
  { group: '其他', name: '散件水洗（按公斤）', priceMode: 'kg', prices: { 水洗: 12 } }
];

const DEFAULT_COLORS = [
  { name: '黑色', extra: '#111827' },
  { name: '白色', extra: '#F9FAFB' },
  { name: '灰色', extra: '#6B7280' },
  { name: '米白', extra: '#F5F5DC' },
  { name: '卡其', extra: '#C3B091' },
  { name: '藏青', extra: '#1E3A8A' },
  { name: '浅蓝', extra: '#60A5FA' },
  { name: '红色', extra: '#DC2626' },
  { name: '酒红', extra: '#7F1D1D' },
  { name: '粉色', extra: '#F472B6' },
  { name: '黄色', extra: '#EAB308' },
  { name: '绿色', extra: '#16A34A' },
  { name: '军绿', extra: '#4D5D53' },
  { name: '棕色', extra: '#78350F' },
  { name: '紫色', extra: '#7E22CE' }
];

const DEFAULT_DEFECTS = [
  '污渍',
  '油渍',
  '血渍',
  '墨水渍',
  '发黄',
  '褪色',
  '串色',
  '破洞',
  '开线',
  '抽丝',
  '起球',
  '磨损',
  '缺扣',
  '拉链损坏',
  '霉斑',
  '烧烫痕',
  '缩水变形',
  '毛领脱落',
  '涂层老化',
  '饰品松动'
];

const DEFAULT_ACCESSORIES = [
  '腰带',
  '帽子',
  '毛领',
  '内胆',
  '胸针/徽章',
  '袖扣',
  '肩章',
  '挂件',
  '鞋带',
  '防尘袋'
];

const DEFAULT_EXPENSE_CATEGORIES = [
  '房租',
  '水电燃气',
  '洗涤耗材采购',
  '员工工资',
  '设备维修',
  '营销推广',
  '异常赔付',
  '其他杂项'
];

/**
 * 生成品类名称的拼音首字母（纯小写字母）
 */
export function makePinyinInitials(text: string): string {
  const raw = pinyin(text, { pattern: 'first', toneType: 'none', type: 'array' }).join('');
  return raw.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

/**
 * 初始化默认商品价格表与字典（仅在空库/未初始化时执行一次）
 */
export function seedDefaultCatalogIfNeeded(): { seeded: boolean; categoryCount: number } {
  const db = getDb();
  const existed = db.select().from(setting).where(eq(setting.key, SEED_VERSION_KEY)).get();
  if (existed) {
    return { seeded: false, categoryCount: 0 };
  }

  // 若已有品类数据也跳过，防止重复写入
  const existingCat = db.select().from(category).limit(1).get();
  if (existingCat) {
    return { seeded: false, categoryCount: 0 };
  }

  let insertedCategories = 0;

  transaction((txDb) => {
    // 1. 分组
    const groupMap = new Map<string, number>();
    DEFAULT_GROUPS.forEach((name, idx) => {
      const row = txDb
        .insert(categoryGroup)
        .values({ name, sort: idx + 1, status: 'active' })
        .returning()
        .get();
      groupMap.set(name, row.id);
    });

    // 2. 服务类型
    const serviceMap = new Map<string, number>();
    for (const srv of DEFAULT_SERVICES) {
      const row = txDb
        .insert(serviceType)
        .values({
          name: srv.name,
          defaultDays: srv.defaultDays,
          allowDiscount: srv.allowDiscount,
          sort: srv.sort,
          status: 'active'
        })
        .returning()
        .get();
      serviceMap.set(srv.name, row.id);
    }

    // 3. 附加服务
    for (const addon of DEFAULT_ADDONS) {
      txDb
        .insert(addonService)
        .values({
          name: addon.name,
          priceType: addon.priceType,
          value: addon.value,
          isUrgent: addon.isUrgent,
          sort: addon.sort,
          status: 'active'
        })
        .run();
    }

    // 4. 品类 + 价格矩阵
    DEFAULT_CATEGORIES.forEach((item, idx) => {
      const groupId = groupMap.get(item.group);
      if (!groupId) return;
      const catRow = txDb
        .insert(category)
        .values({
          groupId,
          name: item.name,
          pinyin: makePinyinInitials(item.name),
          isCommon: item.common ? 1 : 0,
          allowDiscount: item.allowDiscount === false ? 0 : 1,
          sort: idx + 1,
          status: 'active'
        })
        .returning()
        .get();
      insertedCategories += 1;

      for (const [srvName, yuan] of Object.entries(item.prices)) {
        const srvId = serviceMap.get(srvName);
        if (!srvId) continue;
        txDb
          .insert(price)
          .values({
            categoryId: catRow.id,
            serviceTypeId: srvId,
            priceMode: item.priceMode ?? 'piece',
            price: Math.round(yuan * 100),
            memberPrice: null,
            status: 'active'
          })
          .run();
      }
    });

    // 5. 字典项
    DEFAULT_COLORS.forEach((c, i) => {
      txDb
        .insert(dictItem)
        .values({ type: 'color', name: c.name, extra: c.extra, sort: i + 1, status: 'active' })
        .run();
    });
    DEFAULT_DEFECTS.forEach((name, i) => {
      txDb
        .insert(dictItem)
        .values({ type: 'defect', name, sort: i + 1, status: 'active' })
        .run();
    });
    DEFAULT_ACCESSORIES.forEach((name, i) => {
      txDb
        .insert(dictItem)
        .values({ type: 'accessory', name, sort: i + 1, status: 'active' })
        .run();
    });
    DEFAULT_EXPENSE_CATEGORIES.forEach((name, i) => {
      txDb
        .insert(dictItem)
        .values({ type: 'expense_category', name, sort: i + 1, status: 'active' })
        .run();
    });

    // 6. 记录 seed 版本
    txDb
      .insert(setting)
      .values({
        key: SEED_VERSION_KEY,
        value: JSON.stringify(CURRENT_SEED_VERSION),
        updatedAt: nowDateTime()
      })
      .run();
  });

  return { seeded: true, categoryCount: insertedCategories };
}
