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
import type {
  AdjustBalanceDTO,
  CreateMemberDTO,
  CreateRechargeDTO,
  MemberImportValidRow,
  MemberQuery,
  RefundMemberCardDTO,
  RevokeRechargeDTO,
  SaveCardTemplateDTO,
  SaveMemberLevelDTO,
  SaveRechargeRuleDTO,
  SellCardDTO,
  UpdateMemberDTO
} from '@shared/member';
import type {
  ExecutePickupDTO,
  GenerateRacksDTO,
  ItemListQuery,
  RegisterExceptionDTO,
  RewashItemDTO,
  TransitionItemsDTO
} from '@shared/ops';
import type {
  AddOrderItemDTO,
  CloseShiftDTO,
  CreateExpenseDTO,
  ExpenseQuery,
  OpenShiftDTO,
  RefundItemDTO,
  RefundOrderDTO,
  ShiftQuery,
  VoidOrderDTO
} from '@shared/finance';
import type {
  ConsumableStockChangeDTO,
  ReportRangeQuery,
  SaveConsumableDTO
} from '@shared/report';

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
  pickDirectory: (opts?: CallOptions) => unwrapResult(window.api.setting.pickDirectory(), opts),
  getLanStatus: (opts?: CallOptions) => unwrapResult(window.api.setting.getLanStatus(), opts)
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
    unwrapResult(window.api.order.detail(toPlainPayload(params)), opts),
  refund: (dto: RefundOrderDTO, opts?: CallOptions) =>
    unwrapResult(window.api.order.refund(toPlainPayload(dto)), opts),
  voidOrder: (dto: VoidOrderDTO, opts?: CallOptions) =>
    unwrapResult(window.api.order.voidOrder(toPlainPayload(dto)), opts),
  refundItem: (dto: RefundItemDTO, opts?: CallOptions) =>
    unwrapResult(window.api.order.refundItem(toPlainPayload(dto)), opts),
  addItem: (dto: AddOrderItemDTO, opts?: CallOptions) =>
    unwrapResult(window.api.order.addItem(toPlainPayload(dto)), opts),
  exportExcel: (query: OrderQuery, opts?: CallOptions) =>
    unwrapResult(window.api.order.exportExcel(toPlainPayload(query)), opts)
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

export const memberApi = {
  listLevels: (opts?: CallOptions) => unwrapResult(window.api.member.listLevels(), opts),
  saveLevel: (dto: SaveMemberLevelDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.saveLevel(toPlainPayload(dto)), opts),
  listRechargeRules: (includeDisabled = false, opts?: CallOptions) =>
    unwrapResult(window.api.member.listRechargeRules(includeDisabled), opts),
  saveRechargeRule: (dto: SaveRechargeRuleDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.saveRechargeRule(toPlainPayload(dto)), opts),
  listCardTemplates: (includeDisabled = false, opts?: CallOptions) =>
    unwrapResult(window.api.member.listCardTemplates(includeDisabled), opts),
  saveCardTemplate: (dto: SaveCardTemplateDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.saveCardTemplate(toPlainPayload(dto)), opts),
  list: (query: MemberQuery, opts?: CallOptions) =>
    unwrapResult(window.api.member.list(toPlainPayload(query)), opts),
  searchQuick: (keyword: string, limit = 10, opts?: CallOptions) =>
    unwrapResult(window.api.member.searchQuick(keyword, limit), opts),
  detail: (id: number, opts?: CallOptions) => unwrapResult(window.api.member.detail(id), opts),
  create: (dto: CreateMemberDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.create(toPlainPayload(dto)), opts),
  update: (dto: UpdateMemberDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.update(toPlainPayload(dto)), opts),
  recharge: (dto: CreateRechargeDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.recharge(toPlainPayload(dto)), opts),
  revokeRecharge: (dto: RevokeRechargeDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.revokeRecharge(toPlainPayload(dto)), opts),
  sellCard: (dto: SellCardDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.sellCard(toPlainPayload(dto)), opts),
  adjustBalance: (dto: AdjustBalanceDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.adjustBalance(toPlainPayload(dto)), opts),
  refundCard: (dto: RefundMemberCardDTO, opts?: CallOptions) =>
    unwrapResult(window.api.member.refundCard(toPlainPayload(dto)), opts),
  exportImportTemplate: (opts?: CallOptions) =>
    unwrapResult(window.api.member.exportImportTemplate(), opts),
  previewImportExcel: (opts?: CallOptions) =>
    unwrapResult(window.api.member.previewImportExcel(), opts),
  confirmImport: (rows: MemberImportValidRow[], opts?: CallOptions) =>
    unwrapResult(window.api.member.confirmImport(toPlainPayload(rows)), opts),
  exportExcel: (query: MemberQuery, opts?: CallOptions) =>
    unwrapResult(window.api.member.exportExcel(toPlainPayload(query)), opts)
};

