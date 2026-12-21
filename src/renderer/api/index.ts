import { toPlainPayload, unwrapResult, type CallOptions } from './client';
import type {
  AuthorizeDTO,
  CreateStaffDTO,
  InitSetupDTO,
  LoginDTO,
  OperationLogQuery,
  ResetPinDTO,
  RestoreBackupDTO,
  ToggleStaffStatusDTO,
  UpdateSettingDTO,
  UpdateStaffDTO
} from '@shared/ipc';
import type {
  PriceCellDTO,
  PriceImportRow,
  SaveAddonDTO,
  SaveCategoryDTO,
  SaveDictItemDTO,
  SaveGroupDTO,
  SaveServiceTypeDTO
} from '@shared/catalog';
import type { CreateOrderDTO, OrderQuery, SaveHeldOrderDTO } from '@shared/order';
import type { PrinterConfig } from '@shared/printer';

export const authApi = {
  bootstrapStatus: (opts?: CallOptions) => unwrapResult(window.api.auth.bootstrapStatus(), opts),
  initSetup: (dto: InitSetupDTO, opts?: CallOptions) =>
    unwrapResult(window.api.auth.initSetup(toPlainPayload(dto)), opts),
  loginList: (opts?: CallOptions) => unwrapResult(window.api.auth.loginList(), opts),
  login: (dto: LoginDTO, opts?: CallOptions) =>
    unwrapResult(window.api.auth.login(toPlainPayload(dto)), opts),
  logout: (opts?: CallOptions) => unwrapResult(window.api.auth.logout(), opts),
  lock: (opts?: CallOptions) => unwrapResult(window.api.auth.lock(), opts),
  unlock: (pin: string, opts?: CallOptions) => unwrapResult(window.api.auth.unlock(pin), opts),
  current: (opts?: CallOptions) => unwrapResult(window.api.auth.current(), opts),
  authorize: (dto: AuthorizeDTO, opts?: CallOptions) =>
    unwrapResult(window.api.auth.authorize(toPlainPayload(dto)), opts)
};

export const staffApi = {
  list: (includeDisabled = true, opts?: CallOptions) =>
    unwrapResult(window.api.staff.list(includeDisabled), opts),
  create: (dto: CreateStaffDTO, opts?: CallOptions) =>
    unwrapResult(window.api.staff.create(toPlainPayload(dto)), opts),
  update: (dto: UpdateStaffDTO, opts?: CallOptions) =>
    unwrapResult(window.api.staff.update(toPlainPayload(dto)), opts),
  resetPin: (dto: ResetPinDTO, opts?: CallOptions) =>
    unwrapResult(window.api.staff.resetPin(toPlainPayload(dto)), opts),
  toggleStatus: (dto: ToggleStaffStatusDTO, opts?: CallOptions) =>
    unwrapResult(window.api.staff.toggleStatus(toPlainPayload(dto)), opts)
};

export const settingApi = {
  getAll: (opts?: CallOptions) => unwrapResult(window.api.setting.getAll(), opts),
  update: (dto: UpdateSettingDTO, opts?: CallOptions) =>
    unwrapResult(window.api.setting.update(toPlainPayload(dto)), opts),
  getSystemInfo: (opts?: CallOptions) => unwrapResult(window.api.setting.getSystemInfo(), opts),
  openPath: (target: 'data' | 'logs' | 'backups' | 'photos', opts?: CallOptions) =>
    unwrapResult(window.api.setting.openPath(target), opts),
  pickDirectory: (opts?: CallOptions) => unwrapResult(window.api.setting.pickDirectory(), opts)
};

export const logApi = {
  query: (query: OperationLogQuery, opts?: CallOptions) =>
    unwrapResult(window.api.log.query(toPlainPayload(query)), opts)
};

export const backupApi = {
  list: (opts?: CallOptions) => unwrapResult(window.api.backup.list(), opts),
  now: (reason?: string, opts?: CallOptions) => unwrapResult(window.api.backup.now(reason), opts),
  exportZip: (opts?: CallOptions) => unwrapResult(window.api.backup.exportZip(), opts),
  restore: (dto?: RestoreBackupDTO, opts?: CallOptions) =>
    unwrapResult(window.api.backup.restore(dto ? toPlainPayload(dto) : undefined), opts)
};

