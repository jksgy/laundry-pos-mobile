# 洗衣店收银系统（本地单机版）IPC 接口清单

## 1. 统一通信协议

所有渲染进程与主进程之间的 `ipcRenderer.invoke` 通信统一遵循以下返回结构：

```ts
export interface AppErrorPayload {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type Result<T = void> =
  | { success: true; data: T }
  | { success: false; error: AppErrorPayload };

/** 携带店长临时授权令牌的请求基类 */
export interface AuthorizedPayload {
  authToken?: string;
}

/** 分页通用入参 / 出参 */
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
```

### 权限标记说明
- `PUBLIC`：无需登录（如检查是否初始化、获取登录员工卡片、登录、首次引导）
- `AUTH`：任意已登录员工可调用（锁屏状态下拒绝，除 `auth:unlock` / `auth:logout` 外）
- 具体权限点（如 `ORDER_VOID`）：当前员工拥有该权限，或请求中携带有效的店长一次性 `authToken`（绑定该权限点、60 秒有效、单次核销）

---

## 2. 统一错误码表

| 错误码 | 分类 | 说明 |
|---|---|---|
| `SYS_001` | 系统 | 未知系统错误（前端显示“系统错误，请联系管理员”，详情记入日志） |
| `SYS_002` | 系统 | 参数校验失败 |
| `SYS_003` | 系统 | 数据库事务执行失败 / 数据完整性异常 |
| `SYS_004` | 系统 | 系统时间异常（早于最近一笔订单时间） |
| `AUTH_001` | 认证权限 | PIN 码错误 |
| `AUTH_002` | 认证权限 | 连续输错 5 次，账号已锁定 5 分钟 |
| `AUTH_003` | 认证权限 | 未登录或会话已过期 / 当前处于锁屏状态 |
| `AUTH_004` | 认证权限 | 无操作权限（需店长授权） |
| `AUTH_005` | 认证权限 | 授权令牌无效、已过期、已使用或权限点不匹配 |
| `AUTH_006` | 认证权限 | 员工已停用或不存在 |
| `ORDER_001` | 订单 | 订单不存在 |
| `ORDER_002` | 订单 | 前端与后端计价结果不一致，拒绝创建 |
| `ORDER_003` | 订单 | 订单已作废，禁止操作 |
| `ORDER_004` | 订单 | 订单含已取走衣物，禁止作废 |
| `ORDER_005` | 订单 | 存在未结清欠款或保管费，需先结清 |
| `ORDER_006` | 订单 | 退款金额超过可退余额（防重复退款） |
| `ITEM_001` | 衣物 | 衣物不存在 |
| `ITEM_002` | 衣物 | 非法状态流转（不符合状态机规则） |
| `ITEM_003` | 衣物 | 格架已被占用或不存在 |
| `ITEM_004` | 衣物 | 超过可返洗期限 |
| `MEMBER_001` | 会员 | 会员不存在或已停用/已退卡 |
| `MEMBER_002` | 会员 | 手机号格式错误或已存在 |
| `MEMBER_003` | 会员 | 会员余额不足（禁止扣成负数） |
| `MEMBER_004` | 会员 | 次卡已过期、次数不足或不适用于该衣物 |
| `MEMBER_005` | 会员 | 当前余额不足以扣回，无法撤销充值 |
| `SHIFT_001` | 交班 | 当前无开班记录 / 存在未结历史班次 |
| `SHIFT_002` | 交班 | 现金差额不为 0 时必须填写差额说明 |
| `PRINT_001` | 打印硬件 | 打印机连接失败或脱机（任务已转入待打印队列） |
| `BACKUP_001` | 备份恢复 | 备份文件损坏或非本系统数据库 |
| `BACKUP_002` | 备份恢复 | 备份或导出写入失败（磁盘空间/权限不足） |

---

## 3. 分模块 IPC 通道清单

### 3.1 认证、会话与员工（`auth:*` / `staff:*`）— 阶段 1
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `auth:bootstrapStatus` | `void` | `{ initialized: boolean; shopName?: string; dbHealthy: boolean }` | `PUBLIC` |
| `auth:initSetup` | `InitSetupDTO`（店铺信息 + 店长姓名 + PIN） | `StaffVO` | `PUBLIC`（仅无员工时可用） |
| `auth:loginList` | `void` | `Array<{ id, name, role, avatar }>` | `PUBLIC` |
| `auth:login` | `{ staffId: number; pin: string }` | `{ staff: StaffVO; unclosedShift?: ShiftVO }` | `PUBLIC` |
| `auth:logout` | `void` | `void` | `AUTH` |
| `auth:lock` | `void` | `void` | `AUTH` |
| `auth:unlock` | `{ pin: string }` | `void` | `PUBLIC`（校验当前登录员工） |
| `auth:current` | `void` | `{ staff: StaffVO \| null; locked: boolean }` | `PUBLIC` |
| `auth:authorize` | `{ staffId: number; pin: string; permission: Permission }` | `{ authToken: string; expiresAt: string; authorizerName: string }` | `AUTH` |
| `staff:list` | `{ includeDisabled?: boolean }` | `StaffVO[]` | `STAFF_MANAGE` |
| `staff:create` | `CreateStaffDTO` | `StaffVO` | `STAFF_MANAGE` |
| `staff:update` | `UpdateStaffDTO` | `StaffVO` | `STAFF_MANAGE` |
| `staff:resetPin` | `{ staffId: number; newPin: string }` | `void` | `STAFF_MANAGE` |
| `staff:toggleStatus` | `{ staffId: number; status: 'active' \| 'disabled' }` | `void` | `STAFF_MANAGE` |

