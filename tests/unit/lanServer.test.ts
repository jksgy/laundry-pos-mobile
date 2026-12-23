import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { configureIpcRegistry } from '@main/ipc/registry';
import { registerAuthAndStaffHandlers } from '@main/ipc/handlers/auth.handler';
import { registerSettingHandlers } from '@main/ipc/handlers/setting.handler';
import { registerReportHandlers } from '@main/ipc/handlers/report.handler';
import { registerOpsHandlers } from '@main/ipc/handlers/ops.handler';
import { authService } from '@main/services/auth.service';
import { lanServer } from '@main/server/lanServer';

describe('LAN 手机端同步服务测试', () => {
  let tempDir: string;
  let port: number;

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'laundry-lan-test-'));
    const dbPath = join(tempDir, 'test.db');
    const { sqlite, db } = openDatabase(dbPath);
    await runMigrations({
      sqlite,
      db,
      dbPath,
      migrationsFolder: join(process.cwd(), 'drizzle'),
      backupDir: join(tempDir, 'backups')
    });

    configureIpcRegistry({
      sessionProvider: {
        getSession: () => authService.getSession(),
        consumeAuthToken: (token, permission) => authService.consumeAuthToken(token, permission)
      }
    });

    registerAuthAndStaffHandlers(() => ({ dbHealthy: true, dbIntegrityMessages: [] }));
    registerSettingHandlers();
    registerReportHandlers();
    registerOpsHandlers();

    authService.initSetup({
      shopName: '测试洗衣门店',
      shopPhone: '13800138000',
      shopAddress: '测试路 88 号',
      managerName: '王店长',
      pin: '1234'
    });

    port = await lanServer.start({ port: 19680, appVersion: '1.0.0-test' });
  });

  afterAll(async () => {
    await lanServer.stop();
    closeDatabase();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('健康检查 /api/ping 返回店铺名与初始化状态', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/ping`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data: { shopName: string; initialized: boolean } };
    expect(json.success).toBe(true);
    expect(json.data.shopName).toBe('测试洗衣门店');
    expect(json.data.initialized).toBe(true);
  });

  it('手机端独立登录不影响电脑端会话，且可调用白名单 RPC 并拦截危险通道', async () => {
    const listRes = await fetch(`http://127.0.0.1:${port}/api/auth/login-list`);
    const listJson = (await listRes.json()) as {
      success: boolean;
      data: Array<{ id: number; name: string }>;
    };
    expect(listJson.success).toBe(true);
    expect(listJson.data.length).toBe(1);

    const staffId = listJson.data[0].id;
    const loginRes = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staffId, pin: '1234', deviceName: 'Vitest Phone' })
    });
    const loginJson = (await loginRes.json()) as {
      success: boolean;
      data: { token: string; staff: { name: string } };
    };
    expect(loginJson.success).toBe(true);
    expect(loginJson.data.staff.name).toBe('王店长');

    // 确认电脑端当前仍未登录（会话完全独立）
    expect(authService.getSession().staff).toBeNull();

    // 调用白名单 RPC（首页看板）
    const dashRes = await fetch(`http://127.0.0.1:${port}/api/rpc/report%3Adashboard`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginJson.data.token}`
      },
      body: JSON.stringify({})
    });
    const dashJson = (await dashRes.json()) as { success: boolean; data: { todayOrderCount: number } };
    expect(dashJson.success).toBe(true);
    expect(dashJson.data.todayOrderCount).toBe(0);

    // 危险通道必须被拒绝（403）
    const blockedRes = await fetch(`http://127.0.0.1:${port}/api/rpc/backup%3Arestore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginJson.data.token}`
      },
      body: JSON.stringify({})
    });
    expect(blockedRes.status).toBe(403);
  });
});
