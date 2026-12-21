import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { authApi, settingApi } from '@renderer/api';
import type { StaffVO } from '@shared/ipc';
import { hasPermission, type Permission } from '@shared/permissions';
import { getDefaultSettings, type AppSettings } from '@shared/settings';

export const useAuthStore = defineStore('auth', () => {
  const initialized = ref(false);
  const dbHealthy = ref(true);
  const dbIntegrityMessages = ref<string[]>([]);
  const currentStaff = ref<StaffVO | null>(null);
  const locked = ref(false);
  const settings = ref<AppSettings>(getDefaultSettings());

  const isLoggedIn = computed(() => currentStaff.value !== null);

  async function bootstrap(): Promise<void> {
    const status = await authApi.bootstrapStatus({ silent: true });
    initialized.value = status.initialized;
    dbHealthy.value = status.dbHealthy;
    dbIntegrityMessages.value = status.dbIntegrityMessages;
    settings.value.shopName = status.shopName;

    if (status.initialized) {
      const session = await authApi.current({ silent: true });
      currentStaff.value = session.staff;
      locked.value = session.locked;
      if (session.staff) {
        await refreshSettings();
      }
    }
  }

  async function refreshSettings(): Promise<void> {
    settings.value = await settingApi.getAll({ silent: true });
  }

  async function login(staffId: number, pin: string): Promise<StaffVO> {
    const staff = await authApi.login({ staffId, pin });
    currentStaff.value = staff;
    locked.value = false;
    await refreshSettings();
    return staff;
  }

  async function logout(): Promise<void> {
    await authApi.logout({ silent: true });
    currentStaff.value = null;
    locked.value = false;
  }

  async function lock(): Promise<void> {
    if (!currentStaff.value || locked.value) return;
    await authApi.lock({ silent: true });
    locked.value = true;
  }

  async function unlock(pin: string): Promise<void> {
    await authApi.unlock(pin);
    locked.value = false;
  }

  function can(permission: Permission): boolean {
    if (!currentStaff.value) return false;
    return hasPermission(currentStaff.value.role, currentStaff.value.permissions, permission);
  }

  return {
    initialized,
    dbHealthy,
    dbIntegrityMessages,
    currentStaff,
    locked,
    settings,
    isLoggedIn,
    bootstrap,
    refreshSettings,
    login,
    logout,
    lock,
    unlock,
    can
  };
});
