import { toPlainPayload, unwrapResult, type CallOptions } from './client';
import type {
  AuthorizeDTO,
  CreateStaffDTO,
  InitSetupDTO,
  LoginDTO,
  OperationLogQuery,
  ResetPinDTO,
  RestoreBackupDTO,
  ToggleStaffStatusDTO,
  UpdateSettingDTO,
  UpdateStaffDTO
} from '@shared/ipc';

export const authApi = {
  bootstrapStatus: (opts?: CallOptions) => unwrapResult(window.api.auth.bootstrapStatus(), opts),
  initSetup: (dto: InitSetupDTO, opts?: CallOptions) =>
    unwrapResult(window.api.auth.initSetup(toPlainPayload(dto)), opts),
  loginList: (opts?: CallOptions) => unwrapResult(window.api.auth.loginList(), opts),
  login: (dto: LoginDTO, opts?: CallOptions) =>
    unwrapResult(window.api.auth.login(toPlainPayload(dto)), opts),
  logout: (opts?: CallOptions) => unwrapResult(window.api.auth.logout(), opts),
  lock: (opts?: CallOptions) => unwrapResult(window.api.auth.lock(), opts),
  unlock: (pin: string, opts?: CallOptions) => unwrapResult(window.api.auth.unlock(pin), opts),
  current: (opts?: CallOptions) => unwrapResult(window.api.auth.current(), opts),
  authorize: (dto: AuthorizeDTO, opts?: CallOptions) =>
    unwrapResult(window.api.auth.authorize(toPlainPayload(dto)), opts)
};

export const staffApi = {
  list: (includeDisabled = true, opts?: CallOptions) =>
    unwrapResult(window.api.staff.list(includeDisabled), opts),
  create: (dto: CreateStaffDTO, opts?: CallOptions) =>
    unwrapResult(window.api.staff.create(toPlainPayload(dto)), opts),
  update: (dto: UpdateStaffDTO, opts?: CallOptions) =>
    unwrapResult(window.api.staff.update(toPlainPayload(dto)), opts),
  resetPin: (dto: ResetPinDTO, opts?: CallOptions) =>
    unwrapResult(window.api.staff.resetPin(toPlainPayload(dto)), opts),
  toggleStatus: (dto: ToggleStaffStatusDTO, opts?: CallOptions) =>
    unwrapResult(window.api.staff.toggleStatus(toPlainPayload(dto)), opts)
};

export const settingApi = {
  getAll: (opts?: CallOptions) => unwrapResult(window.api.setting.getAll(), opts),
  update: (dto: UpdateSettingDTO, opts?: CallOptions) =>
    unwrapResult(window.api.setting.update(toPlainPayload(dto)), opts),
  getSystemInfo: (opts?: CallOptions) => unwrapResult(window.api.setting.getSystemInfo(), opts),
  openPath: (target: 'data' | 'logs' | 'backups' | 'photos', opts?: CallOptions) =>
    unwrapResult(window.api.setting.openPath(target), opts),
  pickDirectory: (opts?: CallOptions) => unwrapResult(window.api.setting.pickDirectory(), opts)
};

export const logApi = {
  query: (query: OperationLogQuery, opts?: CallOptions) =>
    unwrapResult(window.api.log.query(toPlainPayload(query)), opts)
};

export const backupApi = {
  list: (opts?: CallOptions) => unwrapResult(window.api.backup.list(), opts),
  now: (reason?: string, opts?: CallOptions) => unwrapResult(window.api.backup.now(reason), opts),
  exportZip: (opts?: CallOptions) => unwrapResult(window.api.backup.exportZip(), opts),
  restore: (dto?: RestoreBackupDTO, opts?: CallOptions) =>
    unwrapResult(window.api.backup.restore(dto ? toPlainPayload(dto) : undefined), opts)
};
