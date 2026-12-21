import type { Directive } from 'vue';
import { useAuthStore } from '@renderer/stores/auth';
import type { Permission } from '@shared/permissions';

/**
 * 前端权限显示控制指令：v-permission="'STAFF_MANAGE'"
 * 仅控制 UI 显示，真正权限校验在主进程 IPC Registry 中强制执行
 */
export const vPermission: Directive<HTMLElement, Permission> = {
  mounted(el, binding) {
    const authStore = useAuthStore();
    if (binding.value && !authStore.can(binding.value)) {
      el.style.display = 'none';
    }
  },
  updated(el, binding) {
    const authStore = useAuthStore();
    if (binding.value && !authStore.can(binding.value)) {
      el.style.display = 'none';
    } else {
      el.style.display = '';
    }
  }
};
