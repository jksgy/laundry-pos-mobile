import { describe, it, expect } from 'vitest';
import { reactive } from 'vue';
import { toPlainPayload } from '@shared/plain';

describe('IPC 入参脱 Proxy（防止 Electron structuredClone 报 DataCloneError）', () => {
  it('直接 structuredClone Vue reactive 对象会失败，经 toPlainPayload 处理后可正常克隆', () => {
    const form = reactive({
      name: '小王',
      pin: '1111',
      role: 'clerk' as const,
      permissions: ['ORDER_CREATE']
    });

    const rawDto = {
      name: form.name,
      pin: form.pin,
      role: form.role,
      permissions: form.permissions // Vue Proxy(Array)
    };

    // 复现 Electron ipcRenderer.invoke 内部 structuredClone 对 Vue Proxy 的报错
    expect(() => structuredClone(rawDto)).toThrow();

    // 经 toPlainPayload 净化后可通过 structuredClone 且内容完全一致
    const plain = toPlainPayload(rawDto);
    expect(() => structuredClone(plain)).not.toThrow();
    expect(structuredClone(plain)).toEqual({
      name: '小王',
      pin: '1111',
      role: 'clerk',
      permissions: ['ORDER_CREATE']
    });
  });

  it('toPlainPayload 应支持嵌套对象、数组、null 与 undefined', () => {
    const nested = reactive({
      a: 1,
      b: null as string | null,
      c: undefined as string | undefined,
      list: [{ id: 1, tags: ['VIP'] }]
    });
    const plain = toPlainPayload(nested);
    expect(structuredClone(plain)).toEqual({
      a: 1,
      b: null,
      c: undefined,
      list: [{ id: 1, tags: ['VIP'] }]
    });
  });
});
