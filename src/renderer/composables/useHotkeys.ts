import { onMounted, onUnmounted } from 'vue';

export type HotkeyName = 'F1' | 'F2' | 'F3' | 'F5' | 'F8' | 'Escape';
export type HotkeyHandler = (event: KeyboardEvent) => void;

const listeners = new Map<HotkeyName, Set<HotkeyHandler>>();
let globalAttached = false;

function handleGlobalKeyDown(event: KeyboardEvent): void {
  const key = event.key as HotkeyName;
  const set = listeners.get(key);
  if (!set || set.size === 0) return;

  // 若聚焦在输入框中且按下 Escape，仍允许触发；F1~F8 始终作为功能键触发
  event.preventDefault();
  for (const fn of set) {
    fn(event);
  }
}

function ensureGlobalListener(): void {
  if (!globalAttached) {
    window.addEventListener('keydown', handleGlobalKeyDown);
    globalAttached = true;
  }
}

/**
 * 在页面或布局内注册快捷键（组件卸载时自动注销）
 */
export function useHotkeys(bindings: Partial<Record<HotkeyName, HotkeyHandler>>): void {
  const registered: Array<[HotkeyName, HotkeyHandler]> = [];

  onMounted(() => {
    ensureGlobalListener();
    for (const [key, handler] of Object.entries(bindings) as Array<[HotkeyName, HotkeyHandler]>) {
      if (!handler) continue;
      let set = listeners.get(key);
      if (!set) {
        set = new Set();
        listeners.set(key, set);
      }
      set.add(handler);
      registered.push([key, handler]);
    }
  });

  onUnmounted(() => {
    for (const [key, handler] of registered) {
      listeners.get(key)?.delete(handler);
    }
  });
}
