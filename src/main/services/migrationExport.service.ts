import AdmZip from 'adm-zip';
import { existsSync, statSync } from 'fs';
import { getSqlite } from '@main/db';
import { getAppPaths } from '@main/paths';
import { nowDateTime } from '@main/utils/time';
import { operationLogService } from './operationLog.service';
import { settingService } from './setting.service';

const EXPORT_TABLES = [
  'staff',
  'setting',
  'category_group',
  'category',
  'service_type',
  'price',
  'addon_service',
  'dict_item',
  'member_level',
  'member',
  'member_balance_log',
  'recharge_rule',
  'recharge_record',
  'card_template',
  'member_card',
  'member_card_log',
  'points_log',
  'orders',
  'order_item',
  'order_item_photo',
  'order_item_status_log',
  'payment',
  'rack',
  'expense',
  'shift',
  'consumable',
  'consumable_log',
  'operation_log'
] as const;

export const migrationExportService = {
  /**
   * 导出迁移数据包（ZIP）：
   * - data.json：全表结构化 JSON（含 schemaVersion、exportedAt、shopInfo）
   * - manifest.json：各表行数清单
   * - photos/：衣物照片原图
   */
  exportPackage(
    destZipPath: string,
    staffId: number,
    photoDirOverride?: string
  ): { filePath: string; fileSize: number; tableCounts: Record<string, number> } {
    const sqlite = getSqlite();
    const settings = settingService.getAll();
    const exportedAt = nowDateTime();

    const tables: Record<string, unknown[]> = {};
    const tableCounts: Record<string, number> = {};

    for (const tableName of EXPORT_TABLES) {
      try {
        const rows = sqlite.prepare(`SELECT * FROM "${tableName}"`).all();
        tables[tableName] = rows;
        tableCounts[tableName] = rows.length;
      } catch {
        tables[tableName] = [];
        tableCounts[tableName] = 0;
      }
    }

    const payload = {
      schemaVersion: '1.0.0',
      exportedAt,
      shopInfo: {
        shopName: settings.shopName,
        shopPhone: settings.shopPhone,
        shopAddress: settings.shopAddress,
        roundOffRule: settings.roundOffRule,
        balanceDeductOrder: settings.balanceDeductOrder,
        cardRefundRule: settings.cardRefundRule
      },
      tables
    };

    const manifest = {
      schemaVersion: '1.0.0',
      exportedAt,
      tableCounts
    };

    const zip = new AdmZip();
    zip.addFile('data.json', Buffer.from(JSON.stringify(payload, null, 2), 'utf-8'));
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'));

    const photoDir = photoDirOverride ?? getAppPaths().photoDir;
    if (existsSync(photoDir)) {
      zip.addLocalFolder(photoDir, 'photos');
    }

    zip.writeZip(destZipPath);
    const fileSize = statSync(destZipPath).size;

    operationLogService.log({
      staffId,
      action: 'MIGRATION_EXPORT',
      targetType: 'system',
      after: { filePath: destZipPath, fileSize, tableCounts },
      remark: `导出迁移数据包（${(fileSize / 1024).toFixed(1)} KB）`
    });

    return { filePath: destZipPath, fileSize, tableCounts };
  }
};
