import Database from 'better-sqlite3';
import { ZipArchive } from 'archiver';
import AdmZip from 'adm-zip';
import dayjs from 'dayjs';
import { desc, eq } from 'drizzle-orm';
import {
  copyFileSync,
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync
} from 'fs';
import { tmpdir } from 'os';
import { basename, extname, join } from 'path';
import { closeDatabase, getDb, getSqlite, openDatabase } from '@main/db';
import { checkDatabaseIntegrity } from '@main/db/migrate';
import { backupRecord } from '@main/db/schema';
import { getAppPaths, type AppPaths } from '@main/paths';
import { nowDateTime } from '@main/utils/time';
import {
  AppError,
  ERROR_CODES,
  type BackupListVO,
  type BackupRecordVO
} from '@shared/ipc';
import { settingService } from './setting.service';
import { operationLogService } from './operationLog.service';

export type BackupType =
  | 'auto_startup'
  | 'auto_quit'
  | 'pre_migration'
  | 'pre_restore'
  | 'manual'
  | 'export_zip';

const REQUIRED_SYSTEM_TABLES = ['staff', 'setting', 'operation_log', 'backup_record'];

function toBackupVO(row: typeof backupRecord.$inferSelect): BackupRecordVO {
  return {
    id: row.id,
    fileName: row.fileName,
    filePath: row.filePath,
    fileSize: row.fileSize,
    backupType: row.backupType,
    status: row.status === 'success' ? 'success' : 'failed',
    secondaryStatus: row.secondaryStatus,
    errorMsg: row.errorMsg,
    createdAt: row.createdAt
  };
}

/**
 * 校验目标 SQLite 文件是否完整且属于本收银系统
 */
export function validateSystemDatabaseFile(dbFilePath: string): void {
  if (!existsSync(dbFilePath)) {
    throw new AppError(ERROR_CODES.BACKUP_001, '指定的备份文件不存在');
  }

  let testDb: Database.Database | null = null;
  try {
    testDb = new Database(dbFilePath, { readonly: true, fileMustExist: true });
    const integrity = checkDatabaseIntegrity(testDb, true);
    if (!integrity.ok) {
      throw new AppError(
        ERROR_CODES.BACKUP_001,
        `备份文件已损坏（integrity_check 失败）：${integrity.messages.join('; ')}`
      );
    }

    const tables = testDb
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .all() as Array<{ name: string }>;
    const tableSet = new Set(tables.map((t) => t.name));

    for (const required of REQUIRED_SYSTEM_TABLES) {
      if (!tableSet.has(required)) {
        throw new AppError(
          ERROR_CODES.BACKUP_001,
          `该文件不是有效的洗衣店收银系统数据库（缺少核心表 ${required}）`
        );
      }
    }
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      ERROR_CODES.BACKUP_001,
      '无法打开备份文件，文件可能已损坏或格式不正确'
    );
  } finally {
    if (testDb) {
      try {
        testDb.close();
      } catch {
        // ignore close error
      }
    }
  }
}

/**
 * 清理备份目录中超出保留份数的最旧自动备份文件（laundry_*.db）
 */
