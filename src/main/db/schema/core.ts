import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';

/**
 * 员工表
 */
export const staff = sqliteTable(
  'staff',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    pinHash: text('pin_hash').notNull(),
    role: text('role').notNull().default('clerk'), // manager | clerk
    permissions: text('permissions').notNull().default('[]'), // JSON 数组
    avatar: text('avatar'),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: text('locked_until'),
    status: text('status').notNull().default('active'), // active | disabled
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [index('idx_staff_status').on(table.status)]
);

/**
 * 系统设置表
 */
export const setting = sqliteTable('setting', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull()
});

/**
 * 操作日志表（只增不改不删）
 */
export const operationLog = sqliteTable(
  'operation_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    staffId: integer('staff_id').references(() => staff.id),
    authorizerId: integer('authorizer_id').references(() => staff.id),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    beforeJson: text('before_json'),
    afterJson: text('after_json'),
    remark: text('remark'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('idx_oplog_created').on(table.createdAt),
    index('idx_oplog_staff').on(table.staffId),
    index('idx_oplog_action').on(table.action),
    index('idx_oplog_target').on(table.targetType, table.targetId)
  ]
);

/**
 * 备份记录表
 */
export const backupRecord = sqliteTable(
  'backup_record',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    fileName: text('file_name').notNull(),
    filePath: text('file_path').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    backupType: text('backup_type').notNull(), // auto_startup | auto_quit | pre_migration | pre_restore | manual | export_zip
    status: text('status').notNull(), // success | failed
    secondaryStatus: text('secondary_status'), // success | failed | skipped
    errorMsg: text('error_msg'),
    createdAt: text('created_at').notNull()
  },
  (table) => [index('idx_backup_created').on(table.createdAt)]
);
