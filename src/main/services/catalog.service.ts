import ExcelJS from 'exceljs';
import { and, asc, eq } from 'drizzle-orm';
import { readXlsxFirstSheetRows } from '@main/utils/xlsxReader';
import { getDb, transaction } from '@main/db';
import {
  addonService,
  category,
  categoryGroup,
  dictItem,
  price,
  serviceType
} from '@main/db/schema';
import { makePinyinInitials } from '@main/db/seed/defaultCatalog';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { fenToYuan, yuanToFen } from '@shared/money';
import type {
  AddonServiceVO,
  CategoryGroupVO,
  CategoryVO,
  DictItemVO,
  DictType,
  FullCatalogVO,
  PriceCellDTO,
  PriceImportErrorRow,
  PriceImportPreviewVO,
  PriceImportRow,
  SaveAddonDTO,
  SaveCategoryDTO,
  SaveDictItemDTO,
  SaveGroupDTO,
  SaveServiceTypeDTO,
  ServiceTypeVO
} from '@shared/catalog';
import type { PriceMode } from '@shared/pricing';
import { operationLogService } from './operationLog.service';

const VALID_PRICE_MODES: PriceMode[] = ['piece', 'sqm', 'kg', 'pair'];
const MODE_CN_MAP: Record<PriceMode, string> = {
  piece: '件',
  sqm: '平方米',
  kg: '公斤',
  pair: '双'
};
const CN_MODE_MAP: Record<string, PriceMode> = {
  件: 'piece',
  piece: 'piece',
  平方米: 'sqm',
  '㎡': 'sqm',
  sqm: 'sqm',
  公斤: 'kg',
  kg: 'kg',
  双: 'pair',
  pair: 'pair'
};

interface OperatorCtx {
  staffId?: number | null;
  authorizerId?: number | null;
}

