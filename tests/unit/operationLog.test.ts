import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { authService } from '@main/services/auth.service';
import { staffService } from '@main/services/staff.service';
import { settingService } from '@main/services/setting.service';
import { operationLogService } from '@main/services/operationLog.service';
import { PERMISSIONS } from '@shared/permissions';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('操作日志服务与关键操作自动留痕', () => {
  beforeEach(async () => {
    authService.resetStateForTest();
    const { sqlite, db, dbPath } = openDatabase(':memory:');
    await runMigrations({ sqlite, db, dbPath, migrationsFolder: MIGRATIONS_FOLDER });
  });

  afterEach(() => {
    authService.resetStateForTest();
    closeDatabase();
  });

  it('登录、员工增改、设置修改、授权与登出均应写入操作日志并支持筛选查询', () => {
    const manager = authService.initSetup({
      shopName: '洁净干洗',
      shopPhone: '13900001111',
      shopAddress: '解放路 1 号',
      managerName: '王店长',
      pin: '1234'
    });

    authService.login(manager.id, '1234');
    const clerk = staffService.create(
      { name: '李店员', pin: '2222', role: 'clerk' },
      { staffId: manager.id }
    );
    staffService.update(
      { id: clerk.id, name: '李小红', role: 'clerk', permissions: [PERMISSIONS.ORDER_CREATE] },
      { staffId: manager.id }
    );
    settingService.update({ autoLockMinutes: 10 }, { staffId: manager.id });
    authService.issueAuthToken({
      staffId: manager.id,
      pin: '1234',
      permission: PERMISSIONS.ORDER_VOID
    });
    authService.logout();

    const allLogs = operationLogService.query({ page: 1, pageSize: 50 });
    const actions = allLogs.items.map((l) => l.action);

    expect(actions).toContain('SYSTEM_INIT');
    expect(actions).toContain('AUTH_LOGIN');
    expect(actions).toContain('STAFF_CREATE');
    expect(actions).toContain('STAFF_UPDATE');
    expect(actions).toContain('SETTING_UPDATE');
    expect(actions).toContain('AUTH_GRANT');
    expect(actions).toContain('AUTH_LOGOUT');

    const settingLogs = operationLogService.query({
      page: 1,
      pageSize: 10,
      action: 'SETTING_UPDATE'
    });
    expect(settingLogs.total).toBe(1);
    expect(settingLogs.items[0].staffName).toBe('王店长');
    expect(settingLogs.items[0].afterJson).toContain('"autoLockMinutes":10');
  });
});
