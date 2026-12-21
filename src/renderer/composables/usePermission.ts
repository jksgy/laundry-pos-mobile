import { computed } from 'vue';
import { useAuthStore } from '@renderer/stores/auth';
import type { Permission } from '@shared/permissions';

export function usePermission() {
  const authStore = useAuthStore();

  const isManager = computed(() => authStore.currentStaff?.role === 'manager');

  function has(permission: Permission): boolean {
    return authStore.can(permission);
  }

  return {
    isManager,
    has
  };
}