export function pruneOldBackups(backupDir: string, retentionCount: number): string[] {
  if (!existsSync(backupDir) || retentionCount < 1) {
    return [];
  }

  const files = readdirSync(backupDir)
    .filter((name) => /^laundry_\d{8}_\d{6}(?:_\d+)?\.db$/.test(name))
    .map((name) => {
      const fullPath = join(backupDir, name);
      return {
        name,
        fullPath,
        mtimeMs: statSync(fullPath).mtimeMs
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));

  const removed: string[] = [];
  if (files.length > retentionCount) {
    for (const item of files.slice(retentionCount)) {
      try {
        unlinkSync(item.fullPath);
        removed.push(item.name);
      } catch {
        // 忽略单个文件删除失败
      }
    }
  }
  return removed;
}

export const backupService = {
  /**
   * 列出备份历史及过期提醒状态（超过 3 天未成功备份触发警告）
   */
  list(nowMs = Date.now()): BackupListVO {
    const db = getDb();
    const rows = db.select().from(backupRecord).orderBy(desc(backupRecord.id)).limit(100).all();
    const records = rows.map(toBackupVO);

    const lastSuccess = records.find((r) => r.status === 'success') ?? null;
    if (!lastSuccess) {
      return {
        records,
        lastSuccessAt: null,
        overdueDays: 999,
        isOverdueWarning: true
      };
    }

    const diffDays = dayjs(nowMs).diff(dayjs(lastSuccess.createdAt), 'day');
    return {
      records,
      lastSuccessAt: lastSuccess.createdAt,
      overdueDays: Math.max(0, diffDays),
      isOverdueWarning: diffDays > 3
    };
  },

  /**
   * 检查今日是否已执行过首次启动自动备份
   */
  hasTodayStartupBackup(): boolean {
    const db = getDb();
    const todayPrefix = dayjs().format('YYYY-MM-DD');
    const rows = db
      .select()
      .from(backupRecord)
      .where(eq(backupRecord.backupType, 'auto_startup'))
      .orderBy(desc(backupRecord.id))
      .limit(5)
      .all();

    return rows.some((r) => r.status === 'success' && r.createdAt.startsWith(todayPrefix));
  },

  /**
   * 立即执行 SQLite Online Backup 在线备份，同步第二目录并清理超出保留份数的旧备份
   */
  async backupNow(
    backupType: BackupType = 'manual',
    options?: { paths?: AppPaths; fileSuffix?: string }
  ): Promise<BackupRecordVO> {
    const paths = options?.paths ?? getAppPaths();
    if (!existsSync(paths.backupDir)) {
      mkdirSync(paths.backupDir, { recursive: true });
    }

    const ts = dayjs().format('YYYYMMDD_HHmmss');
    const suffix = options?.fileSuffix ? `_${options.fileSuffix}` : '';
    const fileName = `laundry_${ts}${suffix}.db`;
    const targetPath = join(paths.backupDir, fileName);

    const db = getDb();
    const sqlite = getSqlite();
    const createdAt = nowDateTime();

    let status: 'success' | 'failed' = 'success';
    let fileSize = 0;
    let secondaryStatus: 'success' | 'failed' | 'skipped' = 'skipped';
    let errorMsg: string | null = null;

    try {
      await sqlite.backup(targetPath);
      fileSize = statSync(targetPath).size;

      // 同步第二备份目录（不可用时记录失败，不阻塞主备份）
      const secondaryDir = settingService.get('secondaryBackupDir').trim();
      if (secondaryDir) {
        try {
          if (!existsSync(secondaryDir)) {
            throw new Error('第二备份目录不可用或未挂载');
          }
          copyFileSync(targetPath, join(secondaryDir, fileName));
          secondaryStatus = 'success';
        } catch (secErr) {
          secondaryStatus = 'failed';
          errorMsg = `主备份成功，但第二备份目录同步失败：${(secErr as Error).message}`;
        }
      }

      // 按保留份数清理最旧备份
      const retention = Math.max(1, settingService.get('backupRetentionCount') || 30);
      pruneOldBackups(paths.backupDir, retention);
    } catch (err) {
      status = 'failed';
      errorMsg = (err as Error).message;
    }

    const inserted = db
      .insert(backupRecord)
      .values({
        fileName,
        filePath: targetPath,
        fileSize,
        backupType,
        status,
        secondaryStatus,
        errorMsg,
        createdAt
      })
      .returning()
      .get();

    if (status === 'failed') {
      throw new AppError(ERROR_CODES.BACKUP_002, `备份失败：${errorMsg ?? '未知错误'}`);
    }

    return toBackupVO(inserted);
  },

  /**
   * 导出完整备份包（数据库 + photos 目录打包为 ZIP）
   */
  async exportFullBackupZip(
    savePath: string,
    options?: { paths?: AppPaths; staffId?: number | null }
  ): Promise<{ filePath: string; fileSize: number }> {
    const paths = options?.paths ?? getAppPaths();
    const sqlite = getSqlite();
    const db = getDb();
    const tempDir = mkdtempSync(join(tmpdir(), 'laundry-export-'));
    const tempDbPath = join(tempDir, 'laundry.db');

    try {
      await sqlite.backup(tempDbPath);

      await new Promise<void>((resolve, reject) => {
        const output = createWriteStream(savePath);
        const archive = new ZipArchive({ zlib: { level: 6 } });

        output.on('close', () => resolve());
        archive.on('error', (err: Error) => reject(err));

        archive.pipe(output);
        archive.file(tempDbPath, { name: 'laundry.db' });
        if (existsSync(paths.photoDir)) {
          archive.directory(paths.photoDir, 'photos');
        }
        void archive.finalize();
      });

      const fileSize = statSync(savePath).size;
      db.insert(backupRecord)
        .values({
          fileName: basename(savePath),
          filePath: savePath,
          fileSize,
          backupType: 'export_zip',
          status: 'success',
          secondaryStatus: 'skipped',
          errorMsg: null,
          createdAt: nowDateTime()
        })
        .run();

      operationLogService.log({
        staffId: options?.staffId ?? null,
        action: 'BACKUP_EXPORT_ZIP',
        targetType: 'backup',
        after: { filePath: savePath, fileSize },
        remark: '导出完整数据备份包（含照片）'
      });

      return { filePath: savePath, fileSize };
    } catch (err) {
      throw new AppError(
        ERROR_CODES.BACKUP_002,
        `导出备份包失败：${(err as Error).message}`
      );
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  },

  /**
   * 从 .db 或 .zip 备份文件恢复数据：
   * 1) 解压（如 zip）→ 2) integrity_check + 系统表校验 → 3) 备份当前库 → 4) 关闭连接替换文件
   */
  async restoreFromFile(
    sourcePath: string,
    options?: {
      paths?: AppPaths;
      staffId?: number | null;
      authorizerId?: number | null;
      reopenAfterRestore?: boolean;
    }
  ): Promise<{ preRestoreBackupPath: string | null }> {
    const paths = options?.paths ?? getAppPaths();
    if (!existsSync(sourcePath)) {
      throw new AppError(ERROR_CODES.BACKUP_001, '备份文件不存在');
    }

    const ext = extname(sourcePath).toLowerCase();
    const tempDir = mkdtempSync(join(tmpdir(), 'laundry-restore-'));

    try {
      let candidateDbPath = sourcePath;
      let candidatePhotosDir: string | null = null;

      if (ext === '.zip') {
        try {
          const zip = new AdmZip(sourcePath);
          zip.extractAllTo(tempDir, true);
        } catch {
          throw new AppError(ERROR_CODES.BACKUP_001, 'ZIP 备份包已损坏或格式无效');
        }
        candidateDbPath = join(tempDir, 'laundry.db');
        const extractedPhotos = join(tempDir, 'photos');
        if (existsSync(extractedPhotos)) {
          candidatePhotosDir = extractedPhotos;
        }
      } else if (ext !== '.db') {
        throw new AppError(ERROR_CODES.BACKUP_001, '仅支持 .db 或 .zip 格式的备份文件');
      }

      // 严格校验完整性与系统表结构
      validateSystemDatabaseFile(candidateDbPath);

      // 恢复前自动备份当前数据库
      let preRestoreBackupPath: string | null = null;
      try {
        const preRecord = await this.backupNow('pre_restore', { paths });
        preRestoreBackupPath = preRecord.filePath;
      } catch {
        // 若当前数据库已损坏无法在线备份，仍允许继续恢复
      }

      try {
        operationLogService.log({
          staffId: options?.staffId ?? null,
          authorizerId: options?.authorizerId ?? null,
          action: 'BACKUP_RESTORE',
          targetType: 'backup',
          after: { sourcePath, preRestoreBackupPath },
          remark: '从备份文件恢复系统数据'
        });
      } catch {
        // ignore if current db is corrupted
      }

      // 关闭连接、清理 WAL 辅助文件、替换数据库
      closeDatabase();
      for (const suffix of ['-wal', '-shm']) {
        const auxPath = `${paths.dbPath}${suffix}`;
        if (existsSync(auxPath)) {
          unlinkSync(auxPath);
        }
      }
      copyFileSync(candidateDbPath, paths.dbPath);

      // 若 ZIP 内含 photos 目录则恢复照片
      if (candidatePhotosDir) {
        if (!existsSync(paths.photoDir)) {
          mkdirSync(paths.photoDir, { recursive: true });
        }
        cpSync(candidatePhotosDir, paths.photoDir, { recursive: true, force: true });
      }

      if (options?.reopenAfterRestore) {
        openDatabase(paths.dbPath);
      }

      return { preRestoreBackupPath };
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }
};
