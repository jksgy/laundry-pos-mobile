import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureIpcRegistry, wrapHandler } from '@main/ipc/registry';
import { AppError, ERROR_CODES, type StaffVO } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';

const mockClerk: StaffVO = {
  id: 2,
  name: '小王',
  role: 'clerk',
  permissions: [PERMISSIONS.ORDER_CREATE],
  avatar: null,
  status: 'active',
  createdAt: '2026-12-21 10:00:00',
  updatedAt: '2026-12-21 10:00:00'
};

describe('IPC Registry 统一拦截与错误处理', () => {
  const errorLogger = vi.fn();

  beforeEach(() => {
    errorLogger.mockReset();
    configureIpcRegistry({
      logger: { error: errorLogger },
      sessionProvider: {
        getSession: () => ({ staff: mockClerk, locked: false }),
        consumeAuthToken: (token, permission) => {
          if (token === 'valid-token' && permission === PERMISSIONS.ORDER_EDIT_PRICE) {
            return { authorizerId: 1 };
          }
          throw new AppError(ERROR_CODES.AUTH_005, '授权令牌无效');
        }
      }
    });
  });

  it('成功分支应返回 { success: true, data }', async () => {
    const fn = wrapHandler('test:ok', (payload: { value: number }) => payload.value * 2);
    const res = await fn(null, { value: 21 });
    expect(res).toEqual({ success: true, data: 42 });
  });

  it('业务错误 AppError 应原样返回错误码与消息且不触发未知错误日志', async () => {
    const fn = wrapHandler('test:bizErr', () => {
      throw new AppError(ERROR_CODES.ORDER_003, '订单已作废');
    });
    const res = await fn(null, undefined);
    expect(res).toEqual({
      success: false,
      error: {
        code: ERROR_CODES.ORDER_003,
        message: '订单已作废',
        details: undefined
      }
    });
    expect(errorLogger).not.toHaveBeenCalled();
  });

  it('未知异常应写日志并返回通用提示 SYS_001', async () => {
    const fn = wrapHandler('test:unknown', () => {
      throw new Error('sqlite disk full internal stack');
    });
    const res = await fn(null, undefined);
    expect(res).toEqual({
      success: false,
      error: {
        code: ERROR_CODES.SYS_001,
        message: '系统错误，请联系管理员'
      }
    });
    expect(errorLogger).toHaveBeenCalledTimes(1);
  });

  it('权限不足时未带授权令牌应被拦截，携带有效令牌则放行并注入 authorizerId', async () => {
    const fn = wrapHandler(
      'order:editPrice',
      (_payload: { authToken?: string }, ctx) => ({ authorizerId: ctx.authorizerId }),
      { permission: PERMISSIONS.ORDER_EDIT_PRICE }
    );

    const denied = await fn(null, {});
    expect(denied.success).toBe(false);
    if (!denied.success) {
      expect(denied.error.code).toBe(ERROR_CODES.AUTH_004);
    }

    const allowed = await fn(null, { authToken: 'valid-token' });
    expect(allowed).toEqual({ success: true, data: { authorizerId: 1 } });
  });
});
