import { registerHandler } from '@main/ipc/registry';
import { operationLogService } from '@main/services/operationLog.service';
import {
  IPC_CHANNELS,
  type OperationLogQuery,
  type OperationLogVO,
  type PageResult
} from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';

export function registerLogHandlers(): void {
  registerHandler<OperationLogQuery, PageResult<OperationLogVO>>(
    IPC_CHANNELS.LOG_QUERY,
    (query) => operationLogService.query(query),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );
}
