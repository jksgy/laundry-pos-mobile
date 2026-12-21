import { ElMessage } from 'element-plus';
import type { Result } from '@shared/ipc';
export { toPlainPayload } from '@shared/plain';

export interface CallOptions {
  /** 为 true 时不自动弹出错误 Toast，由调用方自行处理 */
  silent?: boolean;
}

/**
 * 统一解包主进程 IPC Result，失败（含传输层异常）时弹出友好错误提示并抛出错误
 */
export async function unwrapResult<T>(
  promise: Promise<Result<T>>,
  options: CallOptions = {}
): Promise<T> {
  let res: Result<T>;
  try {
    res = await promise;
  } catch (err) {
    const msg = (err as Error)?.message || '通信异常，请重试';
    if (!options.silent) {
      ElMessage.error(msg);
    }
    throw err;
  }

  if (res.success) {
    return res.data;
  }
  if (!options.silent) {
    ElMessage.error(res.error.message || '操作失败');
  }
  const err = new Error(res.error.message) as Error & { code?: string };
  err.code = res.error.code;
  throw err;
}
