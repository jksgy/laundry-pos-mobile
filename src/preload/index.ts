import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  type AuthorizeDTO,
  type AuthorizeResultVO,
  type BackupListVO,
  type BackupRecordVO,
  type BootstrapStatusVO,
  type CreateStaffDTO,
  type InitSetupDTO,
  type LoginDTO,
  type OperationLogQuery,
  type OperationLogVO,
  type PageResult,
  type ResetPinDTO,
  type RestoreBackupDTO,
  type Result,
  type SessionStateVO,
  type StaffLoginCardVO,
  type StaffVO,
  type SystemInfoVO,
  type ToggleStaffStatusDTO,
  type UpdateSettingDTO,
  type UpdateStaffDTO
} from '@shared/ipc';
import type { AppSettings } from '@shared/settings';

function invoke<T>(channel: string, payload?: unknown): Promise<Result<T>> {
  return ipcRenderer.invoke(channel, payload) as Promise<Result<T>>;
}

export const api = {
  auth: {
    bootstrapStatus: (): Promise<Result<BootstrapStatusVO>> =>
      invoke(IPC_CHANNELS.AUTH_BOOTSTRAP_STATUS),
    initSetup: (dto: InitSetupDTO): Promise<Result<StaffVO>> =>
      invoke(IPC_CHANNELS.AUTH_INIT_SETUP, dto),
    loginList: (): Promise<Result<StaffLoginCardVO[]>> => invoke(IPC_CHANNELS.AUTH_LOGIN_LIST),
    login: (dto: LoginDTO): Promise<Result<StaffVO>> => invoke(IPC_CHANNELS.AUTH_LOGIN, dto),
    logout: (): Promise<Result<void>> => invoke(IPC_CHANNELS.AUTH_LOGOUT),
    lock: (): Promise<Result<void>> => invoke(IPC_CHANNELS.AUTH_LOCK),
    unlock: (pin: string): Promise<Result<void>> => invoke(IPC_CHANNELS.AUTH_UNLOCK, { pin }),
    current: (): Promise<Result<SessionStateVO>> => invoke(IPC_CHANNELS.AUTH_CURRENT),
    authorize: (dto: AuthorizeDTO): Promise<Result<AuthorizeResultVO>> =>
      invoke(IPC_CHANNELS.AUTH_AUTHORIZE, dto)
  },
  staff: {
    list: (includeDisabled = true): Promise<Result<StaffVO[]>> =>
      invoke(IPC_CHANNELS.STAFF_LIST, { includeDisabled }),
    create: (dto: CreateStaffDTO): Promise<Result<StaffVO>> =>
      invoke(IPC_CHANNELS.STAFF_CREATE, dto),
    update: (dto: UpdateStaffDTO): Promise<Result<StaffVO>> =>
      invoke(IPC_CHANNELS.STAFF_UPDATE, dto),
    resetPin: (dto: ResetPinDTO): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.STAFF_RESET_PIN, dto),
    toggleStatus: (dto: ToggleStaffStatusDTO): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.STAFF_TOGGLE_STATUS, dto)
  },
  setting: {
    getAll: (): Promise<Result<AppSettings>> => invoke(IPC_CHANNELS.SETTING_GET_ALL),
    update: (dto: UpdateSettingDTO): Promise<Result<AppSettings>> =>
      invoke(IPC_CHANNELS.SETTING_UPDATE, dto),
    getSystemInfo: (): Promise<Result<SystemInfoVO>> => invoke(IPC_CHANNELS.SETTING_GET_SYSTEM_INFO),
    openPath: (target: 'data' | 'logs' | 'backups' | 'photos'): Promise<Result<void>> =>
      invoke(IPC_CHANNELS.SETTING_OPEN_PATH, { target }),
    pickDirectory: (): Promise<Result<string | null>> => invoke(IPC_CHANNELS.SETTING_PICK_DIRECTORY)
  },
  log: {
    query: (query: OperationLogQuery): Promise<Result<PageResult<OperationLogVO>>> =>
      invoke(IPC_CHANNELS.LOG_QUERY, query)
  },
  backup: {
    list: (): Promise<Result<BackupListVO>> => invoke(IPC_CHANNELS.BACKUP_LIST),
    now: (reason?: string): Promise<Result<BackupRecordVO>> =>
      invoke(IPC_CHANNELS.BACKUP_NOW, { reason }),
    exportZip: (): Promise<Result<{ filePath: string; fileSize: number } | null>> =>
      invoke(IPC_CHANNELS.BACKUP_EXPORT_ZIP),
    restore: (dto?: RestoreBackupDTO): Promise<Result<{ relaunching: boolean }>> =>
      invoke(IPC_CHANNELS.BACKUP_RESTORE, dto ?? {})
  }
};

export type ElectronApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
