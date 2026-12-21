import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  type AuthorizeDTO,
  type AuthorizeResultVO,
  type BackupListVO,
  type BackupRecordVO,
  type BootstrapStatusVO,
  type CreateStaffDTO,
  type InitSetupDTO,
  type LoginDTO,
  type OperationLogQuery,
  type OperationLogVO,
  type PageResult,
  type ResetPinDTO,
  type RestoreBackupDTO,
  type Result,
  type SessionStateVO,
  type StaffLoginCardVO,
  type StaffVO,
  type SystemInfoVO,
  type ToggleStaffStatusDTO,
  type UpdateSettingDTO,
  type UpdateStaffDTO
} from '@shared/ipc';
import type { AppSettings } from '@shared/settings';
import type {
  AddonServiceVO,
  CategoryGroupVO,
  CategoryVO,
  DictItemVO,
  FullCatalogVO,
  PriceCellDTO,
  PriceImportPreviewVO,
  PriceImportRow,
  SaveAddonDTO,
  SaveCategoryDTO,
  SaveDictItemDTO,
  SaveGroupDTO,
  SaveServiceTypeDTO,
  ServiceTypeVO
} from '@shared/catalog';
import type {
  CreateOrderDTO,
  HeldOrderVO,
  OrderDetailVO,
  OrderQuery,
  OrderSummaryVO,
  SaveHeldOrderDTO
} from '@shared/order';
import type { PrinterConfig, PrintJobVO, SystemPrinterInfo } from '@shared/printer';

function invoke<T>(channel: string, payload?: unknown): Promise<Result<T>> {
  return ipcRenderer.invoke(channel, payload) as Promise<Result<T>>;
}

