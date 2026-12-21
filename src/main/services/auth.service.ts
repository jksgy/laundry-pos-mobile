import { randomBytes } from 'crypto';
import dayjs from 'dayjs';
import { transaction } from '@main/db';
import {
  AppError,
  ERROR_CODES,
  type AuthorizeDTO,
  type AuthorizeResultVO,
  type InitSetupDTO,
  type SessionStateVO,
  type StaffVO
} from '@shared/ipc';
import { hasPermission, type Permission } from '@shared/permissions';
import { staffService } from './staff.service';
import { settingService } from './setting.service';
import { operationLogService } from './operationLog.service';

const AUTH_TOKEN_TTL_MS = 60 * 1000;

interface IssuedAuthToken {
  token: string;
  permission: Permission;
  authorizerId: number;
  authorizerName: string;
  expiresAtMs: number;
  used: boolean;
}

let currentStaffId: number | null = null;
let isLocked = false;
const authTokens = new Map<string, IssuedAuthToken>();

function pruneExpiredTokens(nowMs: number): void {
  for (const [token, record] of authTokens.entries()) {
    if (record.used || record.expiresAtMs <= nowMs) {
      authTokens.delete(token);
    }
  }
}

export const authService = {
  /**
   * 首次运行引导初始化：保存店铺信息 + 创建首位店长
   */
  initSetup(dto: InitSetupDTO): StaffVO {
    if (staffService.countAll() > 0) {
      throw new AppError(ERROR_CODES.SYS_002, '系统已完成初始化，请直接登录');
    }
    const shopName = dto.shopName.trim();
    const managerName = dto.managerName.trim();
    if (!shopName) {
      throw new AppError(ERROR_CODES.SYS_002, '店铺名称不能为空');
    }
    if (!managerName) {
      throw new AppError(ERROR_CODES.SYS_002, '店长姓名不能为空');
    }

    const manager = transaction(() => {
      settingService.update(
        {
          shopName,
          shopPhone: dto.shopPhone.trim(),
          shopAddress: dto.shopAddress.trim()
        },
        { skipLog: true }
      );
      return staffService.create(
        {
          name: managerName,
          pin: dto.pin,
          role: 'manager'
        },
        { skipLog: true }
      );
    });

    operationLogService.log({
      staffId: manager.id,
      action: 'SYSTEM_INIT',
      targetType: 'system',
      after: { shopName, managerName },
      remark: '完成首次运行引导初始化'
    });

    return manager;
  },

  login(staffId: number, pin: string, nowMs = Date.now()): StaffVO {
    const staffVo = staffService.verifyStaffPin(staffId, pin, nowMs);
    currentStaffId = staffVo.id;
    isLocked = false;

    operationLogService.log({
      staffId: staffVo.id,
      action: 'AUTH_LOGIN',
      targetType: 'staff',
      targetId: staffVo.id,
      remark: `${staffVo.name} 登录系统`
    });

    return staffVo;
  },

  logout(): void {
    const prevId = currentStaffId;
    const prevStaff = prevId ? staffService.getById(prevId) : null;
    currentStaffId = null;
    isLocked = false;
    authTokens.clear();

    if (prevStaff) {
      operationLogService.log({
        staffId: prevStaff.id,
        action: 'AUTH_LOGOUT',
        targetType: 'staff',
        targetId: prevStaff.id,
        remark: `${prevStaff.name} 退出登录`
      });
    }
  },

  lock(): void {
    if (currentStaffId !== null) {
      isLocked = true;
    }
  },

  unlock(pin: string, nowMs = Date.now()): void {
    if (currentStaffId === null) {
      throw new AppError(ERROR_CODES.AUTH_003, '当前无登录会话，请重新登录');
    }
    staffService.verifyStaffPin(currentStaffId, pin, nowMs);
    isLocked = false;
  },

  getSession(): SessionStateVO {
    if (currentStaffId === null) {
      return { staff: null, locked: false };
    }
    const staffVo = staffService.getById(currentStaffId);
    if (!staffVo || staffVo.status !== 'active') {
      currentStaffId = null;
      isLocked = false;
      return { staff: null, locked: false };
    }
    return { staff: staffVo, locked: isLocked };
  },

  /**
   * 签发一次性店长临时授权令牌（60 秒有效、仅可用一次、绑定权限点）
   */
  issueAuthToken(dto: AuthorizeDTO, nowMs = Date.now()): AuthorizeResultVO {
    pruneExpiredTokens(nowMs);

    const authorizer = staffService.verifyStaffPin(dto.staffId, dto.pin, nowMs);
    if (!hasPermission(authorizer.role, authorizer.permissions, dto.permission)) {
      throw new AppError(ERROR_CODES.AUTH_004, `${authorizer.name} 不具备该操作权限，无法授权`);
    }

    const token = randomBytes(24).toString('hex');
    const expiresAtMs = nowMs + AUTH_TOKEN_TTL_MS;
    const expiresAt = dayjs(expiresAtMs).format('YYYY-MM-DD HH:mm:ss');

    authTokens.set(token, {
      token,
      permission: dto.permission,
      authorizerId: authorizer.id,
      authorizerName: authorizer.name,
      expiresAtMs,
      used: false
    });

    operationLogService.log({
      staffId: currentStaffId,
      authorizerId: authorizer.id,
      action: 'AUTH_GRANT',
      targetType: 'permission',
      targetId: dto.permission,
      remark: `${authorizer.name} 临时授权权限点 ${dto.permission}`
    });

    return {
      authToken: token,
      expiresAt,
      authorizerId: authorizer.id,
      authorizerName: authorizer.name
    };
  },

  /**
   * 核销一次性授权令牌
   */
  consumeAuthToken(
    token: string,
    requiredPermission: Permission,
    nowMs = Date.now()
  ): { authorizerId: number; authorizerName: string } {
    const record = authTokens.get(token);
    if (!record) {
      throw new AppError(ERROR_CODES.AUTH_005, '授权令牌无效或已失效');
    }
    if (record.used) {
      authTokens.delete(token);
      throw new AppError(ERROR_CODES.AUTH_005, '授权令牌已被使用，请重新授权');
    }
    if (nowMs > record.expiresAtMs) {
      authTokens.delete(token);
      throw new AppError(ERROR_CODES.AUTH_005, '授权令牌已过期，请重新授权');
    }
    if (record.permission !== requiredPermission) {
      throw new AppError(ERROR_CODES.AUTH_005, '授权令牌权限不匹配');
    }

    record.used = true;
    authTokens.delete(token);
    return {
      authorizerId: record.authorizerId,
      authorizerName: record.authorizerName
    };
  },

  /** 仅供测试清理内存会话状态 */
  resetStateForTest(): void {
    currentStaffId = null;
    isLocked = false;
    authTokens.clear();
  }
};
