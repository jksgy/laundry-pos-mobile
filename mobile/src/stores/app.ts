import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { StaffVO } from '@shared/ipc';
import {
  getSavedServerUrl,
  getSavedToken,
  mobileApi,
  normalizeServerUrl,
  saveServerUrl,
  saveToken
} from '@/api/client';

const STORAGE_LARGE_FONT = 'laundry_mobile_large_font';

export const useAppStore = defineStore('app', () => {
  const serverUrl = ref<string>(getSavedServerUrl());
  const token = ref<string>(getSavedToken());
  const shopName = ref<string>('洗衣店收银');
  const serverVersion = ref<string>('');
  const currentStaff = ref<StaffVO | null>(null);
  const connected = ref<boolean>(false);
  const largeFont = ref<boolean>(localStorage.getItem(STORAGE_LARGE_FONT) === '1');

  function applyLargeFont(enabled: boolean): void {
    largeFont.value = enabled;
    localStorage.setItem(STORAGE_LARGE_FONT, enabled ? '1' : '0');
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('large-font', enabled);
    }
  }

  // 初始化时立即应用
  applyLargeFont(largeFont.value);

  const isLoggedIn = computed(() => Boolean(token.value && currentStaff.value));

  async function connectServer(url: string): Promise<void> {
    const normalized = normalizeServerUrl(url);
    const info = await mobileApi.ping(normalized);
    if (!info.initialized) {
      throw new Error('电脑端尚未完成首次开店初始化，请先在电脑端完成初始化向导');
    }
    serverUrl.value = normalized;
    shopName.value = info.shopName;
    serverVersion.value = info.version;
    connected.value = true;
    saveServerUrl(normalized);
  }

  async function tryRestore(): Promise<'home' | 'login' | 'connect'> {
    if (!serverUrl.value) {
      return 'connect';
    }
    try {
      const info = await mobileApi.ping(serverUrl.value);
      shopName.value = info.shopName;
      serverVersion.value = info.version;
      connected.value = true;
    } catch {
      connected.value = false;
      return 'connect';
    }

    if (!token.value) {
      return 'login';
    }
    try {
      currentStaff.value = await mobileApi.me(serverUrl.value, token.value);
      return 'home';
    } catch {
      token.value = '';
      currentStaff.value = null;
      saveToken('');
      return 'login';
    }
  }

  async function login(staffId: number, pin: string): Promise<void> {
    const res = await mobileApi.login(staffId, pin, serverUrl.value);
    token.value = res.token;
    currentStaff.value = res.staff;
    saveToken(res.token);
  }

  async function logout(): Promise<void> {
    await mobileApi.logout(serverUrl.value, token.value);
    token.value = '';
    currentStaff.value = null;
    saveToken('');
  }

  async function disconnect(): Promise<void> {
    await logout();
    connected.value = false;
  }

  async function checkHeartbeat(): Promise<boolean> {
    if (!serverUrl.value) {
      connected.value = false;
      return false;
    }
    try {
      const info = await mobileApi.ping(serverUrl.value);
      shopName.value = info.shopName;
      serverVersion.value = info.version;
      connected.value = true;
      return true;
    } catch {
      connected.value = false;
      return false;
    }
  }

  return {
    serverUrl,
    token,
    shopName,
    serverVersion,
    currentStaff,
    connected,
    largeFont,
    isLoggedIn,
    applyLargeFont,
    connectServer,
    tryRestore,
    login,
    logout,
    disconnect,
    checkHeartbeat
  };
});
