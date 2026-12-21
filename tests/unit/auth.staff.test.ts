import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { hashPin, verifyPin } from '@main/utils/pinHash';
import { authService } from '@main/services/auth.service';
import { staffService } from '@main/services/staff.service';
import { operationLogService } from '@main/services/operationLog.service';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('员工 PIN 哈希、锁定逻辑与一次性店长授权令牌', () => {
  beforeEach(async () => {
    authService.resetStateForTest();
    const { sqlite, db, dbPath } = openDatabase(':memory:');
    await runMigrations({ sqlite, db, dbPath, migrationsFolder: MIGRATIONS_FOLDER });
  });

  afterEach(() => {
    authService.resetStateForTest();
    closeDatabase();
  });

  it('PIN 哈希应加盐且正确/错误校验结果准确', () => {
    const h1 = hashPin('123456');
    const h2 = hashPin('123456');
    expect(h1).not.toBe(h2);
    expect(verifyPin('123456', h1)).toBe(true);
    expect(verifyPin('654321', h1)).toBe(false);
    expect(verifyPin('123456', 'invalid-hash')).toBe(false);
  });

  it('连续输错 PIN 5 次应锁定 5 分钟，过期后可恢复登录', () => {
    const manager = authService.initSetup({
      shopName: '阳光洗衣',
      shopPhone: '13800138000',
      shopAddress: '人民路 88 号',
      managerName: '张店长',
      pin: '1234'
    });

    const baseTime = new Date('2026-12-21T10:00:00').getTime();

    for (let i = 0; i < 4; i++) {
      expect(() => authService.login(manager.id, '9999', baseTime + i * 1000)).toThrow(AppError);
    }

    // 第 5 次错误触发锁定
    try {
      authService.login(manager.id, '9999', baseTime + 5000);
      expect.unreachable('应当抛出锁定异常');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.AUTH_002);
    }

    // 锁定期间即使输对 PIN 也被拒绝
    try {
      authService.login(manager.id, '1234', baseTime + 60 * 1000);
      expect.unreachable('锁定期间应当拒绝登录');
    } catch (err) {
      expect((err as AppError).code).toBe(ERROR_CODES.AUTH_002);
    }

    // 超过 5 分钟后输对 PIN 成功登录并清除锁定
    const logged = authService.login(manager.id, '1234', baseTime + 6 * 60 * 1000);
    expect(logged.id).toBe(manager.id);
    expect(authService.getSession().staff?.id).toBe(manager.id);
  });

  it('一次性授权令牌应校验权限点、过期时间且不可重复使用', () => {
    const manager = authService.initSetup({
      shopName: '阳光洗衣',
      shopPhone: '',
      shopAddress: '',
      managerName: '张店长',
      pin: '8888'
    });
    const clerk = staffService.create({
      name: '小王',
      pin: '1111',
      role: 'clerk'
    });

    const t0 = new Date('2026-12-21T11:00:00').getTime();
    authService.login(clerk.id, '1111', t0);

    // 店员无权限，不能签发 ORDER_VOID 授权令牌
    expect(() =>
      authService.issueAuthToken(
        { staffId: clerk.id, pin: '1111', permission: PERMISSIONS.ORDER_VOID },
        t0
      )
    ).toThrow(AppError);

    // 店长签发令牌
    const issued = authService.issueAuthToken(
      { staffId: manager.id, pin: '8888', permission: PERMISSIONS.ORDER_VOID },
      t0
    );

    // 权限不匹配应拒绝
    try {
      authService.consumeAuthToken(issued.authToken, PERMISSIONS.ORDER_EDIT_PRICE, t0 + 5000);
      expect.unreachable('权限不匹配应拒绝');
    } catch (err) {
      expect((err as AppError).code).toBe(ERROR_CODES.AUTH_005);
    }

    // 正常核销成功
    const consumed = authService.consumeAuthToken(
      issued.authToken,
      PERMISSIONS.ORDER_VOID,
      t0 + 10000
    );
    expect(consumed.authorizerId).toBe(manager.id);

    // 重复使用被拒绝
    expect(() =>
      authService.consumeAuthToken(issued.authToken, PERMISSIONS.ORDER_VOID, t0 + 12000)
    ).toThrow(AppError);

    // 超过 60 秒过期被拒绝
    const issued2 = authService.issueAuthToken(
      { staffId: manager.id, pin: '8888', permission: PERMISSIONS.ORDER_REFUND },
      t0
    );
    expect(() =>
      authService.consumeAuthToken(issued2.authToken, PERMISSIONS.ORDER_REFUND, t0 + 61 * 1000)
    ).toThrow(AppError);

    // 授权行为已写入操作日志
    const logs = operationLogService.query({ page: 1, pageSize: 20, action: 'AUTH_GRANT' });
    expect(logs.total).toBe(2);
  });

  it('锁屏后需当前员工正确 PIN 才能解锁', () => {
    const manager = authService.initSetup({
      shopName: '阳光洗衣',
      shopPhone: '',
      shopAddress: '',
      managerName: '张店长',
      pin: '2468'
    });
    authService.login(manager.id, '2468');
    authService.lock();
    expect(authService.getSession().locked).toBe(true);

    expect(() => authService.unlock('0000')).toThrow(AppError);
    authService.unlock('2468');
    expect(authService.getSession().locked).toBe(false);
  });
});
