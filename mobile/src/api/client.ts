import type { Result, StaffLoginCardVO, StaffVO } from '@shared/ipc';

const STORAGE_SERVER_URL = 'laundry_mobile_server_url';
const STORAGE_TOKEN = 'laundry_mobile_token';

export interface PingResultVO {
  ok: boolean;
  app: string;
  version: string;
  shopName: string;
  initialized: boolean;
  serverTime: string;
}

export class ApiClientError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
  }
}

export function normalizeServerUrl(raw: string): string {
  let url = raw.trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }
  return url.replace(/\/+$/, '');
}

export function getSavedServerUrl(): string {
  return localStorage.getItem(STORAGE_SERVER_URL) || '';
}

export function saveServerUrl(url: string): void {
  const normalized = normalizeServerUrl(url);
  if (normalized) {
    localStorage.setItem(STORAGE_SERVER_URL, normalized);
  } else {
    localStorage.removeItem(STORAGE_SERVER_URL);
  }
}

export function getSavedToken(): string {
  return localStorage.getItem(STORAGE_TOKEN) || '';
}

export function saveToken(token: string): void {
  if (token) {
    localStorage.setItem(STORAGE_TOKEN, token);
  } else {
    localStorage.removeItem(STORAGE_TOKEN);
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 6000
): Promise<Result<T>> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal
    });
    const text = await res.text();
    let parsed: Result<T>;
    try {
      parsed = JSON.parse(text) as Result<T>;
    } catch {
      throw new ApiClientError('NET_PARSE', `服务器返回了非预期内容（HTTP ${res.status}）`);
    }
    return parsed;
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    if ((err as Error)?.name === 'AbortError') {
      throw new ApiClientError('NET_TIMEOUT', '连接超时，请确认手机与电脑在同一 Wi-Fi 下且电脑端已启动');
    }
    throw new ApiClientError('NET_FAIL', '无法连接到电脑主机，请检查地址和 Windows 防火墙设置');
  } finally {
    window.clearTimeout(timer);
  }
}

function unwrap<T>(res: Result<T>): T {
  if (res.success) {
    return res.data;
  }
  throw new ApiClientError(res.error.code, res.error.message);
}

export const mobileApi = {
  async ping(serverUrl: string): Promise<PingResultVO> {
    const base = normalizeServerUrl(serverUrl);
    if (!base) {
      throw new ApiClientError('INVALID_URL', '请输入电脑主机地址');
    }
    const res = await fetchJsonWithTimeout<PingResultVO>(`${base}/api/ping`, { method: 'GET' }, 4500);
    return unwrap(res);
  },

  async loginList(serverUrl = getSavedServerUrl()): Promise<StaffLoginCardVO[]> {
    const base = normalizeServerUrl(serverUrl);
    const res = await fetchJsonWithTimeout<StaffLoginCardVO[]>(`${base}/api/auth/login-list`, {
      method: 'GET'
    });
    return unwrap(res);
  },

  async login(
    staffId: number,
    pin: string,
    serverUrl = getSavedServerUrl()
  ): Promise<{ token: string; staff: StaffVO }> {
    const base = normalizeServerUrl(serverUrl);
    const res = await fetchJsonWithTimeout<{ token: string; staff: StaffVO }>(
      `${base}/api/auth/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId,
          pin,
          deviceName: navigator.userAgent.includes('Android') ? 'Android 手机端' : '移动端浏览器'
        })
      }
    );
    return unwrap(res);
  },

  async me(serverUrl = getSavedServerUrl(), token = getSavedToken()): Promise<StaffVO> {
    const base = normalizeServerUrl(serverUrl);
    const res = await fetchJsonWithTimeout<StaffVO>(`${base}/api/auth/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    });
    return unwrap(res);
  },

  async logout(serverUrl = getSavedServerUrl(), token = getSavedToken()): Promise<void> {
    if (!serverUrl || !token) return;
    const base = normalizeServerUrl(serverUrl);
    await fetchJsonWithTimeout<null>(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    }).catch(() => undefined);
  },

  async rpc<T>(channel: string, payload?: unknown): Promise<T> {
    const base = normalizeServerUrl(getSavedServerUrl());
    const token = getSavedToken();
    if (!base) {
      throw new ApiClientError('NO_SERVER', '尚未绑定电脑主机');
    }
    const res = await fetchJsonWithTimeout<T>(`${base}/api/rpc/${encodeURIComponent(channel)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(payload ?? {})
    });
    return unwrap(res);
  }
};