export const rackApi = {
  list: (opts?: CallOptions) => unwrapResult(window.api.rack.list(), opts),
  generate: (dto: GenerateRacksDTO, opts?: CallOptions) =>
    unwrapResult(window.api.rack.generate(toPlainPayload(dto)), opts)
};

export const itemApi = {
  list: (query: ItemListQuery, opts?: CallOptions) =>
    unwrapResult(window.api.item.list(toPlainPayload(query)), opts),
  detail: (params: { id?: number; itemNo?: string }, opts?: CallOptions) =>
    unwrapResult(window.api.item.detail(toPlainPayload(params)), opts),
  transition: (dto: TransitionItemsDTO, opts?: CallOptions) =>
    unwrapResult(window.api.item.transition(toPlainPayload(dto)), opts),
  assignRack: (itemId: number, rackNo: string, opts?: CallOptions) =>
    unwrapResult(window.api.item.assignRack(itemId, rackNo), opts),
  rewash: (dto: RewashItemDTO, opts?: CallOptions) =>
    unwrapResult(window.api.item.rewash(toPlainPayload(dto)), opts),
  registerException: (dto: RegisterExceptionDTO, opts?: CallOptions) =>
    unwrapResult(window.api.item.registerException(toPlainPayload(dto)), opts)
};

export const pickupApi = {
  search: (keyword: string, opts?: CallOptions) =>
    unwrapResult(window.api.pickup.search(keyword), opts),
  execute: (dto: ExecutePickupDTO, opts?: CallOptions) =>
    unwrapResult(window.api.pickup.execute(toPlainPayload(dto)), opts)
};

export const homeApi = {
  reminders: (opts?: CallOptions) => unwrapResult(window.api.home.reminders(), opts)
};

export const shiftApi = {
  current: (opts?: CallOptions) => unwrapResult(window.api.shift.current(), opts),
  open: (dto: OpenShiftDTO, opts?: CallOptions) =>
    unwrapResult(window.api.shift.open(toPlainPayload(dto)), opts),
  close: (dto: CloseShiftDTO, opts?: CallOptions) =>
    unwrapResult(window.api.shift.close(toPlainPayload(dto)), opts),
  list: (query: ShiftQuery, opts?: CallOptions) =>
    unwrapResult(window.api.shift.list(toPlainPayload(query)), opts)
};

export const expenseApi = {
  create: (dto: CreateExpenseDTO, opts?: CallOptions) =>
    unwrapResult(window.api.expense.create(toPlainPayload(dto)), opts),
  list: (query: ExpenseQuery, opts?: CallOptions) =>
    unwrapResult(window.api.expense.list(toPlainPayload(query)), opts)
};

export const reportApi = {
  dashboard: (opts?: CallOptions) => unwrapResult(window.api.report.dashboard(), opts),
  summary: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.summary(toPlainPayload(range)), opts),
  byPayMethod: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.byPayMethod(toPlainPayload(range)), opts),
  byCategory: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.byCategory(toPlainPayload(range)), opts),
  byService: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.byService(toPlainPayload(range)), opts),
  byStaff: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.byStaff(toPlainPayload(range)), opts),
  memberStats: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.memberStats(toPlainPayload(range)), opts),
  expenseStats: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.expenseStats(toPlainPayload(range)), opts),
  profit: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.profit(toPlainPayload(range)), opts),
  dailyTrend: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.dailyTrend(toPlainPayload(range)), opts),
  exportExcel: (range: ReportRangeQuery, opts?: CallOptions) =>
    unwrapResult(window.api.report.exportExcel(toPlainPayload(range)), opts)
};

export const consumableApi = {
  list: (opts?: CallOptions) => unwrapResult(window.api.consumable.list(), opts),
  save: (dto: SaveConsumableDTO, opts?: CallOptions) =>
    unwrapResult(window.api.consumable.save(toPlainPayload(dto)), opts),
  changeStock: (dto: ConsumableStockChangeDTO, opts?: CallOptions) =>
    unwrapResult(window.api.consumable.changeStock(toPlainPayload(dto)), opts)
};

export const migrationApi = {
  exportPackage: (opts?: CallOptions) => unwrapResult(window.api.migration.exportPackage(), opts)
};

export const demoApi = {
  generate: (mode: 'demo' | 'perf', opts?: CallOptions) =>
    unwrapResult(window.api.demo.generate(mode), opts)
};