export const api = {
  auth: {
    bootstrapStatus: (): Promise<Result<BootstrapStatusVO>> =>
      invoke(IPC_CHANNELS.AUTH_BOOTSTRAP_STATUS),
    initSetup: (dto: InitSetupDTO): Promise<Result<StaffVO>> =>
      invoke(IPC_CHANNELS.AUTH_INIT_SETUP, dto),
    loginList: (): Promise<Result<StaffLoginCardVO[]>> => invoke(IPC_CHANNELS.AUTH_LOGIN_LIST),
    login: (dto: LoginDTO): Promise<Result<StaffVO>> => invoke(IPC_CHANNELS.AUTH_LOGIN, dto),
    logout: (): Promise<Result<void>> => invoke(IPC_CHANNELS.AUTH_LOGOUT),
    lock: (): Promise<Result<void>> => invoke(IPC_CHANNELS.AUTH_LOCK),
    unlock: (pin: string): Promise<Result<void>> => invoke(IPC_CHANNELS.AUTH_UNLOCK, { pin }),
    current: (): Promise<Result<SessionStateVO>> => invoke(IPC_CHANNELS.AUTH_CURRENT),
    authorize: (dto: AuthorizeDTO): Promise<Result<AuthorizeResultVO>> =>
      invoke(IPC_CHANNELS.AUTH_AUTHORIZE, dto)
  },
  staff: {
    list: (includeDisabled = true): Promise<Result<StaffVO[]>> =>
      invoke(IPC_CHANNELS.STAFF_LIST, { includeDisabled }),
    create: (dto: CreateStaffDTO): Promise<Result<StaffVO>> =>
      invoke(IPC_CHANNELS.STAFF_CREATE, dto),
    update: (dto: UpdateStaffDTO): Promise<Result<StaffVO>> =>
      invoke(IPC_CHANNELS.STAFF_UPDATE, dto),
    resetPin: (dto: ResetPinDTO): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.STAFF_RESET_PIN, dto),
    toggleStatus: (dto: ToggleStaffStatusDTO): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.STAFF_TOGGLE_STATUS, dto)
  },
  setting: {
    getAll: (): Promise<Result<AppSettings>> => invoke(IPC_CHANNELS.SETTING_GET_ALL),
    update: (dto: UpdateSettingDTO): Promise<Result<AppSettings>> =>
      invoke(IPC_CHANNELS.SETTING_UPDATE, dto),
    getSystemInfo: (): Promise<Result<SystemInfoVO>> => invoke(IPC_CHANNELS.SETTING_GET_SYSTEM_INFO),
    openPath: (target: 'data' | 'logs' | 'backups' | 'photos'): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.SETTING_OPEN_PATH, { target }),
    pickDirectory: (): Promise<Result<string | null>> => invoke(IPC_CHANNELS.SETTING_PICK_DIRECTORY)
  },
  log: {
    query: (query: OperationLogQuery): Promise<Result<PageResult<OperationLogVO>>> =>
      invoke(IPC_CHANNELS.LOG_QUERY, query)
  },
  backup: {
    list: (): Promise<Result<BackupListVO>> => invoke(IPC_CHANNELS.BACKUP_LIST),
    now: (reason?: string): Promise<Result<BackupRecordVO>> =>
      invoke(IPC_CHANNELS.BACKUP_NOW, { reason }),
    exportZip: (): Promise<Result<{ filePath: string; fileSize: number } | null>> =>
      invoke(IPC_CHANNELS.BACKUP_EXPORT_ZIP),
    restore: (dto?: RestoreBackupDTO): Promise<Result<{ relaunching: boolean }>> =>
      invoke(IPC_CHANNELS.BACKUP_RESTORE, dto ?? {})
  },
  catalog: {
    getFull: (includeDisabled = false): Promise<Result<FullCatalogVO>> =>
      invoke(IPC_CHANNELS.CATALOG_GET_FULL, { includeDisabled }),
    saveGroup: (dto: SaveGroupDTO): Promise<Result<CategoryGroupVO>> =>
      invoke(IPC_CHANNELS.CATALOG_SAVE_GROUP, dto),
    saveCategory: (dto: SaveCategoryDTO): Promise<Result<CategoryVO>> =>
      invoke(IPC_CHANNELS.CATALOG_SAVE_CATEGORY, dto),
    saveServiceType: (dto: SaveServiceTypeDTO): Promise<Result<ServiceTypeVO>> =>
      invoke(IPC_CHANNELS.CATALOG_SAVE_SERVICE_TYPE, dto),
    batchSavePrices: (items: PriceCellDTO[]): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.CATALOG_BATCH_SAVE_PRICES, { items }),
    saveAddon: (dto: SaveAddonDTO): Promise<Result<AddonServiceVO>> =>
      invoke(IPC_CHANNELS.CATALOG_SAVE_ADDON, dto),
    saveDictItem: (dto: SaveDictItemDTO): Promise<Result<DictItemVO>> =>
      invoke(IPC_CHANNELS.CATALOG_SAVE_DICT_ITEM, dto),
    exportPricesExcel: (): Promise<Result<{ filePath: string } | null>> =>
      invoke(IPC_CHANNELS.CATALOG_EXPORT_PRICES_EXCEL),
    previewPricesExcel: (): Promise<Result<PriceImportPreviewVO | null>> =>
      invoke(IPC_CHANNELS.CATALOG_PREVIEW_PRICES_EXCEL),
    confirmImportPrices: (
      rows: PriceImportRow[]
    ): Promise<Result<{ inserted: number; updated: number }>> =>
      invoke(IPC_CHANNELS.CATALOG_CONFIRM_IMPORT_PRICES, { rows })
  },
  photo: {
    save: (dataUrl: string, tempKey: string, seq: number): Promise<Result<{ relativePath: string }>> =>
      invoke(IPC_CHANNELS.PHOTO_SAVE, { dataUrl, tempKey, seq }),
    readBase64: (relativePath: string): Promise<Result<{ dataUrl: string }>> =>
      invoke(IPC_CHANNELS.PHOTO_READ_BASE64, { relativePath })
  },
  held: {
    list: (): Promise<Result<HeldOrderVO[]>> => invoke(IPC_CHANNELS.HELD_LIST),
    save: (dto: SaveHeldOrderDTO): Promise<Result<HeldOrderVO>> =>
      invoke(IPC_CHANNELS.HELD_SAVE, dto),
    delete: (id: number): Promise<Result<void>> => invoke(IPC_CHANNELS.HELD_DELETE, { id })
  },
  order: {
    create: (dto: CreateOrderDTO): Promise<Result<{ order: OrderDetailVO; printQueued: boolean }>> =>
      invoke(IPC_CHANNELS.ORDER_CREATE, dto),
    list: (query: OrderQuery): Promise<Result<PageResult<OrderSummaryVO>>> =>
      invoke(IPC_CHANNELS.ORDER_LIST, query),
    detail: (params: { id?: number; orderNo?: string }): Promise<Result<OrderDetailVO>> =>
      invoke(IPC_CHANNELS.ORDER_DETAIL, params)
  },
  printer: {
    list: (): Promise<Result<SystemPrinterInfo[]>> => invoke(IPC_CHANNELS.PRINTER_LIST),
    getConfig: (): Promise<Result<PrinterConfig>> => invoke(IPC_CHANNELS.PRINTER_GET_CONFIG),
    saveConfig: (patch: Partial<PrinterConfig>): Promise<Result<PrinterConfig>> =>
      invoke(IPC_CHANNELS.PRINTER_SAVE_CONFIG, patch),
    printReceipt: (
      orderId: number,
      isReprint = true
    ): Promise<Result<{ printed: boolean; jobId?: string }>> =>
      invoke(IPC_CHANNELS.PRINTER_PRINT_RECEIPT, { orderId, isReprint }),
    printLabels: (
      orderId: number,
      itemIds?: number[],
      isReprint = true
    ): Promise<Result<{ printed: boolean; jobId?: string }>> =>
      invoke(IPC_CHANNELS.PRINTER_PRINT_LABELS, { orderId, itemIds, isReprint }),
    test: (type: 'receipt' | 'label'): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.PRINTER_TEST, { type }),
    openCashbox: (reason?: string): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.PRINTER_OPEN_CASHBOX, { reason }),
    queueList: (): Promise<Result<PrintJobVO[]>> => invoke(IPC_CHANNELS.PRINTER_QUEUE_LIST),
    retryJob: (jobId: string): Promise<Result<{ printed: boolean }>> =>
      invoke(IPC_CHANNELS.PRINTER_RETRY_JOB, { jobId }),
    clearJob: (jobId: string): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.PRINTER_CLEAR_JOB, { jobId })
  }
};

export type ElectronApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
