import { desc, eq } from 'drizzle-orm';
import { getDb, transaction } from '@main/db';
import { consumable, consumableLog } from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { assertFen } from '@shared/money';
import type {
  ConsumableStockChangeDTO,
  ConsumableVO,
  SaveConsumableDTO
} from '@shared/report';
import { operationLogService } from './operationLog.service';

export const consumableService = {
  list(): ConsumableVO[] {
    const db = getDb();
    const rows = db.select().from(consumable).orderBy(desc(consumable.id)).all();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      unit: r.unit,
      spec: r.spec,
      stock: r.stock,
      minStock: r.minStock,
      unitPriceFen: r.unitPriceFen,
      status: r.status === 'disabled' ? 'disabled' : 'active',
      isLowStock: r.status === 'active' && r.stock <= r.minStock,
      updatedAt: r.updatedAt
    }));
  },

  save(dto: SaveConsumableDTO, staffId: number): ConsumableVO {
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '耗材名称不能为空');
    assertFen(dto.unitPriceFen);
    const db = getDb();
    const now = nowDateTime();

    const row = dto.id
      ? db
          .update(consumable)
          .set({
            name,
            unit: dto.unit.trim() || '瓶',
            spec: dto.spec?.trim() || null,
            minStock: Math.max(0, Math.floor(dto.minStock)),
            unitPriceFen: dto.unitPriceFen,
            status: dto.status ?? 'active',
            updatedAt: now
          })
          .where(eq(consumable.id, dto.id))
          .returning()
          .get()
      : db
          .insert(consumable)
          .values({
            name,
            unit: dto.unit.trim() || '瓶',
            spec: dto.spec?.trim() || null,
            stock: 0,
            minStock: Math.max(0, Math.floor(dto.minStock)),
            unitPriceFen: dto.unitPriceFen,
            status: dto.status ?? 'active',
            updatedAt: now
          })
          .returning()
          .get();

    operationLogService.log({
      staffId,
      action: 'CONSUMABLE_SAVE',
      targetType: 'consumable',
      targetId: String(row.id),
      after: row,
      remark: `保存耗材档案：${row.name}`
    });

    return {
      id: row.id,
      name: row.name,
      unit: row.unit,
      spec: row.spec,
      stock: row.stock,
      minStock: row.minStock,
      unitPriceFen: row.unitPriceFen,
      status: row.status === 'disabled' ? 'disabled' : 'active',
      isLowStock: row.status === 'active' && row.stock <= row.minStock,
      updatedAt: row.updatedAt
    };
  },

  changeStock(dto: ConsumableStockChangeDTO, staffId: number): ConsumableVO {
    if (!Number.isInteger(dto.quantity) || dto.quantity <= 0) {
      throw new AppError(ERROR_CODES.SYS_002, '变动数量必须为正整数');
    }
    const now = nowDateTime();

    const updated = transaction((txDb) => {
      const row = txDb
        .select()
        .from(consumable)
        .where(eq(consumable.id, dto.consumableId))
        .get();
      if (!row) throw new AppError(ERROR_CODES.SYS_002, '耗材不存在');

      const delta = dto.type === 'in' ? dto.quantity : -dto.quantity;
      const nextStock = row.stock + delta;
      if (nextStock < 0) {
        throw new AppError(ERROR_CODES.SYS_002, `库存不足（当前库存 ${row.stock}${row.unit}）`);
      }

      const nextRow = txDb
        .update(consumable)
        .set({ stock: nextStock, updatedAt: now })
        .where(eq(consumable.id, row.id))
        .returning()
        .get();

      txDb
        .insert(consumableLog)
        .values({
          consumableId: row.id,
          type: dto.type,
          quantity: dto.quantity,
          stockAfter: nextStock,
          staffId,
          remark: dto.remark?.trim() || (dto.type === 'in' ? '耗材入库' : '耗材领用'),
          createdAt: now
        })
        .run();

      return nextRow;
    });

    return {
      id: updated.id,
      name: updated.name,
      unit: updated.unit,
      spec: updated.spec,
      stock: updated.stock,
      minStock: updated.minStock,
      unitPriceFen: updated.unitPriceFen,
      status: updated.status === 'disabled' ? 'disabled' : 'active',
      isLowStock: updated.status === 'active' && updated.stock <= updated.minStock,
      updatedAt: updated.updatedAt
    };
  }
};
