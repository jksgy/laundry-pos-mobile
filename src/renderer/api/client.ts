import { ElMessage } from 'element-plus';
import type { Result } from '@shared/ipc';

export interface CallOptions {
  /** 为 true 时不自动弹出错误 Toast，由调用方自行处理 */
  silent?: boolean;
}

/**
 * 统一解包主进程 IPC Result，失败时弹出友好错误提示并抛出错误
 */
export async function unwrapResult<T>(
  promise: Promise<Result<T>>,
  options: CallOptions = {}
): Promise<T> {
  const res = await promise;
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
