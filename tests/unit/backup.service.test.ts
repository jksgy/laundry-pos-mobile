import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { openDatabase, closeDatabase } from '@main/db';
import { runMigrations } from '@main/db/migrate';
import { authService } from '@main/services/auth.service';
import { staffService } from '@main/services/staff.service';
import { settingService } from '@main/services/setting.service';
import {
  backupService,
  pruneOldBackups,
  validateSystemDatabaseFile
} from '@main/services/backup.service';
import type { AppPaths } from '@main/paths';
import { AppError, ERROR_CODES } from '@shared/ipc';

const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

describe('备份与恢复服务（Online Backup、保留清理、完整性校验、ZIP 恢复）', () => {
  let rootDir: string;
  let paths: AppPaths;

  beforeEach(async () => {
    authService.resetStateForTest();
    rootDir = mkdtempSync(join(tmpdir(), 'laundry-backup-test-'));
    paths = {
      userData: rootDir,
      dataDir: join(rootDir, 'data'),
      dbPath: join(rootDir, 'data', 'laundry.db'),
      backupDir: join(rootDir, 'backups'),
      photoDir: join(rootDir, 'photos'),
      logDir: join(rootDir, 'logs')
    };
    mkdirSync(paths.dataDir, { recursive: true });
    mkdirSync(paths.backupDir, { recursive: true });
    mkdirSync(paths.photoDir, { recursive: true });
    mkdirSync(paths.logDir, { recursive: true });

    const { sqlite, db, dbPath } = openDatabase(paths.dbPath);
    await runMigrations({
      sqlite,
      db,
      dbPath,
      migrationsFolder: MIGRATIONS_FOLDER,
      backupDir: paths.backupDir
    });
  });

  afterEach(() => {
    authService.resetStateForTest();
    closeDatabase();
    rmSync(rootDir, { recursive: true, force: true });
  });

  it('在线备份文件应可正常打开且数据与主库完全一致', async () => {
    authService.initSetup({
      shopName: '星光洗衣',
      shopPhone: '13800138000',
      shopAddress: '中山路 10 号',
      managerName: '陈店长',
      pin: '1234'
    });

    const record = await backupService.backupNow('manual', { paths });
    expect(record.status).toBe('success');
    expect(existsSync(record.filePath)).toBe(true);
    expect(record.fileSize).toBeGreaterThan(0);

    // 独立打开备份文件校验数据一致
    const backupDb = new Database(record.filePath, { readonly: true });
    const row = backupDb.prepare(`SELECT name, role FROM staff LIMIT 1`).get() as {
      name: string;
      role: string;
    };
    backupDb.close();

    expect(row).toEqual({ name: '陈店长', role: 'manager' });
  });

  it('超出保留份数时应自动删除最旧的备份文件', () => {
    const sampleNames = [
      'laundry_20261201_090000.db',
      'laundry_20261202_090000.db',
      'laundry_20261203_090000.db',
      'laundry_20261204_090000.db',
      'laundry_20261205_090000.db'
    ];
    for (const name of sampleNames) {
      writeFileSync(join(paths.backupDir, name), 'dummy');
    }

    const removed = pruneOldBackups(paths.backupDir, 3);
    expect(removed).toHaveLength(2);
    const remaining = readdirSync(paths.backupDir).sort();
    expect(remaining).toEqual([
      'laundry_20261203_090000.db',
      'laundry_20261204_090000.db',
      'laundry_20261205_090000.db'
    ]);
  });

  it('第二备份目录不可用时应记录 secondaryStatus=failed 且不阻塞主备份', async () => {
    settingService.update(
      { secondaryBackupDir: join(rootDir, 'non_existent_usb_drive') },
      { skipLog: true }
    );

    const record = await backupService.backupNow('manual', { paths });
    expect(record.status).toBe('success');
    expect(record.secondaryStatus).toBe('failed');
    expect(existsSync(record.filePath)).toBe(true);
  });

  it('损坏文件、假后缀文件或非本系统 SQLite 库恢复时应被拒绝', async () => {
    const fakeDb = join(rootDir, 'fake.db');
    writeFileSync(fakeDb, 'not a sqlite file at all');

    expect(() => validateSystemDatabaseFile(fakeDb)).toThrow(AppError);
    try {
      await backupService.restoreFromFile(fakeDb, { paths });
      expect.unreachable('假文件应当被拒绝');
    } catch (err) {
      expect((err as AppError).code).toBe(ERROR_CODES.BACKUP_001);
    }

    // 合法 SQLite 文件但缺少本系统表
    const otherDbPath = join(rootDir, 'other.db');
    const otherDb = new Database(otherDbPath);
    otherDb.exec(`CREATE TABLE random_table (id INTEGER PRIMARY KEY)`);
    otherDb.close();

    try {
      await backupService.restoreFromFile(otherDbPath, { paths });
      expect.unreachable('非本系统库应当被拒绝');
    } catch (err) {
      expect((err as AppError).code).toBe(ERROR_CODES.BACKUP_001);
    }
  });

  it('导出完整 ZIP 备份包后修改数据，再从 ZIP 恢复应还原数据与照片', async () => {
    authService.initSetup({
      shopName: '蓝天干洗',
      shopPhone: '',
      shopAddress: '',
      managerName: '张店长',
      pin: '1234'
    });
    writeFileSync(join(paths.photoDir, 'sample.jpg'), 'fake-jpeg-bytes');

    const zipPath = join(rootDir, 'full_backup.zip');
    const exported = await backupService.exportFullBackupZip(zipPath, { paths });
    expect(existsSync(exported.filePath)).toBe(true);

    // 备份后新增一名员工并删除照片
    staffService.create({ name: '临时员工', pin: '5678', role: 'clerk' }, { skipLog: true });
    rmSync(join(paths.photoDir, 'sample.jpg'));
    expect(staffService.list(true)).toHaveLength(2);

    // 从 ZIP 恢复并重新打开数据库
    await backupService.restoreFromFile(zipPath, { paths, reopenAfterRestore: true });

    const staffAfter = staffService.list(true);
    expect(staffAfter).toHaveLength(1);
    expect(staffAfter[0].name).toBe('张店长');
    expect(existsSync(join(paths.photoDir, 'sample.jpg'))).toBe(true);
  });
});
