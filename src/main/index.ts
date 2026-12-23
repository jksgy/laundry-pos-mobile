import { app, BrowserWindow, dialog, Menu } from 'electron';
import { existsSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { getAppPaths } from './paths';
import { initLogger, logger } from './logger';
import { closeDatabase, openDatabase } from './db';
import {
  checkDatabaseIntegrity,
  resolveMigrationsFolder,
  runMigrations
} from './db/migrate';
import { configureIpcRegistry } from './ipc/registry';
import { registerAuthAndStaffHandlers } from './ipc/handlers/auth.handler';
import { registerSettingHandlers } from './ipc/handlers/setting.handler';
import { registerLogHandlers } from './ipc/handlers/log.handler';
import { registerBackupHandlers } from './ipc/handlers/backup.handler';
import { registerCatalogHandlers } from './ipc/handlers/catalog.handler';
import { registerOrderHandlers } from './ipc/handlers/order.handler';
import { registerPrinterHandlers } from './ipc/handlers/printer.handler';
import { registerMemberHandlers } from './ipc/handlers/member.handler';
import { registerOpsHandlers } from './ipc/handlers/ops.handler';
import { registerFinanceHandlers } from './ipc/handlers/finance.handler';
import { registerReportHandlers } from './ipc/handlers/report.handler';
import { seedDefaultCatalogIfNeeded } from './db/seed/defaultCatalog';
import { seedDefaultMemberRulesIfNeeded } from './services/member.service';
import { seedDefaultRacksIfNeeded } from './services/rack.service';
import { authService } from './services/auth.service';
import { backupService } from './services/backup.service';
import { lanServer } from './server/lanServer';

let mainWindow: BrowserWindow | null = null;
let dbHealthy = true;
let dbIntegrityMessages: string[] = [];
let quitBackupDone = false;

function findLatestBackupFile(backupDir: string): string | null {
  if (!existsSync(backupDir)) return null;
  const files = readdirSync(backupDir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => {
      const fullPath = join(backupDir, f);
      return { fullPath, mtimeMs: statSync(fullPath).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files[0]?.fullPath ?? null;
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1366,
    minHeight: 768,
    show: false,
    title: '洗衣店收银系统',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged
    }
  });

  Menu.setApplicationMenu(null);

  win.on('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    logger.error('渲染进程异常退出，准备自动重载', details);
    if (!win.isDestroyed()) {
      win.reload();
    }
  });

  win.webContents.on('unresponsive', () => {
    logger.warn('主窗口渲染进程无响应');
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  return win;
}

function setupGlobalErrorHandlers(): void {
  process.on('uncaughtException', (error) => {
    logger.error('主进程未捕获异常 (uncaughtException):', error);
    if (app.isReady()) {
      dialog.showErrorBox(
        '系统运行异常',
        `系统遇到未预期错误，已自动记录日志。\n如问题持续，请联系管理员。\n\n详情：${error.message}`
      );
    }
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('主进程未处理 Promise 拒绝 (unhandledRejection):', reason);
  });
}

async function bootstrapDatabase(): Promise<void> {
  const paths = getAppPaths();
  const { sqlite, db, dbPath } = openDatabase(paths.dbPath);

  // 启动时执行 PRAGMA quick_check 检测数据库完整性
  const check = checkDatabaseIntegrity(sqlite, false);
  dbHealthy = check.ok;
  dbIntegrityMessages = check.messages;

  if (!check.ok) {
    logger.error('数据库完整性检查失败 (quick_check):', check.messages);
    const latestBackup = findLatestBackupFile(paths.backupDir);
    const choice = await dialog.showMessageBox({
      type: 'error',
      title: '数据库完整性异常',
      message: '检测到本地数据库可能已损坏，是否立即从最近的备份恢复？',
      detail: latestBackup
        ? `最近备份文件：${latestBackup}\n异常信息：${check.messages.join('\n')}`
        : `未找到自动备份文件，请选择手动备份恢复。\n异常信息：${check.messages.join('\n')}`,
      buttons: latestBackup ? ['从最近备份恢复', '手动选择备份文件', '忽略并继续'] : ['手动选择备份文件', '忽略并继续']
    });

    if (latestBackup && choice.response === 0) {
      await backupService.restoreFromFile(latestBackup, { reopenAfterRestore: false });
      app.relaunch();
      app.exit(0);
      return;
    }

    const manualIndex = latestBackup ? 1 : 0;
    if (choice.response === manualIndex) {
      const picked = await dialog.showOpenDialog({
        title: '选择备份文件恢复',
        properties: ['openFile'],
        filters: [{ name: '收银系统备份', extensions: ['db', 'zip'] }]
      });
      if (!picked.canceled && picked.filePaths[0]) {
        await backupService.restoreFromFile(picked.filePaths[0], { reopenAfterRestore: false });
        app.relaunch();
        app.exit(0);
        return;
      }
    }
  }

  // 执行数据库迁移（迁移前自动备份）
  const migrationsFolder = resolveMigrationsFolder(app.isPackaged, process.resourcesPath);
  try {
    const res = await runMigrations({
      sqlite,
      db,
      dbPath,
      migrationsFolder,
      backupDir: paths.backupDir
    });
    if (res.pendingCount > 0) {
      logger.info('数据库迁移完成', res);
    }
    const seedRes = seedDefaultCatalogIfNeeded();
    if (seedRes.seeded) {
      logger.info('默认商品价格表初始化完成', seedRes);
    }
    const memberSeedRes = seedDefaultMemberRulesIfNeeded();
    if (memberSeedRes.seeded) {
      logger.info('默认会员等级与充值规则初始化完成', memberSeedRes);
    }
    const rackSeedRes = seedDefaultRacksIfNeeded();
    if (rackSeedRes.seeded) {
      logger.info('默认格架初始化完成', rackSeedRes);
    }
  } catch (err) {
    logger.error('数据库迁移失败', err);
    dialog.showErrorBox(
      '数据库升级失败',
      `升级数据库结构时出错，系统已自动回滚并保留迁移前备份。\n\n详情：${(err as Error).message}`
    );
    throw err;
  }

  // 每日首次启动自动备份
  if (!backupService.hasTodayStartupBackup()) {
    void backupService.backupNow('auto_startup').catch((err) => {
      logger.error('每日首次启动自动备份失败:', err);
    });
  }
}

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  setupGlobalErrorHandlers();

  app.whenReady().then(async () => {
    getAppPaths();
    initLogger();

    try {
      await bootstrapDatabase();
    } catch (err) {
      logger.error('数据库启动初始化失败:', err);
      dialog.showErrorBox(
        '数据库初始化失败',
        `应用启动时数据库初始化异常：\n\n${(err as Error)?.stack || String(err)}`
      );
      app.quit();
      return;
    }

    configureIpcRegistry({
      logger,
      sessionProvider: {
        getSession: () => authService.getSession(),
        consumeAuthToken: (token, permission) => authService.consumeAuthToken(token, permission)
      }
    });

    registerAuthAndStaffHandlers(() => ({ dbHealthy, dbIntegrityMessages }));
    registerSettingHandlers();
    registerLogHandlers();
    registerBackupHandlers();
    registerCatalogHandlers();
    registerOrderHandlers();
    registerPrinterHandlers();
    registerMemberHandlers();
    registerOpsHandlers();
    registerFinanceHandlers();
    registerReportHandlers();

    void lanServer.start({ appVersion: app.getVersion() }).catch((err) => {
      logger.error('局域网手机端同步服务启动失败（不影响桌面端使用）:', err);
    });

    mainWindow = createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  });

  // 应用退出前自动备份（最多等待 10 秒，超时强制退出避免卡死）
  app.on('before-quit', (event) => {
    if (quitBackupDone) return;
    event.preventDefault();
    quitBackupDone = true;

    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 10000));
    const backupTask = backupService
      .backupNow('auto_quit')
      .then(() => {
        logger.info('应用退出前自动备份完成');
      })
      .catch((err) => {
        logger.error('应用退出前自动备份失败:', err);
      });

    void Promise.race([backupTask, timeout]).finally(async () => {
      await lanServer.stop().catch(() => undefined);
      closeDatabase();
      app.quit();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
