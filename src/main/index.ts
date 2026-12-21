import { app, BrowserWindow, dialog, Menu } from 'electron';
import { join } from 'path';
import { getAppPaths } from './paths';
import { initLogger, logger } from './logger';

let mainWindow: BrowserWindow | null = null;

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

  // 禁用默认顶部菜单栏
  Menu.setApplicationMenu(null);

  win.on('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  // 渲染进程崩溃自动重载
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

// 单实例锁：重复打开时聚焦已有窗口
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

  app.whenReady().then(() => {
    getAppPaths();
    initLogger();
    mainWindow = createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