export const catalogService = {
  getFull(includeDisabled = false): FullCatalogVO {
    const db = getDb();

    const groupRows = includeDisabled
      ? db.select().from(categoryGroup).orderBy(asc(categoryGroup.sort), asc(categoryGroup.id)).all()
      : db
          .select()
          .from(categoryGroup)
          .where(eq(categoryGroup.status, 'active'))
          .orderBy(asc(categoryGroup.sort), asc(categoryGroup.id))
          .all();

    const catRows = includeDisabled
      ? db.select().from(category).orderBy(asc(category.sort), asc(category.id)).all()
      : db
          .select()
          .from(category)
          .where(eq(category.status, 'active'))
          .orderBy(asc(category.sort), asc(category.id))
          .all();

    const srvRows = includeDisabled
      ? db.select().from(serviceType).orderBy(asc(serviceType.sort), asc(serviceType.id)).all()
      : db
          .select()
          .from(serviceType)
          .where(eq(serviceType.status, 'active'))
          .orderBy(asc(serviceType.sort), asc(serviceType.id))
          .all();

    const priceRows = includeDisabled
      ? db.select().from(price).all()
      : db.select().from(price).where(eq(price.status, 'active')).all();

    const addonRows = includeDisabled
      ? db.select().from(addonService).orderBy(asc(addonService.sort), asc(addonService.id)).all()
      : db
          .select()
          .from(addonService)
          .where(eq(addonService.status, 'active'))
          .orderBy(asc(addonService.sort), asc(addonService.id))
          .all();

    const dictRows = includeDisabled
      ? db.select().from(dictItem).orderBy(asc(dictItem.sort), asc(dictItem.id)).all()
      : db
          .select()
          .from(dictItem)
          .where(eq(dictItem.status, 'active'))
          .orderBy(asc(dictItem.sort), asc(dictItem.id))
          .all();

    return {
      groups: groupRows.map((g) => ({
        id: g.id,
        name: g.name,
        sort: g.sort,
        status: g.status === 'disabled' ? 'disabled' : 'active'
      })),
      categories: catRows.map((c) => ({
        id: c.id,
        groupId: c.groupId,
        name: c.name,
        pinyin: c.pinyin,
        icon: c.icon,
        isCommon: c.isCommon === 1,
        allowDiscount: c.allowDiscount === 1,
        sort: c.sort,
        status: c.status === 'disabled' ? 'disabled' : 'active'
      })),
      serviceTypes: srvRows.map((s) => ({
        id: s.id,
        name: s.name,
        defaultDays: s.defaultDays,
        allowDiscount: s.allowDiscount === 1,
        sort: s.sort,
        status: s.status === 'disabled' ? 'disabled' : 'active'
      })),
      prices: priceRows.map((p) => ({
        id: p.id,
        categoryId: p.categoryId,
        serviceTypeId: p.serviceTypeId,
        priceMode: VALID_PRICE_MODES.includes(p.priceMode as PriceMode)
          ? (p.priceMode as PriceMode)
          : 'piece',
        price: p.price,
        memberPrice: p.memberPrice,
        status: p.status === 'disabled' ? 'disabled' : 'active'
      })),
      addons: addonRows.map((a) => ({
        id: a.id,
        name: a.name,
        priceType: a.priceType === 'percent' ? 'percent' : 'fixed',
        value: a.value,
        isUrgent: a.isUrgent === 1,
        sort: a.sort,
        status: a.status === 'disabled' ? 'disabled' : 'active'
      })),
      dicts: dictRows.map((d) => ({
        id: d.id,
        type: d.type as DictType,
        name: d.name,
        extra: d.extra,
        sort: d.sort,
        status: d.status === 'disabled' ? 'disabled' : 'active'
      }))
    };
  },

  saveGroup(dto: SaveGroupDTO, op?: OperatorCtx): CategoryGroupVO {
    const db = getDb();
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '分组名称不能为空');

    const row = dto.id
      ? db
          .update(categoryGroup)
          .set({ name, sort: dto.sort ?? 0, status: dto.status ?? 'active' })
          .where(eq(categoryGroup.id, dto.id))
          .returning()
          .get()
      : db
          .insert(categoryGroup)
          .values({ name, sort: dto.sort ?? 99, status: dto.status ?? 'active' })
          .returning()
          .get();

    operationLogService.log({
      staffId: op?.staffId,
      authorizerId: op?.authorizerId,
      action: 'CATALOG_SAVE_GROUP',
      targetType: 'category_group',
      targetId: row.id,
      after: row,
      remark: `保存品类分组：${row.name}`
    });

    return {
      id: row.id,
      name: row.name,
      sort: row.sort,
      status: row.status === 'disabled' ? 'disabled' : 'active'
    };
  },

  saveCategory(dto: SaveCategoryDTO, op?: OperatorCtx): CategoryVO {
    const db = getDb();
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '品类名称不能为空');
    const pinyinStr = dto.pinyin?.trim() || makePinyinInitials(name);

    const row = dto.id
      ? db
          .update(category)
          .set({
            groupId: dto.groupId,
            name,
            pinyin: pinyinStr,
            icon: dto.icon ?? null,
            isCommon: dto.isCommon ? 1 : 0,
            allowDiscount: dto.allowDiscount === false ? 0 : 1,
            sort: dto.sort ?? 0,
            status: dto.status ?? 'active'
          })
          .where(eq(category.id, dto.id))
          .returning()
          .get()
      : db
          .insert(category)
          .values({
            groupId: dto.groupId,
            name,
            pinyin: pinyinStr,
            icon: dto.icon ?? null,
            isCommon: dto.isCommon ? 1 : 0,
            allowDiscount: dto.allowDiscount === false ? 0 : 1,
            sort: dto.sort ?? 99,
            status: dto.status ?? 'active'
          })
          .returning()
          .get();

    operationLogService.log({
      staffId: op?.staffId,
      authorizerId: op?.authorizerId,
      action: 'CATALOG_SAVE_CATEGORY',
      targetType: 'category',
      targetId: row.id,
      after: row,
      remark: `保存衣物品类：${row.name}`
    });

    return {
      id: row.id,
      groupId: row.groupId,
      name: row.name,
      pinyin: row.pinyin,
      icon: row.icon,
      isCommon: row.isCommon === 1,
      allowDiscount: row.allowDiscount === 1,
      sort: row.sort,
      status: row.status === 'disabled' ? 'disabled' : 'active'
    };
  },

  saveServiceType(dto: SaveServiceTypeDTO, op?: OperatorCtx): ServiceTypeVO {
    const db = getDb();
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '服务类型名称不能为空');

    const row = dto.id
      ? db
          .update(serviceType)
          .set({
            name,
            defaultDays: Math.max(0, dto.defaultDays),
            allowDiscount: dto.allowDiscount === false ? 0 : 1,
            sort: dto.sort ?? 0,
            status: dto.status ?? 'active'
          })
          .where(eq(serviceType.id, dto.id))
          .returning()
          .get()
      : db
          .insert(serviceType)
          .values({
            name,
            defaultDays: Math.max(0, dto.defaultDays),
            allowDiscount: dto.allowDiscount === false ? 0 : 1,
            sort: dto.sort ?? 99,
            status: dto.status ?? 'active'
          })
          .returning()
          .get();

    operationLogService.log({
      staffId: op?.staffId,
      authorizerId: op?.authorizerId,
      action: 'CATALOG_SAVE_SERVICE',
      targetType: 'service_type',
      targetId: row.id,
      after: row,
      remark: `保存服务类型：${row.name}`
    });

    return {
      id: row.id,
      name: row.name,
      defaultDays: row.defaultDays,
      allowDiscount: row.allowDiscount === 1,
      sort: row.sort,
      status: row.status === 'disabled' ? 'disabled' : 'active'
    };
  },

  batchSavePrices(items: PriceCellDTO[], op?: OperatorCtx): void {
    transaction((txDb) => {
      for (const cell of items) {
        const existing = txDb
          .select()
          .from(price)
          .where(
            and(
              eq(price.categoryId, cell.categoryId),
              eq(price.serviceTypeId, cell.serviceTypeId)
            )
          )
          .get();

        if (cell.price === null) {
          if (existing) {
            txDb
              .update(price)
              .set({ status: 'disabled' })
              .where(eq(price.id, existing.id))
              .run();
          }
          continue;
        }

        if (existing) {
          txDb
            .update(price)
            .set({
              priceMode: cell.priceMode,
              price: cell.price,
              memberPrice: cell.memberPrice ?? null,
              status: 'active'
            })
            .where(eq(price.id, existing.id))
            .run();
        } else {
          txDb
            .insert(price)
            .values({
              categoryId: cell.categoryId,
              serviceTypeId: cell.serviceTypeId,
              priceMode: cell.priceMode,
              price: cell.price,
              memberPrice: cell.memberPrice ?? null,
              status: 'active'
            })
            .run();
        }
      }
    });

    operationLogService.log({
      staffId: op?.staffId,
      authorizerId: op?.authorizerId,
      action: 'CATALOG_UPDATE_PRICES',
      targetType: 'price',
      after: { count: items.length },
      remark: `批量更新价格矩阵（${items.length} 项）`
    });
  },

  saveAddon(dto: SaveAddonDTO, op?: OperatorCtx): AddonServiceVO {
    const db = getDb();
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '附加服务名称不能为空');

    const row = dto.id
      ? db
          .update(addonService)
          .set({
            name,
            priceType: dto.priceType,
            value: dto.value,
            isUrgent: dto.isUrgent ? 1 : 0,
            sort: dto.sort ?? 0,
            status: dto.status ?? 'active'
          })
          .where(eq(addonService.id, dto.id))
          .returning()
          .get()
      : db
          .insert(addonService)
          .values({
            name,
            priceType: dto.priceType,
            value: dto.value,
            isUrgent: dto.isUrgent ? 1 : 0,
            sort: dto.sort ?? 99,
            status: dto.status ?? 'active'
          })
          .returning()
          .get();

    operationLogService.log({
      staffId: op?.staffId,
      authorizerId: op?.authorizerId,
      action: 'CATALOG_SAVE_ADDON',
      targetType: 'addon_service',
      targetId: row.id,
      after: row,
      remark: `保存附加服务：${row.name}`
    });

    return {
      id: row.id,
      name: row.name,
      priceType: row.priceType === 'percent' ? 'percent' : 'fixed',
      value: row.value,
      isUrgent: row.isUrgent === 1,
      sort: row.sort,
      status: row.status === 'disabled' ? 'disabled' : 'active'
    };
  },

  saveDictItem(dto: SaveDictItemDTO, op?: OperatorCtx): DictItemVO {
    const db = getDb();
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '字典名称不能为空');

    const row = dto.id
      ? db
          .update(dictItem)
          .set({
            type: dto.type,
            name,
            extra: dto.extra ?? null,
            sort: dto.sort ?? 0,
            status: dto.status ?? 'active'
          })
          .where(eq(dictItem.id, dto.id))
          .returning()
          .get()
      : db
          .insert(dictItem)
          .values({
            type: dto.type,
            name,
            extra: dto.extra ?? null,
            sort: dto.sort ?? 99,
            status: dto.status ?? 'active'
          })
          .returning()
          .get();

    operationLogService.log({
      staffId: op?.staffId,
      authorizerId: op?.authorizerId,
      action: 'CATALOG_SAVE_DICT',
      targetType: 'dict_item',
      targetId: row.id,
      after: row,
      remark: `保存字典项(${row.type})：${row.name}`
    });

    return {
      id: row.id,
      type: row.type as DictType,
      name: row.name,
      extra: row.extra,
      sort: row.sort,
      status: row.status === 'disabled' ? 'disabled' : 'active'
    };
  },

  /**
   * 导出价格表为 Excel
   */
  async exportPricesExcel(savePath: string, op?: OperatorCtx): Promise<void> {
    const full = this.getFull(false);
    const groupMap = new Map(full.groups.map((g) => [g.id, g.name]));
    const catMap = new Map(full.categories.map((c) => [c.id, c]));
    const srvMap = new Map(full.serviceTypes.map((s) => [s.id, s.name]));

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('价格表');
    sheet.columns = [
      { header: '品类分组', key: 'group', width: 14 },
      { header: '品类名称', key: 'category', width: 20 },
      { header: '服务类型', key: 'service', width: 12 },
      { header: '计价方式', key: 'mode', width: 12 },
      { header: '标准价(元)', key: 'price', width: 14 },
      { header: '会员价(元)', key: 'memberPrice', width: 14 }
    ];

    for (const p of full.prices) {
      const cat = catMap.get(p.categoryId);
      const srvName = srvMap.get(p.serviceTypeId);
      if (!cat || !srvName) continue;
      sheet.addRow({
        group: groupMap.get(cat.groupId) ?? '其他',
        category: cat.name,
        service: srvName,
        mode: MODE_CN_MAP[p.priceMode] ?? '件',
        price: fenToYuan(p.price),
        memberPrice: p.memberPrice !== null ? fenToYuan(p.memberPrice) : ''
      });
    }

    await workbook.xlsx.writeFile(savePath);
    operationLogService.log({
      staffId: op?.staffId,
      action: 'CATALOG_EXPORT_EXCEL',
      targetType: 'price',
      after: { savePath },
      remark: '导出商品价格表 Excel'
    });
  },

  /**
   * 预览 Excel 价格表导入差异
   */
  async previewPricesExcel(filePath: string): Promise<PriceImportPreviewVO> {
    let sheetRows: Array<{ rowNumber: number; values: string[] }>;
    try {
      sheetRows = readXlsxFirstSheetRows(filePath);
    } catch (err) {
      throw new AppError(
        ERROR_CODES.SYS_002,
        `读取 Excel 文件失败，请确认文件未损坏且为标准 .xlsx 格式：${(err as Error).message}`
      );
    }
    if (sheetRows.length === 0) {
      throw new AppError(ERROR_CODES.SYS_002, 'Excel 工作表为空');
    }

    const full = this.getFull(true);
    const catByName = new Map(full.categories.map((c) => [c.name, c]));
    const srvByName = new Map(full.serviceTypes.map((s) => [s.name, s]));
    const priceByKey = new Map(full.prices.map((p) => [`${p.categoryId}_${p.serviceTypeId}`, p]));

    const rows: PriceImportRow[] = [];
    const errors: PriceImportErrorRow[] = [];

    for (const { rowNumber, values } of sheetRows) {
      if (rowNumber === 1) continue; // 表头
      const groupName = (values[0] ?? '').trim() || '其他';
      const categoryName = (values[1] ?? '').trim();
      const serviceName = (values[2] ?? '').trim();
      const modeRaw = (values[3] ?? '件').trim() || '件';
      const priceRaw = (values[4] ?? '').trim();
      const memberPriceRaw = (values[5] ?? '').trim();

      if (!categoryName && !serviceName && !priceRaw) continue; // 空行跳过
      if (!categoryName || !serviceName) {
        errors.push({ rowNumber, reason: '品类名称或服务类型为空' });
        continue;
      }

      const priceMode = CN_MODE_MAP[modeRaw];
      if (!priceMode) {
        errors.push({ rowNumber, reason: `无效计价方式: ${modeRaw}` });
        continue;
      }

      let priceFen: number;
      try {
        priceFen = yuanToFen(priceRaw);
        if (priceFen < 0) throw new Error('neg');
      } catch {
        errors.push({ rowNumber, reason: `标准价格式错误: ${priceRaw}` });
        continue;
      }

      let memberPriceFen: number | null = null;
      if (memberPriceRaw) {
        try {
          memberPriceFen = yuanToFen(memberPriceRaw);
          if (memberPriceFen < 0) throw new Error('neg');
        } catch {
          errors.push({ rowNumber, reason: `会员价格式错误: ${memberPriceRaw}` });
          continue;
        }
      }

      const cat = catByName.get(categoryName);
      const srv = srvByName.get(serviceName);
      const existingPrice = cat && srv ? priceByKey.get(`${cat.id}_${srv.id}`) : undefined;

      let action: 'insert' | 'update' | 'unchanged' = 'insert';
      if (existingPrice && existingPrice.status === 'active') {
        if (
          existingPrice.price === priceFen &&
          existingPrice.priceMode === priceMode &&
          existingPrice.memberPrice === memberPriceFen
        ) {
          action = 'unchanged';
        } else {
          action = 'update';
        }
      }

      rows.push({
        rowNumber,
        groupName,
        categoryName,
        serviceName,
        priceMode,
        priceFen,
        memberPriceFen,
        action,
        oldPriceFen: existingPrice?.price
      });
    }

    return {
      insertCount: rows.filter((r) => r.action === 'insert').length,
      updateCount: rows.filter((r) => r.action === 'update').length,
      unchangedCount: rows.filter((r) => r.action === 'unchanged').length,
      errorCount: errors.length,
      rows,
      errors
    };
  },

  /**
   * 确认写入导入的价格行
   */
  confirmImportPrices(
    rows: PriceImportRow[],
    op?: OperatorCtx
  ): { inserted: number; updated: number } {
    let inserted = 0;
    let updated = 0;

    transaction((txDb) => {
      const groupRows = txDb.select().from(categoryGroup).all();
      const groupMap = new Map(groupRows.map((g) => [g.name, g.id]));
      const catRows = txDb.select().from(category).all();
      const catMap = new Map(catRows.map((c) => [c.name, c.id]));
      const srvRows = txDb.select().from(serviceType).all();
      const srvMap = new Map(srvRows.map((s) => [s.name, s.id]));

      for (const r of rows) {
        if (r.action === 'unchanged') continue;

        let groupId = groupMap.get(r.groupName);
        if (!groupId) {
          const created = txDb
            .insert(categoryGroup)
            .values({ name: r.groupName, sort: 99, status: 'active' })
            .returning()
            .get();
          groupId = created.id;
          groupMap.set(r.groupName, groupId);
        }

        let categoryId = catMap.get(r.categoryName);
        if (!categoryId) {
          const created = txDb
            .insert(category)
            .values({
              groupId,
              name: r.categoryName,
              pinyin: makePinyinInitials(r.categoryName),
              isCommon: 0,
              allowDiscount: 1,
              sort: 99,
              status: 'active'
            })
            .returning()
            .get();
          categoryId = created.id;
          catMap.set(r.categoryName, categoryId);
        }

        let serviceTypeId = srvMap.get(r.serviceName);
        if (!serviceTypeId) {
          const created = txDb
            .insert(serviceType)
            .values({ name: r.serviceName, defaultDays: 3, allowDiscount: 1, sort: 99, status: 'active' })
            .returning()
            .get();
          serviceTypeId = created.id;
          srvMap.set(r.serviceName, serviceTypeId);
        }

        const existing = txDb
          .select()
          .from(price)
          .where(and(eq(price.categoryId, categoryId), eq(price.serviceTypeId, serviceTypeId)))
          .get();

        if (existing) {
          txDb
            .update(price)
            .set({
              priceMode: r.priceMode,
              price: r.priceFen,
              memberPrice: r.memberPriceFen,
              status: 'active'
            })
            .where(eq(price.id, existing.id))
            .run();
          updated += 1;
        } else {
          txDb
            .insert(price)
            .values({
              categoryId,
              serviceTypeId,
              priceMode: r.priceMode,
              price: r.priceFen,
              memberPrice: r.memberPriceFen,
              status: 'active'
            })
            .run();
          inserted += 1;
        }
      }
    });

    operationLogService.log({
      staffId: op?.staffId,
      authorizerId: op?.authorizerId,
      action: 'CATALOG_IMPORT_EXCEL',
      targetType: 'price',
      after: { inserted, updated },
      remark: `导入价格表 Excel（新增 ${inserted}，修改 ${updated}）`
    });

    return { inserted, updated };
  }
};
