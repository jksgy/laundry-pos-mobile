import { app, dialog } from 'electron';
import dayjs from 'dayjs';
import { registerHandler } from '@main/ipc/registry';
import { backupService } from '@main/services/backup.service';
import {
  IPC_CHANNELS,
  type BackupListVO,
  type BackupRecordVO,
  type RestoreBackupDTO
} from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';

export function registerBackupHandlers(): void {
  registerHandler<void, BackupListVO>(IPC_CHANNELS.BACKUP_LIST, () => backupService.list());

  registerHandler<{ reason?: string }, BackupRecordVO>(IPC_CHANNELS.BACKUP_NOW, () =>
    backupService.backupNow('manual')
  );

  registerHandler<void, { filePath: string; fileSize: number } | null>(
    IPC_CHANNELS.BACKUP_EXPORT_ZIP,
    async (_payload, ctx) => {
      const defaultName = `laundry_backup_${dayjs().format('YYYYMMDD_HHmmss')}.zip`;
      const res = await dialog.showSaveDialog({
        title: '导出完整备份包（数据库 + 照片）',
        defaultPath: defaultName,
        filters: [{ name: '备份压缩包', extensions: ['zip'] }]
      });
      if (res.canceled || !res.filePath) {
        return null;
      }
      return backupService.exportFullBackupZip(res.filePath, {
        staffId: ctx.currentStaff?.id
      });
    },
    { permission: PERMISSIONS.BACKUP_RESTORE }
  );

  registerHandler<RestoreBackupDTO, { relaunching: boolean }>(
    IPC_CHANNELS.BACKUP_RESTORE,
    async (dto, ctx) => {
      let targetFile = dto?.filePath;
      if (!targetFile) {
        const picked = await dialog.showOpenDialog({
          title: '选择要恢复的备份文件（.db 或 .zip）',
          properties: ['openFile'],
          filters: [
            { name: '收银系统备份文件', extensions: ['db', 'zip'] },
            { name: '所有文件', extensions: ['*'] }
          ]
        });
        if (picked.canceled || picked.filePaths.length === 0) {
          return { relaunching: false };
        }
        targetFile = picked.filePaths[0];
      }

      await backupService.restoreFromFile(targetFile, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId,
        reopenAfterRestore: false
      });

      // 延迟 300ms 重启应用，确保 IPC 响应已返回渲染进程
      setTimeout(() => {
        app.relaunch();
        app.exit(0);
      }, 300);

      return { relaunching: true };
    },
    { permission: PERMISSIONS.BACKUP_RESTORE }
  );
}
