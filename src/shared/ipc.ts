import type { Permission, StaffRole } from './permissions';
import type { AppSettings } from './settings';

export const ERROR_CODES = {
  SYS_001: 'SYS_001',
  SYS_002: 'SYS_002',
  SYS_003: 'SYS_003',
  SYS_004: 'SYS_004',
  AUTH_001: 'AUTH_001',
  AUTH_002: 'AUTH_002',
  AUTH_003: 'AUTH_003',
  AUTH_004: 'AUTH_004',
  AUTH_005: 'AUTH_005',
  AUTH_006: 'AUTH_006',
  ORDER_001: 'ORDER_001',
  ORDER_002: 'ORDER_002',
  ORDER_003: 'ORDER_003',
  ORDER_004: 'ORDER_004',
  ORDER_005: 'ORDER_005',
  ORDER_006: 'ORDER_006',
  ITEM_001: 'ITEM_001',
  ITEM_002: 'ITEM_002',
  ITEM_003: 'ITEM_003',
  ITEM_004: 'ITEM_004',
  MEMBER_001: 'MEMBER_001',
  MEMBER_002: 'MEMBER_002',
  MEMBER_003: 'MEMBER_003',
  MEMBER_004: 'MEMBER_004',
  MEMBER_005: 'MEMBER_005',
  SHIFT_001: 'SHIFT_001',
  SHIFT_002: 'SHIFT_002',
  PRINT_001: 'PRINT_001',
  BACKUP_001: 'BACKUP_001',
  BACKUP_002: 'BACKUP_002'
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface AppErrorPayload {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type Result<T = void> =
  | { success: true; data: T }
  | { success: false; error: AppErrorPayload };

/**
 * 业务异常类：主进程 IPC Registry 捕获后转为结构化错误响应
 */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}

export interface AuthorizedPayload {
  authToken?: string;
}

export interface PageQuery {
  page: number;
  pageSize: number;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ==================== 阶段 1 DTO / VO 定义 ====================

export interface StaffVO {
  id: number;
  name: string;
  role: StaffRole;
  permissions: Permission[];
  avatar: string | null;
  status: 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

export interface StaffLoginCardVO {
  id: number;
  name: string;
  role: StaffRole;
  avatar: string | null;
}

export interface BootstrapStatusVO {
  initialized: boolean;
  shopName: string;
  dbHealthy: boolean;
  dbIntegrityMessages: string[];
  clockSkewWarning?: string | null;
}

export interface InitSetupDTO {
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  managerName: string;
  pin: string;
}

export interface LoginDTO {
  staffId: number;
  pin: string;
}

export interface SessionStateVO {
  staff: StaffVO | null;
  locked: boolean;
}

export interface AuthorizeDTO {
  staffId: number;
  pin: string;
  permission: Permission;
}

export interface AuthorizeResultVO {
  authToken: string;
  expiresAt: string;
  authorizerId: number;
  authorizerName: string;
}

export interface CreateStaffDTO {
  name: string;
  pin: string;
  role: StaffRole;
  permissions?: Permission[];
  avatar?: string | null;
}

export interface UpdateStaffDTO {
  id: number;
  name: string;
  role: StaffRole;
  permissions?: Permission[];
  avatar?: string | null;
}

export interface ResetPinDTO {
  staffId: number;
  newPin: string;
}

export interface ToggleStaffStatusDTO {
  staffId: number;
  status: 'active' | 'disabled';
}

export interface UpdateSettingDTO extends AuthorizedPayload {
  patch: Partial<AppSettings>;
}

export interface SystemInfoVO {
  version: string;
  dbPath: string;
  logDir: string;
  photoDir: string;
  backupDir: string;
}

export interface LanAddressItemVO {
  name: string;
  ip: string;
  url: string;
  qrDataUrl: string;
  recommended: boolean;
}

export interface LanServerStatusVO {
  running: boolean;
  port: number;
  primaryUrl: string | null;
  primaryQrDataUrl: string | null;
  addresses: LanAddressItemVO[];
  activeMobileCount: number;
  errorMessage: string | null;
}

export interface OperationLogVO {
  id: number;
  staffId: number | null;
  staffName: string | null;
  authorizerId: number | null;
  authorizerName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  remark: string | null;
  createdAt: string;
}

export interface OperationLogQuery extends PageQuery {
  staffId?: number;
  action?: string;
  targetId?: string;
  startDate?: string;
  endDate?: string;
}

export interface BackupRecordVO {
  id: number;
  fileName: string;
  filePath: string;
  fileSize: number;
  backupType: string;
  status: 'success' | 'failed';
  secondaryStatus: string | null;
  errorMsg: string | null;
  createdAt: string;
}

export interface BackupListVO {
  records: BackupRecordVO[];
  lastSuccessAt: string | null;
  overdueDays: number;
  isOverdueWarning: boolean;
}

export interface RestoreBackupDTO extends AuthorizedPayload {
  filePath?: string;
}

// ==================== IPC 通道常量 ====================

export const IPC_CHANNELS = {
  AUTH_BOOTSTRAP_STATUS: 'auth:bootstrapStatus',
  AUTH_INIT_SETUP: 'auth:initSetup',
  AUTH_LOGIN_LIST: 'auth:loginList',
  AUTH_LOGIN: 'auth:login',
  AUTH_LOGOUT: 'auth:logout',
  AUTH_LOCK: 'auth:lock',
  AUTH_UNLOCK: 'auth:unlock',
  AUTH_CURRENT: 'auth:current',
  AUTH_AUTHORIZE: 'auth:authorize',

  STAFF_LIST: 'staff:list',
  STAFF_CREATE: 'staff:create',
  STAFF_UPDATE: 'staff:update',
  STAFF_RESET_PIN: 'staff:resetPin',
  STAFF_TOGGLE_STATUS: 'staff:toggleStatus',

  SETTING_GET_ALL: 'setting:getAll',
  SETTING_UPDATE: 'setting:update',
  SETTING_GET_SYSTEM_INFO: 'setting:getSystemInfo',
  SETTING_OPEN_PATH: 'setting:openPath',
  SETTING_PICK_DIRECTORY: 'setting:pickDirectory',
  LAN_STATUS: 'lan:status',

  LOG_QUERY: 'log:query',

  BACKUP_LIST: 'backup:list',
  BACKUP_NOW: 'backup:now',
  BACKUP_EXPORT_ZIP: 'backup:exportZip',
  BACKUP_RESTORE: 'backup:restore',

  // 阶段 2：商品价格、收衣开单、拍照、挂单、打印
  CATALOG_GET_FULL: 'catalog:getFull',
  CATALOG_SAVE_GROUP: 'catalog:saveGroup',
  CATALOG_SAVE_CATEGORY: 'catalog:saveCategory',
  CATALOG_SAVE_SERVICE_TYPE: 'catalog:saveServiceType',
  CATALOG_BATCH_SAVE_PRICES: 'catalog:batchSavePrices',
  CATALOG_SAVE_ADDON: 'catalog:saveAddon',
  CATALOG_SAVE_DICT_ITEM: 'catalog:saveDictItem',
  CATALOG_EXPORT_PRICES_EXCEL: 'catalog:exportPricesExcel',
  CATALOG_PREVIEW_PRICES_EXCEL: 'catalog:previewPricesExcel',
  CATALOG_CONFIRM_IMPORT_PRICES: 'catalog:confirmImportPrices',

  PHOTO_SAVE: 'photo:save',
  PHOTO_READ_BASE64: 'photo:readBase64',
  HELD_LIST: 'held:list',
  HELD_SAVE: 'held:save',
  HELD_DELETE: 'held:delete',

  ORDER_CREATE: 'order:create',
  ORDER_LIST: 'order:list',
  ORDER_DETAIL: 'order:detail',

  PRINTER_LIST: 'printer:list',
  PRINTER_GET_CONFIG: 'printer:getConfig',
  PRINTER_SAVE_CONFIG: 'printer:saveConfig',
  PRINTER_PRINT_RECEIPT: 'printer:printReceipt',
  PRINTER_PRINT_LABELS: 'printer:printLabels',
  PRINTER_TEST: 'printer:test',
  PRINTER_OPEN_CASHBOX: 'printer:openCashbox',
  PRINTER_QUEUE_LIST: 'printer:queueList',
  PRINTER_RETRY_JOB: 'printer:retryJob',
  PRINTER_CLEAR_JOB: 'printer:clearJob',

  // 阶段 3：会员、储值、次卡、导入导出
  MEMBER_LEVEL_LIST: 'member:levelList',
  MEMBER_LEVEL_SAVE: 'member:levelSave',
  MEMBER_RECHARGE_RULE_LIST: 'member:rechargeRuleList',
  MEMBER_RECHARGE_RULE_SAVE: 'member:rechargeRuleSave',
  MEMBER_CARD_TEMPLATE_LIST: 'member:cardTemplateList',
  MEMBER_CARD_TEMPLATE_SAVE: 'member:cardTemplateSave',
  MEMBER_LIST: 'member:list',
  MEMBER_SEARCH_QUICK: 'member:searchQuick',
  MEMBER_DETAIL: 'member:detail',
  MEMBER_CREATE: 'member:create',
  MEMBER_UPDATE: 'member:update',
  MEMBER_RECHARGE: 'member:recharge',
  MEMBER_RECHARGE_REVOKE: 'member:rechargeRevoke',
  MEMBER_SELL_CARD: 'member:sellCard',
  MEMBER_ADJUST_BALANCE: 'member:adjustBalance',
  MEMBER_REFUND_CARD: 'member:refundCard',
  MEMBER_EXPORT_IMPORT_TEMPLATE: 'member:exportImportTemplate',
  MEMBER_PREVIEW_IMPORT_EXCEL: 'member:previewImportExcel',
  MEMBER_CONFIRM_IMPORT: 'member:confirmImport',
  MEMBER_EXPORT_EXCEL: 'member:exportExcel',

  // 阶段 4：格架管理、衣物流转、扫码取衣、返洗异常、首页提醒
  RACK_LIST: 'rack:list',
  RACK_GENERATE: 'rack:generate',
  ITEM_LIST: 'item:list',
  ITEM_DETAIL: 'item:detail',
  ITEM_TRANSITION: 'item:transition',
  ITEM_ASSIGN_RACK: 'item:assignRack',
  ITEM_REWASH: 'item:rewash',
  ITEM_EXCEPTION: 'item:exception',
  PICKUP_SEARCH: 'pickup:search',
  PICKUP_EXECUTE: 'pickup:execute',
  HOME_REMINDERS: 'home:reminders',

  // 阶段 5：订单退款、作废、修改、导出、交班、支出
  ORDER_REFUND: 'order:refund',
  ORDER_VOID: 'order:void',
  ORDER_REFUND_ITEM: 'order:refundItem',
  ORDER_ADD_ITEM: 'order:addItem',
  ORDER_EXPORT_EXCEL: 'order:exportExcel',
  SHIFT_CURRENT: 'shift:current',
  SHIFT_OPEN: 'shift:open',
  SHIFT_CLOSE: 'shift:close',
  SHIFT_LIST: 'shift:list',
  EXPENSE_CREATE: 'expense:create',
  EXPENSE_LIST: 'expense:list',

  // 阶段 6：报表统计、耗材库存、迁移数据包导出、演示数据
  REPORT_DASHBOARD: 'report:dashboard',
  REPORT_SUMMARY: 'report:summary',
  REPORT_BY_PAY_METHOD: 'report:byPayMethod',
  REPORT_BY_CATEGORY: 'report:byCategory',
  REPORT_BY_SERVICE: 'report:byService',
  REPORT_BY_STAFF: 'report:byStaff',
  REPORT_MEMBER_STATS: 'report:memberStats',
  REPORT_EXPENSE_STATS: 'report:expenseStats',
  REPORT_PROFIT: 'report:profit',
  REPORT_DAILY_TREND: 'report:dailyTrend',
  REPORT_EXPORT_EXCEL: 'report:exportExcel',
  CONSUMABLE_LIST: 'consumable:list',
  CONSUMABLE_SAVE: 'consumable:save',
  CONSUMABLE_CHANGE_STOCK: 'consumable:changeStock',
  MIGRATION_EXPORT: 'migration:export',
  DEMO_GENERATE: 'demo:generate'
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