### 3.2 系统设置与操作日志（`setting:*` / `log:*`）— 阶段 1 / 5
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `setting:getAll` | `void` | `AppSettings` | `AUTH` |
| `setting:update` | `{ patch: Partial<AppSettings> } & AuthorizedPayload` | `AppSettings` | `SETTING_MANAGE` |
| `setting:getSystemInfo` | `void` | `{ version, dbPath, logDir, photoDir, backupDir }` | `AUTH` |
| `setting:openPath` | `{ target: 'data' \| 'logs' \| 'backups' \| 'photos' }` | `void` | `AUTH` |
| `log:query` | `OperationLogQuery & PageQuery` | `PageResult<OperationLogVO>` | `SETTING_MANAGE` |

### 3.3 备份、恢复与数据迁移（`backup:*`）— 阶段 1 / 6
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `backup:list` | `void` | `{ records: BackupRecordVO[]; lastSuccessAt: string \| null; overdueDays: number }` | `AUTH` |
| `backup:now` | `{ reason?: string }` | `BackupRecordVO` | `AUTH` |
| `backup:exportZip` | `void`（主进程弹保存框） | `{ filePath: string; fileSize: number } \| null` | `BACKUP_RESTORE` |
| `backup:restore` | `{ filePath?: string } & AuthorizedPayload` | `{ relaunching: boolean }` | `BACKUP_RESTORE` |
| `backup:cleanPhotos` | `{ beforeDate: string } & AuthorizedPayload` | `{ deletedCount: number; freedBytes: number }` | `SETTING_MANAGE` |
| `backup:exportMigrationPackage` | `AuthorizedPayload` | `{ filePath: string; stats: Record<string, number> } \| null` | `DATA_EXPORT` |

### 3.4 品类、服务、价格与字典配置（`catalog:*`）— 阶段 2
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `catalog:getFull` | `{ includeDisabled?: boolean }` | `{ groups, categories, serviceTypes, prices, addons, dicts }` | `AUTH` |
| `catalog:saveGroup` | `SaveGroupDTO` | `CategoryGroupVO` | `SETTING_MANAGE` |
| `catalog:saveCategory` | `SaveCategoryDTO` | `CategoryVO` | `SETTING_MANAGE` |
| `catalog:reorderCategories` | `{ items: Array<{ id: number; sort: number }> }` | `void` | `SETTING_MANAGE` |
| `catalog:saveServiceType` | `SaveServiceTypeDTO` | `ServiceTypeVO` | `SETTING_MANAGE` |
| `catalog:batchSavePrices` | `{ items: PriceCellDTO[] }` | `void` | `SETTING_MANAGE` |
| `catalog:saveAddon` | `SaveAddonDTO` | `AddonServiceVO` | `SETTING_MANAGE` |
| `catalog:saveDictItem` | `SaveDictItemDTO` | `DictItemVO` | `SETTING_MANAGE` |
| `catalog:exportPricesExcel` | `void` | `{ filePath: string } \| null` | `DATA_EXPORT` |
| `catalog:previewPricesExcel` | `{ filePath?: string }` | `PriceImportPreview` | `SETTING_MANAGE` |
| `catalog:confirmImportPrices` | `{ rows: ValidPriceImportRow[] }` | `{ inserted: number; updated: number }` | `SETTING_MANAGE` |

