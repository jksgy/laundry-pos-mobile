import { app } from 'electron';
import { existsSync, mkdirSync } from 'fs';
import { join } from 'path';

export interface AppPaths {
  userData: string;
  dataDir: string;
  dbPath: string;
  backupDir: string;
  photoDir: string;
  logDir: string;
}

let cachedPaths: AppPaths | null = null;

/**
 * 获取并确保应用所需的全部本地数据目录存在
 * 数据库与业务数据存放在 userData 下，避免覆盖安装丢失
 */
export function getAppPaths(customRoot?: string): AppPaths {
  if (cachedPaths && !customRoot) {
    return cachedPaths;
  }

  const userData = customRoot ?? app.getPath('userData');
  const dataDir = join(userData, 'data');
  const backupDir = join(userData, 'backups');
  const photoDir = join(userData, 'photos');
  const logDir = join(userData, 'logs');
  const dbPath = join(dataDir, 'laundry.db');

  for (const dir of [userData, dataDir, backupDir, photoDir, logDir]) {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  const paths: AppPaths = {
    userData,
    dataDir,
    dbPath,
    backupDir,
    photoDir,
    logDir
  };

  if (!customRoot) {
    cachedPaths = paths;
  }
  return paths;
}
