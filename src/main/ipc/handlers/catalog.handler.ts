import { dialog } from 'electron';
import dayjs from 'dayjs';
import { registerHandler } from '@main/ipc/registry';
import { catalogService } from '@main/services/catalog.service';
import { IPC_CHANNELS } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';
import type {
  PriceCellDTO,
  PriceImportRow,
  SaveAddonDTO,
  SaveCategoryDTO,
  SaveDictItemDTO,
  SaveGroupDTO,
  SaveServiceTypeDTO
} from '@shared/catalog';

export function registerCatalogHandlers(): void {
  registerHandler<{ includeDisabled?: boolean }, ReturnType<typeof catalogService.getFull>>(
    IPC_CHANNELS.CATALOG_GET_FULL,
    (payload) => catalogService.getFull(payload?.includeDisabled ?? false)
  );

  registerHandler<SaveGroupDTO, ReturnType<typeof catalogService.saveGroup>>(
    IPC_CHANNELS.CATALOG_SAVE_GROUP,
    (dto, ctx) =>
      catalogService.saveGroup(dto, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<SaveCategoryDTO, ReturnType<typeof catalogService.saveCategory>>(
    IPC_CHANNELS.CATALOG_SAVE_CATEGORY,
    (dto, ctx) =>
      catalogService.saveCategory(dto, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<SaveServiceTypeDTO, ReturnType<typeof catalogService.saveServiceType>>(
    IPC_CHANNELS.CATALOG_SAVE_SERVICE_TYPE,
    (dto, ctx) =>
      catalogService.saveServiceType(dto, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<{ items: PriceCellDTO[] }, void>(
    IPC_CHANNELS.CATALOG_BATCH_SAVE_PRICES,
    (payload, ctx) =>
      catalogService.batchSavePrices(payload.items, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<SaveAddonDTO, ReturnType<typeof catalogService.saveAddon>>(
    IPC_CHANNELS.CATALOG_SAVE_ADDON,
    (dto, ctx) =>
      catalogService.saveAddon(dto, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<SaveDictItemDTO, ReturnType<typeof catalogService.saveDictItem>>(
    IPC_CHANNELS.CATALOG_SAVE_DICT_ITEM,
    (dto, ctx) =>
      catalogService.saveDictItem(dto, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<void, { filePath: string } | null>(
    IPC_CHANNELS.CATALOG_EXPORT_PRICES_EXCEL,
    async (_payload, ctx) => {
      const res = await dialog.showSaveDialog({
        title: '导出商品价格表',
        defaultPath: `洗衣店价格表_${dayjs().format('YYYYMMDD')}.xlsx`,
        filters: [{ name: 'Excel 表格', extensions: ['xlsx'] }]
      });
      if (res.canceled || !res.filePath) return null;
      await catalogService.exportPricesExcel(res.filePath, { staffId: ctx.currentStaff?.id });
      return { filePath: res.filePath };
    },
    { permission: PERMISSIONS.DATA_EXPORT }
  );

  registerHandler<void, Awaited<ReturnType<typeof catalogService.previewPricesExcel>> | null>(
    IPC_CHANNELS.CATALOG_PREVIEW_PRICES_EXCEL,
    async () => {
      const res = await dialog.showOpenDialog({
        title: '选择要导入的价格表 Excel',
        properties: ['openFile'],
        filters: [{ name: 'Excel 表格', extensions: ['xlsx'] }]
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      return catalogService.previewPricesExcel(res.filePaths[0]);
    },
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<{ rows: PriceImportRow[] }, { inserted: number; updated: number }>(
    IPC_CHANNELS.CATALOG_CONFIRM_IMPORT_PRICES,
    (payload, ctx) =>
      catalogService.confirmImportPrices(payload.rows, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );
}
