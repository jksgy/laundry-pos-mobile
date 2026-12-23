import { app, dialog, shell } from 'electron';
import { registerHandler } from '@main/ipc/registry';
import { getAppPaths } from '@main/paths';
import { settingService } from '@main/services/setting.service';
import { lanServer } from '@main/server/lanServer';
import {
  IPC_CHANNELS,
  type LanServerStatusVO,
  type SystemInfoVO,
  type UpdateSettingDTO
} from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';
import type { AppSettings } from '@shared/settings';

export function registerSettingHandlers(): void {
  registerHandler<void, AppSettings>(IPC_CHANNELS.SETTING_GET_ALL, () => settingService.getAll());

  registerHandler<UpdateSettingDTO, AppSettings>(
    IPC_CHANNELS.SETTING_UPDATE,
    (dto, ctx) => {
      const updated = settingService.update(dto.patch, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      });
      if (dto.patch.autoLaunchOnBoot !== undefined && app.isPackaged) {
        app.setLoginItemSettings({ openAtLogin: Boolean(dto.patch.autoLaunchOnBoot) });
      }
      return updated;
    },
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<void, SystemInfoVO>(IPC_CHANNELS.SETTING_GET_SYSTEM_INFO, () => {
    const paths = getAppPaths();
    return {
      version: app.getVersion(),
      dbPath: paths.dbPath,
      logDir: paths.logDir,
      photoDir: paths.photoDir,
      backupDir: paths.backupDir
    };
  });

  registerHandler<{ target: 'data' | 'logs' | 'backups' | 'photos' }, void>(
    IPC_CHANNELS.SETTING_OPEN_PATH,
    async (payload) => {
      const paths = getAppPaths();
      const map = {
        data: paths.dataDir,
        logs: paths.logDir,
        backups: paths.backupDir,
        photos: paths.photoDir
      };
      await shell.openPath(map[payload.target]);
    }
  );

  registerHandler<void, string | null>(
    IPC_CHANNELS.SETTING_PICK_DIRECTORY,
    async () => {
      const res = await dialog.showOpenDialog({
        properties: ['openDirectory', 'createDirectory'],
        title: '选择第二备份目录'
      });
      if (res.canceled || res.filePaths.length === 0) {
        return null;
      }
      return res.filePaths[0];
    },
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<void, LanServerStatusVO>(IPC_CHANNELS.LAN_STATUS, () => lanServer.getStatus());
}
