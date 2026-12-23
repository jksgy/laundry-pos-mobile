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
  type LanServerStatusVO,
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
import type {
  AdjustBalanceDTO,
  CardTemplateVO,
  CreateMemberDTO,
  CreateRechargeDTO,
  MemberDetailVO,
  MemberImportPreviewVO,
  MemberImportValidRow,
  MemberLevelVO,
  MemberQuery,
  MemberVO,
  RechargeRuleVO,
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
  ExecutePickupResultVO,
  GenerateRacksDTO,
  HomeRemindersVO,
  ItemDetailVO,
  ItemListQuery,
  ItemListVO,
  PickupSearchResultVO,
  RackVO,
  RegisterExceptionDTO,
  RewashItemDTO,
  TransitionItemsDTO,
  TransitionResultItem
} from '@shared/ops';
import type {
  AddOrderItemDTO,
  CloseShiftDTO,
  CreateExpenseDTO,
  ExpenseListResultVO,
  ExpenseQuery,
  ExpenseVO,
  OpenShiftDTO,
  RefundItemDTO,
  RefundOrderDTO,
  RefundResultVO,
  ShiftQuery,
  ShiftVO,
  VoidOrderDTO
} from '@shared/finance';
import type {
  BusinessSummaryVO,
  CategoryStatVO,
  ConsumableStockChangeDTO,
  ConsumableVO,
  DailyTrendPointVO,
  DashboardVO,
  DemoDataResultVO,
  ExpenseReportVO,
  MemberReportVO,
  PayMethodStatVO,
  ProfitReportVO,
  ReportRangeQuery,
  SaveConsumableDTO,
  ServiceStatVO,
  StaffStatVO
} from '@shared/report';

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
    pickDirectory: (): Promise<Result<string | null>> => invoke(IPC_CHANNELS.SETTING_PICK_DIRECTORY),
    getLanStatus: (): Promise<Result<LanServerStatusVO>> => invoke(IPC_CHANNELS.LAN_STATUS)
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
      invoke(IPC_CHANNELS.ORDER_DETAIL, params),
    refund: (dto: RefundOrderDTO): Promise<Result<RefundResultVO>> =>
      invoke(IPC_CHANNELS.ORDER_REFUND, dto),
    voidOrder: (dto: VoidOrderDTO): Promise<Result<RefundResultVO>> =>
      invoke(IPC_CHANNELS.ORDER_VOID, dto),
    refundItem: (dto: RefundItemDTO): Promise<Result<RefundResultVO>> =>
      invoke(IPC_CHANNELS.ORDER_REFUND_ITEM, dto),
    addItem: (dto: AddOrderItemDTO): Promise<Result<OrderDetailVO>> =>
      invoke(IPC_CHANNELS.ORDER_ADD_ITEM, dto),
    exportExcel: (query: OrderQuery): Promise<Result<{ filePath: string } | null>> =>
      invoke(IPC_CHANNELS.ORDER_EXPORT_EXCEL, query)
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
  },
  member: {
    listLevels: (): Promise<Result<MemberLevelVO[]>> => invoke(IPC_CHANNELS.MEMBER_LEVEL_LIST),
    saveLevel: (dto: SaveMemberLevelDTO): Promise<Result<MemberLevelVO>> =>
      invoke(IPC_CHANNELS.MEMBER_LEVEL_SAVE, dto),
    listRechargeRules: (includeDisabled = false): Promise<Result<RechargeRuleVO[]>> =>
      invoke(IPC_CHANNELS.MEMBER_RECHARGE_RULE_LIST, { includeDisabled }),
    saveRechargeRule: (dto: SaveRechargeRuleDTO): Promise<Result<RechargeRuleVO>> =>
      invoke(IPC_CHANNELS.MEMBER_RECHARGE_RULE_SAVE, dto),
    listCardTemplates: (includeDisabled = false): Promise<Result<CardTemplateVO[]>> =>
      invoke(IPC_CHANNELS.MEMBER_CARD_TEMPLATE_LIST, { includeDisabled }),
    saveCardTemplate: (dto: SaveCardTemplateDTO): Promise<Result<CardTemplateVO>> =>
      invoke(IPC_CHANNELS.MEMBER_CARD_TEMPLATE_SAVE, dto),
    list: (query: MemberQuery): Promise<Result<PageResult<MemberVO>>> =>
      invoke(IPC_CHANNELS.MEMBER_LIST, query),
    searchQuick: (keyword: string, limit = 10): Promise<Result<MemberVO[]>> =>
      invoke(IPC_CHANNELS.MEMBER_SEARCH_QUICK, { keyword, limit }),
    detail: (id: number): Promise<Result<MemberDetailVO>> =>
      invoke(IPC_CHANNELS.MEMBER_DETAIL, { id }),
    create: (dto: CreateMemberDTO): Promise<Result<MemberVO>> =>
      invoke(IPC_CHANNELS.MEMBER_CREATE, dto),
    update: (dto: UpdateMemberDTO): Promise<Result<MemberVO>> =>
      invoke(IPC_CHANNELS.MEMBER_UPDATE, dto),
    recharge: (dto: CreateRechargeDTO): Promise<Result<MemberDetailVO>> =>
      invoke(IPC_CHANNELS.MEMBER_RECHARGE, dto),
    revokeRecharge: (dto: RevokeRechargeDTO): Promise<Result<MemberDetailVO>> =>
      invoke(IPC_CHANNELS.MEMBER_RECHARGE_REVOKE, dto),
    sellCard: (dto: SellCardDTO): Promise<Result<MemberDetailVO>> =>
      invoke(IPC_CHANNELS.MEMBER_SELL_CARD, dto),
    adjustBalance: (dto: AdjustBalanceDTO): Promise<Result<MemberDetailVO>> =>
      invoke(IPC_CHANNELS.MEMBER_ADJUST_BALANCE, dto),
    refundCard: (
      dto: RefundMemberCardDTO
    ): Promise<Result<{ detail: MemberDetailVO; refundedFen: number }>> =>
      invoke(IPC_CHANNELS.MEMBER_REFUND_CARD, dto),
    exportImportTemplate: (): Promise<Result<{ filePath: string } | null>> =>
      invoke(IPC_CHANNELS.MEMBER_EXPORT_IMPORT_TEMPLATE),
    previewImportExcel: (): Promise<Result<MemberImportPreviewVO | null>> =>
      invoke(IPC_CHANNELS.MEMBER_PREVIEW_IMPORT_EXCEL),
    confirmImport: (
      rows: MemberImportValidRow[]
    ): Promise<Result<{ imported: number; skipped: number }>> =>
      invoke(IPC_CHANNELS.MEMBER_CONFIRM_IMPORT, { rows }),
    exportExcel: (query: MemberQuery): Promise<Result<{ filePath: string } | null>> =>
      invoke(IPC_CHANNELS.MEMBER_EXPORT_EXCEL, query)
  },
  rack: {
    list: (): Promise<Result<RackVO[]>> => invoke(IPC_CHANNELS.RACK_LIST),
    generate: (dto: GenerateRacksDTO): Promise<Result<{ created: number; total: number }>> =>
      invoke(IPC_CHANNELS.RACK_GENERATE, dto)
  },
  item: {
    list: (query: ItemListQuery): Promise<Result<PageResult<ItemListVO>>> =>
      invoke(IPC_CHANNELS.ITEM_LIST, query),
    detail: (params: { id?: number; itemNo?: string }): Promise<Result<ItemDetailVO>> =>
      invoke(IPC_CHANNELS.ITEM_DETAIL, params),
    transition: (dto: TransitionItemsDTO): Promise<Result<TransitionResultItem[]>> =>
      invoke(IPC_CHANNELS.ITEM_TRANSITION, dto),
    assignRack: (itemId: number, rackNo: string): Promise<Result<ItemDetailVO>> =>
      invoke(IPC_CHANNELS.ITEM_ASSIGN_RACK, { itemId, rackNo }),
    rewash: (dto: RewashItemDTO): Promise<Result<ItemDetailVO>> =>
      invoke(IPC_CHANNELS.ITEM_REWASH, dto),
    registerException: (dto: RegisterExceptionDTO): Promise<Result<ItemDetailVO>> =>
      invoke(IPC_CHANNELS.ITEM_EXCEPTION, dto)
  },
  pickup: {
    search: (keyword: string): Promise<Result<PickupSearchResultVO>> =>
      invoke(IPC_CHANNELS.PICKUP_SEARCH, { keyword }),
    execute: (dto: ExecutePickupDTO): Promise<Result<ExecutePickupResultVO>> =>
      invoke(IPC_CHANNELS.PICKUP_EXECUTE, dto)
  },
  home: {
    reminders: (): Promise<Result<HomeRemindersVO>> => invoke(IPC_CHANNELS.HOME_REMINDERS)
  },
  shift: {
    current: (): Promise<Result<ShiftVO | null>> => invoke(IPC_CHANNELS.SHIFT_CURRENT),
    open: (dto: OpenShiftDTO): Promise<Result<ShiftVO>> => invoke(IPC_CHANNELS.SHIFT_OPEN, dto),
    close: (dto: CloseShiftDTO): Promise<Result<ShiftVO>> => invoke(IPC_CHANNELS.SHIFT_CLOSE, dto),
    list: (query: ShiftQuery): Promise<Result<PageResult<ShiftVO>>> =>
      invoke(IPC_CHANNELS.SHIFT_LIST, query)
  },
  expense: {
    create: (dto: CreateExpenseDTO): Promise<Result<ExpenseVO>> =>
      invoke(IPC_CHANNELS.EXPENSE_CREATE, dto),
    list: (query: ExpenseQuery): Promise<Result<ExpenseListResultVO>> =>
      invoke(IPC_CHANNELS.EXPENSE_LIST, query)
  },
  report: {
    dashboard: (): Promise<Result<DashboardVO>> => invoke(IPC_CHANNELS.REPORT_DASHBOARD),
    summary: (range: ReportRangeQuery): Promise<Result<BusinessSummaryVO>> =>
      invoke(IPC_CHANNELS.REPORT_SUMMARY, range),
    byPayMethod: (range: ReportRangeQuery): Promise<Result<PayMethodStatVO[]>> =>
      invoke(IPC_CHANNELS.REPORT_BY_PAY_METHOD, range),
    byCategory: (range: ReportRangeQuery): Promise<Result<CategoryStatVO[]>> =>
      invoke(IPC_CHANNELS.REPORT_BY_CATEGORY, range),
    byService: (range: ReportRangeQuery): Promise<Result<ServiceStatVO[]>> =>
      invoke(IPC_CHANNELS.REPORT_BY_SERVICE, range),
    byStaff: (range: ReportRangeQuery): Promise<Result<StaffStatVO[]>> =>
      invoke(IPC_CHANNELS.REPORT_BY_STAFF, range),
    memberStats: (range: ReportRangeQuery): Promise<Result<MemberReportVO>> =>
      invoke(IPC_CHANNELS.REPORT_MEMBER_STATS, range),
    expenseStats: (range: ReportRangeQuery): Promise<Result<ExpenseReportVO>> =>
      invoke(IPC_CHANNELS.REPORT_EXPENSE_STATS, range),
    profit: (range: ReportRangeQuery): Promise<Result<ProfitReportVO>> =>
      invoke(IPC_CHANNELS.REPORT_PROFIT, range),
    dailyTrend: (range: ReportRangeQuery): Promise<Result<DailyTrendPointVO[]>> =>
      invoke(IPC_CHANNELS.REPORT_DAILY_TREND, range),
    exportExcel: (range: ReportRangeQuery): Promise<Result<{ filePath: string } | null>> =>
      invoke(IPC_CHANNELS.REPORT_EXPORT_EXCEL, range)
  },
  consumable: {
    list: (): Promise<Result<ConsumableVO[]>> => invoke(IPC_CHANNELS.CONSUMABLE_LIST),
    save: (dto: SaveConsumableDTO): Promise<Result<ConsumableVO>> =>
      invoke(IPC_CHANNELS.CONSUMABLE_SAVE, dto),
    changeStock: (dto: ConsumableStockChangeDTO): Promise<Result<ConsumableVO>> =>
      invoke(IPC_CHANNELS.CONSUMABLE_CHANGE_STOCK, dto)
  },
  migration: {
    exportPackage: (): Promise<Result<{ filePath: string; fileSize: number } | null>> =>
      invoke(IPC_CHANNELS.MIGRATION_EXPORT)
  },
  demo: {
    generate: (mode: 'demo' | 'perf'): Promise<Result<DemoDataResultVO>> =>
      invoke(IPC_CHANNELS.DEMO_GENERATE, { mode })
  }
};

export type ElectronApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