export const catalogApi = {
  getFull: (includeDisabled = false, opts?: CallOptions) =>
    unwrapResult(window.api.catalog.getFull(includeDisabled), opts),
  saveGroup: (dto: SaveGroupDTO, opts?: CallOptions) =>
    unwrapResult(window.api.catalog.saveGroup(toPlainPayload(dto)), opts),
  saveCategory: (dto: SaveCategoryDTO, opts?: CallOptions) =>
    unwrapResult(window.api.catalog.saveCategory(toPlainPayload(dto)), opts),
  saveServiceType: (dto: SaveServiceTypeDTO, opts?: CallOptions) =>
    unwrapResult(window.api.catalog.saveServiceType(toPlainPayload(dto)), opts),
  batchSavePrices: (items: PriceCellDTO[], opts?: CallOptions) =>
    unwrapResult(window.api.catalog.batchSavePrices(toPlainPayload(items)), opts),
  saveAddon: (dto: SaveAddonDTO, opts?: CallOptions) =>
    unwrapResult(window.api.catalog.saveAddon(toPlainPayload(dto)), opts),
  saveDictItem: (dto: SaveDictItemDTO, opts?: CallOptions) =>
    unwrapResult(window.api.catalog.saveDictItem(toPlainPayload(dto)), opts),
  exportPricesExcel: (opts?: CallOptions) =>
    unwrapResult(window.api.catalog.exportPricesExcel(), opts),
  previewPricesExcel: (opts?: CallOptions) =>
    unwrapResult(window.api.catalog.previewPricesExcel(), opts),
  confirmImportPrices: (rows: PriceImportRow[], opts?: CallOptions) =>
    unwrapResult(window.api.catalog.confirmImportPrices(toPlainPayload(rows)), opts)
};

export const photoApi = {
  save: (dataUrl: string, tempKey: string, seq: number, opts?: CallOptions) =>
    unwrapResult(window.api.photo.save(dataUrl, tempKey, seq), opts),
  readBase64: (relativePath: string, opts?: CallOptions) =>
    unwrapResult(window.api.photo.readBase64(relativePath), opts)
};

export const heldApi = {
  list: (opts?: CallOptions) => unwrapResult(window.api.held.list(), opts),
  save: (dto: SaveHeldOrderDTO, opts?: CallOptions) =>
    unwrapResult(window.api.held.save(toPlainPayload(dto)), opts),
  delete: (id: number, opts?: CallOptions) => unwrapResult(window.api.held.delete(id), opts)
};

export const orderApi = {
  create: (dto: CreateOrderDTO, opts?: CallOptions) =>
    unwrapResult(window.api.order.create(toPlainPayload(dto)), opts),
  list: (query: OrderQuery, opts?: CallOptions) =>
    unwrapResult(window.api.order.list(toPlainPayload(query)), opts),
  detail: (params: { id?: number; orderNo?: string }, opts?: CallOptions) =>
    unwrapResult(window.api.order.detail(toPlainPayload(params)), opts)
};

export const printerApi = {
  list: (opts?: CallOptions) => unwrapResult(window.api.printer.list(), opts),
  getConfig: (opts?: CallOptions) => unwrapResult(window.api.printer.getConfig(), opts),
  saveConfig: (patch: Partial<PrinterConfig>, opts?: CallOptions) =>
    unwrapResult(window.api.printer.saveConfig(toPlainPayload(patch)), opts),
  printReceipt: (orderId: number, isReprint = true, opts?: CallOptions) =>
    unwrapResult(window.api.printer.printReceipt(orderId, isReprint), opts),
  printLabels: (orderId: number, itemIds?: number[], isReprint = true, opts?: CallOptions) =>
    unwrapResult(
      window.api.printer.printLabels(orderId, itemIds ? toPlainPayload(itemIds) : undefined, isReprint),
      opts
    ),
  test: (type: 'receipt' | 'label', opts?: CallOptions) =>
    unwrapResult(window.api.printer.test(type), opts),
  openCashbox: (reason?: string, opts?: CallOptions) =>
    unwrapResult(window.api.printer.openCashbox(reason), opts),
  queueList: (opts?: CallOptions) => unwrapResult(window.api.printer.queueList(), opts),
  retryJob: (jobId: string, opts?: CallOptions) =>
    unwrapResult(window.api.printer.retryJob(jobId), opts),
  clearJob: (jobId: string, opts?: CallOptions) =>
    unwrapResult(window.api.printer.clearJob(jobId), opts)
};
