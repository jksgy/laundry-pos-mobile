/**
 * 递归剥离 Vue reactive/ref 等 Proxy 包装，生成可被 Electron structuredClone 安全序列化的纯对象
 */
export function toPlainPayload<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return new Date(value.getTime()) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toPlainPayload(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = toPlainPayload(v);
  }
  return out as T;
}
