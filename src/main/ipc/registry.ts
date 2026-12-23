import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import {
  AppError,
  ERROR_CODES,
  type AuthorizedPayload,
  type Result,
  type StaffVO
} from '@shared/ipc';
import { hasPermission, type Permission } from '@shared/permissions';

export interface HandlerContext {
  event: IpcMainInvokeEvent | null;
  currentStaff: StaffVO | null;
  authorizerId: number | null;
}

export interface RegisterHandlerOptions {
  /** 是否公开接口（未登录也可调用） */
  public?: boolean;
  /** 锁屏时是否允许调用 */
  allowWhenLocked?: boolean;
  /** 所需细粒度权限点 */
  permission?: Permission;
}

export interface SessionProvider {
  getSession: () => { staff: StaffVO | null; locked: boolean };
  consumeAuthToken: (token: string, permission: Permission) => { authorizerId: number };
}

export interface LoggerLike {
  error: (...args: unknown[]) => void;
}

export type IpcHandlerFn<TInput, TOutput> = (
  payload: TInput,
  ctx: HandlerContext
) => Promise<TOutput> | TOutput;

interface RegisteredHandlerEntry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: IpcHandlerFn<any, any>;
  options: RegisterHandlerOptions;
}

const registeredHandlers = new Map<string, RegisteredHandlerEntry>();

let sessionProvider: SessionProvider = {
  getSession: () => ({ staff: null, locked: false }),
  consumeAuthToken: () => {
    throw new AppError(ERROR_CODES.AUTH_005, '授权服务未就绪');
  }
};

let registryLogger: LoggerLike = {
  error: (...args: unknown[]) => {
    console.error(...args);
  }
};

export function configureIpcRegistry(options: {
  sessionProvider?: SessionProvider;
  logger?: LoggerLike;
}): void {
  if (options.sessionProvider) {
    sessionProvider = options.sessionProvider;
  }
  if (options.logger) {
    registryLogger = options.logger;
  }
}

/**
 * 包装单个 IPC 处理器，执行会话/权限/授权令牌校验以及统一异常转换
 */
export function wrapHandler<TInput, TOutput>(
  channel: string,
  handler: IpcHandlerFn<TInput, TOutput>,
  options: RegisterHandlerOptions = {}
): (event: IpcMainInvokeEvent | null, payload: TInput) => Promise<Result<TOutput>> {
  return async (event, payload): Promise<Result<TOutput>> => {
    try {
      const { staff, locked } = sessionProvider.getSession();
      let authorizerId: number | null = null;

      if (!options.public) {
        if (!staff) {
          throw new AppError(ERROR_CODES.AUTH_003, '请先登录收银系统');
        }
        if (locked && !options.allowWhenLocked) {
          throw new AppError(ERROR_CODES.AUTH_003, '系统已锁屏，请先输入 PIN 解锁');
        }
      }

      if (options.permission) {
        if (!staff) {
          throw new AppError(ERROR_CODES.AUTH_003, '请先登录收银系统');
        }
        const allowed = hasPermission(staff.role, staff.permissions, options.permission);
        if (!allowed) {
          const authToken =
            payload && typeof payload === 'object'
              ? (payload as AuthorizedPayload).authToken
              : undefined;

          if (!authToken) {
            throw new AppError(ERROR_CODES.AUTH_004, '当前账号无此操作权限，需要店长临时授权');
          }
          const consumed = sessionProvider.consumeAuthToken(authToken, options.permission);
          authorizerId = consumed.authorizerId;
        }
      }

      const data = await handler(payload, {
        event,
        currentStaff: staff,
        authorizerId
      });
      return { success: true, data };
    } catch (err) {
      if (err instanceof AppError) {
        return {
          success: false,
          error: {
            code: err.code,
            message: err.message,
            details: err.details
          }
        };
      }

      registryLogger.error(`[IPC:${channel}] 未预期异常:`, err);
      return {
        success: false,
        error: {
          code: ERROR_CODES.SYS_001,
          message: '系统错误，请联系管理员'
        }
      };
    }
  };
}

/**
 * 向 Electron ipcMain 注册受控处理器
 */
export function registerHandler<TInput = void, TOutput = void>(
  channel: string,
  handler: IpcHandlerFn<TInput, TOutput>,
  options: RegisterHandlerOptions = {}
): void {
  registeredHandlers.set(channel, { handler, options });
  const wrapped = wrapHandler(channel, handler, options);
  if (ipcMain) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event, payload: TInput) => wrapped(event, payload));
  }
}

/**
 * 供局域网 HTTP 网关以独立手机会话调用已注册的业务处理器（不影响桌面端当前会话）
 */
export async function invokeRegisteredHandler<TInput = unknown, TOutput = unknown>(
  channel: string,
  payload: TInput,
  sessionOverride: { staff: StaffVO | null; locked: boolean }
): Promise<Result<TOutput>> {
  const entry = registeredHandlers.get(channel);
  if (!entry) {
    return {
      success: false,
      error: {
        code: ERROR_CODES.SYS_002,
        message: `不支持的接口通道: ${channel}`
      }
    };
  }

  try {
    const { staff, locked } = sessionOverride;
    let authorizerId: number | null = null;

    if (!entry.options.public) {
      if (!staff) {
        throw new AppError(ERROR_CODES.AUTH_003, '请先登录收银系统');
      }
      if (locked && !entry.options.allowWhenLocked) {
        throw new AppError(ERROR_CODES.AUTH_003, '系统已锁屏，请先输入 PIN 解锁');
      }
    }

    if (entry.options.permission) {
      if (!staff) {
        throw new AppError(ERROR_CODES.AUTH_003, '请先登录收银系统');
      }
      const allowed = hasPermission(staff.role, staff.permissions, entry.options.permission);
      if (!allowed) {
        const authToken =
          payload && typeof payload === 'object'
            ? (payload as AuthorizedPayload).authToken
            : undefined;

        if (!authToken) {
          throw new AppError(ERROR_CODES.AUTH_004, '当前账号无此操作权限，需要店长临时授权');
        }
        const consumed = sessionProvider.consumeAuthToken(authToken, entry.options.permission);
        authorizerId = consumed.authorizerId;
      }
    }

    const data = (await entry.handler(payload, {
      event: null,
      currentStaff: staff,
      authorizerId
    })) as TOutput;
    return { success: true, data };
  } catch (err) {
    if (err instanceof AppError) {
      return {
        success: false,
        error: {
          code: err.code,
          message: err.message,
          details: err.details
        }
      };
    }

    registryLogger.error(`[LAN:${channel}] 未预期异常:`, err);
    return {
      success: false,
      error: {
        code: ERROR_CODES.SYS_001,
        message: '系统错误，请联系管理员'
      }
    };
  }
}
