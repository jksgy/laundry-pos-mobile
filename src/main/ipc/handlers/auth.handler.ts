import { registerHandler } from '@main/ipc/registry';
import { authService } from '@main/services/auth.service';
import { staffService } from '@main/services/staff.service';
import { settingService } from '@main/services/setting.service';
import { detectSystemClockRollback } from '@main/services/health.service';
import {
  IPC_CHANNELS,
  type AuthorizeDTO,
  type CreateStaffDTO,
  type InitSetupDTO,
  type LoginDTO,
  type ResetPinDTO,
  type ToggleStaffStatusDTO,
  type UpdateStaffDTO
} from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';

export interface BootstrapHealthInfo {
  dbHealthy: boolean;
  dbIntegrityMessages: string[];
}

export function registerAuthAndStaffHandlers(getHealth: () => BootstrapHealthInfo): void {
  registerHandler(
    IPC_CHANNELS.AUTH_BOOTSTRAP_STATUS,
    () => {
      const health = getHealth();
      const initialized = staffService.countAll() > 0;
      const shopName = settingService.get('shopName');
      return {
        initialized,
        shopName,
        dbHealthy: health.dbHealthy,
        dbIntegrityMessages: health.dbIntegrityMessages,
        clockSkewWarning: detectSystemClockRollback()
      };
    },
    { public: true }
  );

  registerHandler<InitSetupDTO, ReturnType<typeof authService.initSetup>>(
    IPC_CHANNELS.AUTH_INIT_SETUP,
    (dto) => authService.initSetup(dto),
    { public: true }
  );

  registerHandler(IPC_CHANNELS.AUTH_LOGIN_LIST, () => staffService.listLoginCards(), {
    public: true
  });

  registerHandler<LoginDTO, ReturnType<typeof authService.login>>(
    IPC_CHANNELS.AUTH_LOGIN,
    (dto) => authService.login(dto.staffId, dto.pin),
    { public: true }
  );

  registerHandler(IPC_CHANNELS.AUTH_LOGOUT, () => authService.logout(), {
    allowWhenLocked: true
  });

  registerHandler(IPC_CHANNELS.AUTH_LOCK, () => authService.lock());

  registerHandler<{ pin: string }, void>(
    IPC_CHANNELS.AUTH_UNLOCK,
    (payload) => authService.unlock(payload.pin),
    { public: true, allowWhenLocked: true }
  );

  registerHandler(IPC_CHANNELS.AUTH_CURRENT, () => authService.getSession(), {
    public: true,
    allowWhenLocked: true
  });

  registerHandler<AuthorizeDTO, ReturnType<typeof authService.issueAuthToken>>(
    IPC_CHANNELS.AUTH_AUTHORIZE,
    (dto) => authService.issueAuthToken(dto)
  );

  // ==================== 员工管理 ====================

  registerHandler<{ includeDisabled?: boolean }, ReturnType<typeof staffService.list>>(
    IPC_CHANNELS.STAFF_LIST,
    (payload) => staffService.list(payload?.includeDisabled ?? true),
    { permission: PERMISSIONS.STAFF_MANAGE }
  );

  registerHandler<CreateStaffDTO, ReturnType<typeof staffService.create>>(
    IPC_CHANNELS.STAFF_CREATE,
    (dto, ctx) =>
      staffService.create(dto, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.STAFF_MANAGE }
  );

  registerHandler<UpdateStaffDTO, ReturnType<typeof staffService.update>>(
    IPC_CHANNELS.STAFF_UPDATE,
    (dto, ctx) =>
      staffService.update(dto, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.STAFF_MANAGE }
  );

  registerHandler<ResetPinDTO, void>(
    IPC_CHANNELS.STAFF_RESET_PIN,
    (dto, ctx) =>
      staffService.resetPin(dto.staffId, dto.newPin, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.STAFF_MANAGE }
  );

  registerHandler<ToggleStaffStatusDTO, void>(
    IPC_CHANNELS.STAFF_TOGGLE_STATUS,
    (dto, ctx) =>
      staffService.toggleStatus(dto.staffId, dto.status, {
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.STAFF_MANAGE }
  );
}