### 3.5 收衣开单、拍照、挂单与订单管理（`order:*` / `photo:*` / `held:*`）— 阶段 2 / 5
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `photo:save` | `{ dataUrl: string; tempKey: string; seq: number }` | `{ relativePath: string }` | `ORDER_CREATE` |
| `photo:readBase64` | `{ relativePath: string }` | `{ dataUrl: string }` | `AUTH` |
| `held:list` | `void` | `HeldOrderVO[]` | `ORDER_CREATE` |
| `held:save` | `SaveHeldOrderDTO` | `HeldOrderVO` | `ORDER_CREATE` |
| `held:delete` | `{ id: number }` | `void` | `ORDER_CREATE` |
| `order:create` | `CreateOrderDTO & AuthorizedPayload` | `{ order: OrderDetailVO; printQueued: boolean }` | `ORDER_CREATE` |
| `order:list` | `OrderQuery & PageQuery` | `PageResult<OrderSummaryVO>` | `AUTH` |
| `order:detail` | `{ id?: number; orderNo?: string }` | `OrderDetailVO` | `AUTH` |
| `order:void` | `{ orderId: number; reason: string } & AuthorizedPayload` | `OrderDetailVO` | `ORDER_VOID` |
| `order:refundItems` | `{ orderId: number; itemIds: number[]; reason: string } & AuthorizedPayload` | `OrderDetailVO` | `ORDER_REFUND` |
| `order:modify` | `ModifyOrderDTO & AuthorizedPayload` | `OrderDetailVO` | `ORDER_EDIT_PRICE` |
| `order:exportExcel` | `OrderQuery` | `{ filePath: string } \| null` | `DATA_EXPORT` |

### 3.6 打印与钱箱（`printer:*`）— 阶段 2
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `printer:list` | `void` | `{ systemPrinters: SystemPrinterInfo[]; serialPorts: string[] }` | `AUTH` |
| `printer:printReceipt` | `{ orderId: number; isReprint?: boolean }` | `{ printed: boolean; jobId?: string }` | `AUTH` |
| `printer:printLabels` | `{ itemIds: number[]; isReprint?: boolean }` | `{ printed: boolean; jobId?: string }` | `AUTH` |
| `printer:printRecharge` | `{ rechargeId: number }` | `{ printed: boolean }` | `AUTH` |
| `printer:printShift` | `{ shiftId: number }` | `{ printed: boolean }` | `AUTH` |
| `printer:test` | `{ type: 'receipt' \| 'label' }` | `void` | `SETTING_MANAGE` |
| `printer:openCashbox` | `{ manual?: boolean; reason?: string }` | `void` | `AUTH` |
| `printer:queueList` | `void` | `PrintJobVO[]` | `AUTH` |
| `printer:retryJob` | `{ jobId: string }` | `{ printed: boolean }` | `AUTH` |
| `printer:clearJob` | `{ jobId: string }` | `void` | `AUTH` |

### 3.7 会员、储值、次卡与积分（`member:*` / `recharge:*` / `card:*`）— 阶段 3
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `member:search` | `{ keyword: string; limit?: number }` | `MemberSuggestVO[]` | `AUTH` |
| `member:list` | `MemberQuery & PageQuery` | `PageResult<MemberVO>` | `AUTH` |
| `member:detail` | `{ id: number }` | `MemberDetailVO` | `AUTH` |
| `member:create` | `CreateMemberDTO` | `MemberVO` | `AUTH` |
| `member:update` | `UpdateMemberDTO` | `MemberVO` | `AUTH` |
| `member:toggleStatus` | `{ id: number; status: 'active' \| 'disabled' }` | `void` | `SETTING_MANAGE` |
| `member:adjustBalance` | `AdjustBalanceDTO & AuthorizedPayload` | `MemberVO` | `MEMBER_ADJUST_BALANCE` |
| `member:refundCard` | `RefundMemberCardDTO & AuthorizedPayload` | `{ refundedAmount: number }` | `ORDER_REFUND` |
| `member:balanceLogs` | `{ memberId: number } & PageQuery` | `PageResult<BalanceLogVO>` | `AUTH` |
| `member:exportExcel` | `MemberQuery` | `{ filePath: string } \| null` | `DATA_EXPORT` |
| `member:downloadImportTemplate` | `void` | `{ filePath: string } \| null` | `AUTH` |
| `member:previewImportExcel` | `void` | `MemberImportPreview` | `SETTING_MANAGE` |
| `member:confirmImportExcel` | `{ rows: ValidMemberImportRow[] }` | `{ imported: number }` | `SETTING_MANAGE` |
| `member:levelsList` | `void` | `MemberLevelVO[]` | `AUTH` |
| `member:saveLevel` | `SaveMemberLevelDTO` | `MemberLevelVO` | `SETTING_MANAGE` |
| `recharge:rulesList` | `{ includeDisabled?: boolean }` | `RechargeRuleVO[]` | `AUTH` |
| `recharge:saveRule` | `SaveRechargeRuleDTO` | `RechargeRuleVO` | `SETTING_MANAGE` |
| `recharge:create` | `CreateRechargeDTO` | `{ record: RechargeRecordVO; member: MemberVO }` | `AUTH` |
| `recharge:revoke` | `{ rechargeId: number; reason: string } & AuthorizedPayload` | `void` | `ORDER_REFUND` |
| `card:templatesList` | `{ includeDisabled?: boolean }` | `CardTemplateVO[]` | `AUTH` |
| `card:saveTemplate` | `SaveCardTemplateDTO` | `CardTemplateVO` | `SETTING_MANAGE` |
| `card:sell` | `SellCardDTO` | `MemberCardVO` | `AUTH` |

