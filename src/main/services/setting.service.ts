import { eq } from 'drizzle-orm';
import { getDb, transaction } from '@main/db';
import { setting } from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import {
  getDefaultSettings,
  SETTING_DEFINITIONS,
  type AppSettings
} from '@shared/settings';
import { operationLogService } from './operationLog.service';

export const settingService = {
  getAll(): AppSettings {
    const db = getDb();
    const defaults = getDefaultSettings();
    const rows = db.select().from(setting).all();
    const result: Record<string, unknown> = { ...defaults };

    for (const row of rows) {
      if (row.key in SETTING_DEFINITIONS) {
        try {
          result[row.key] = JSON.parse(row.value);
        } catch {
          // 解析失败回退默认值
        }
      }
    }
    return result as unknown as AppSettings;
  },

  get<K extends keyof AppSettings>(key: K): AppSettings[K] {
    const db = getDb();
    const row = db.select().from(setting).where(eq(setting.key, key)).get();
    if (!row) {
      return SETTING_DEFINITIONS[key].defaultValue;
    }
    try {
      return JSON.parse(row.value) as AppSettings[K];
    } catch {
      return SETTING_DEFINITIONS[key].defaultValue;
    }
  },

  update(
    patch: Partial<AppSettings>,
    operator?: { staffId?: number | null; authorizerId?: number | null; skipLog?: boolean }
  ): AppSettings {
    const before = this.getAll();
    const now = nowDateTime();

    transaction((txDb) => {
      for (const [key, value] of Object.entries(patch)) {
        if (!(key in SETTING_DEFINITIONS) || value === undefined) continue;
        const serialized = JSON.stringify(value);
        txDb
          .insert(setting)
          .values({ key, value: serialized, updatedAt: now })
          .onConflictDoUpdate({
            target: setting.key,
            set: { value: serialized, updatedAt: now }
          })
          .run();
      }
    });

    const after = this.getAll();
    if (!operator?.skipLog) {
      operationLogService.log({
        staffId: operator?.staffId ?? null,
        authorizerId: operator?.authorizerId ?? null,
        action: 'SETTING_UPDATE',
        targetType: 'setting',
        before,
        after,
        remark: `修改系统设置：${Object.keys(patch).join(', ')}`
      });
    }
    return after;
  }
};