### 3.8 衣物流转、格架与取衣（`item:*` / `rack:*` / `pickup:*`）— 阶段 4
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `item:list` | `ItemQuery & PageQuery` | `PageResult<OrderItemVO>` | `AUTH` |
| `item:detail` | `{ id?: number; itemNo?: string }` | `OrderItemDetailVO` | `AUTH` |
| `item:transition` | `{ itemIds: number[]; toStatus: ItemStatus; rackNo?: string; autoAssignRack?: boolean; remark?: string }` | `TransitionResultVO[]` | `AUTH` |
| `item:rewash` | `{ itemId: number; reason: string }` | `OrderItemVO` | `AUTH` |
| `item:reportException` | `ReportExceptionDTO & AuthorizedPayload` | `OrderItemVO` | `ORDER_VOID` |
| `rack:list` | `{ rowCode?: string; status?: RackStatus }` | `RackVO[]` | `AUTH` |
| `rack:generate` | `{ startRow: string; endRow: string; slotsPerRow: number }` | `{ created: number }` | `SETTING_MANAGE` |
| `rack:recommend` | `{ orderId: number; count: number }` | `string[]` | `AUTH` |
| `pickup:queryCustomer` | `{ keyword: string }` | `PickupCustomerGroupVO[]` | `AUTH` |
| `pickup:calcSummary` | `{ itemIds: number[] }` | `PickupCalcVO`（含欠款、保管费明细、附件清单） | `AUTH` |
| `pickup:confirm` | `ConfirmPickupDTO & AuthorizedPayload` | `{ pickedCount: number; orderStatuses: Record<number, string> }` | `AUTH` |

### 3.9 交班、支出、报表与耗材（`shift:*` / `expense:*` / `report:*` / `inventory:*`）— 阶段 5 / 6
| 通道名 | 入参类型 | 返回类型 | 权限点 |
|---|---|---|---|
| `shift:current` | `void` | `ShiftVO \| null` | `AUTH` |
| `shift:open` | `{ pettyCash: number }` | `ShiftVO` | `AUTH` |
| `shift:previewClose` | `{ shiftId: number }` | `ShiftSummaryVO` | `AUTH` |
| `shift:close` | `{ shiftId: number; actualCash: number; diffRemark?: string }` | `ShiftVO` | `AUTH` |
| `shift:list` | `ShiftQuery & PageQuery` | `PageResult<ShiftVO>` | `AUTH`（店员仅看本人，店长看全部） |
| `expense:create` | `CreateExpenseDTO` | `ExpenseVO` | `AUTH` |
| `expense:list` | `ExpenseQuery & PageQuery` | `PageResult<ExpenseVO>` | `REPORT_VIEW` |
| `report:dashboard` | `void` | `DashboardVO` | `AUTH` |
| `report:businessSummary` | `DateRangeDTO` | `BusinessSummaryVO` | `REPORT_VIEW` |
| `report:byPayMethod` | `DateRangeDTO` | `PayMethodStatVO[]` | `REPORT_VIEW` |
| `report:byCategory` | `DateRangeDTO` | `CategoryStatVO[]` | `REPORT_VIEW` |
| `report:byService` | `DateRangeDTO` | `ServiceStatVO[]` | `REPORT_VIEW` |
| `report:byStaff` | `DateRangeDTO` | `StaffStatVO[]` | `REPORT_VIEW` |
| `report:memberStats` | `DateRangeDTO` | `MemberStatsVO` | `REPORT_VIEW` |
| `report:expenseStats` | `DateRangeDTO` | `ExpenseStatsVO` | `REPORT_VIEW` |
| `report:profit` | `DateRangeDTO` | `ProfitStatsVO` | `REPORT_PROFIT` |
| `report:dailyTrend` | `DateRangeDTO` | `DailyTrendVO[]` | `REPORT_VIEW` |
| `report:exportExcel` | `{ range: DateRangeDTO; includeProfit: boolean }` | `{ filePath: string } \| null` | `DATA_EXPORT` |
| `inventory:list` | `void` | `InventoryItemVO[]` | `AUTH` |
| `inventory:saveItem` | `SaveInventoryItemDTO` | `InventoryItemVO` | `SETTING_MANAGE` |
| `inventory:adjustStock` | `{ itemId: number; type: 'in' \| 'out'; qty: number; remark?: string }` | `InventoryItemVO` | `AUTH` |
| `dev:generateDemoData` | `{ mode: 'demo' \| 'perf' }` | `{ orders: number; members: number; elapsedMs: number }` | `SETTING_MANAGE`（仅 `isDev` 模式注册） |
