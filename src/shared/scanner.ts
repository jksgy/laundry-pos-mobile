export type ScanCodeKind = 'order' | 'item' | 'unknown';

export function classifyScanCode(code: string): ScanCodeKind {
  const clean = code.trim();
  if (/^\d{10}-\d{2,}$/.test(clean)) return 'item';
  if (/^\d{10}$/.test(clean)) return 'order';
  return 'unknown';
}

export interface ScannerKeyInput {
  key: string;
  timestamp: number;
}

export interface ScannerDetectorOptions {
  /** 扫码枪相邻按键最大间隔（毫秒），默认 50ms */
  maxIntervalMs?: number;
  /** 最小有效条码长度，默认 6 */
  minLength?: number;
  onScan: (code: string) => void;
}

/**
 * 纯函数扫码识别状态机（便于单元测试直接注入键盘事件序列）
 */
export function createScannerDetector(options: ScannerDetectorOptions) {
  const maxIntervalMs = options.maxIntervalMs ?? 50;
  const minLength = options.minLength ?? 6;

  let buffer = '';
  let lastTime = 0;
  let fastChars = 0;

  function reset(): void {
    buffer = '';
    lastTime = 0;
    fastChars = 0;
  }

  function feed(event: ScannerKeyInput): { consumed: boolean; scannedCode: string | null } {
    const { key, timestamp } = event;

    if (key === 'Enter') {
      const intervalOk = lastTime > 0 && timestamp - lastTime <= maxIntervalMs * 2;
      const isScan = buffer.length >= minLength && fastChars >= minLength - 1 && intervalOk;
      const code = buffer.trim();
      reset();
      if (isScan && code.length >= minLength) {
        options.onScan(code);
        return { consumed: true, scannedCode: code };
      }
      return { consumed: false, scannedCode: null };
    }

    if (key.length !== 1) {
      return { consumed: false, scannedCode: null };
    }

    if (lastTime > 0 && timestamp - lastTime > maxIntervalMs) {
      buffer = key;
      fastChars = 0;
      lastTime = timestamp;
      return { consumed: false, scannedCode: null };
    }

    if (lastTime > 0) {
      fastChars += 1;
    }
    buffer += key;
    lastTime = timestamp;

    return { consumed: false, scannedCode: null };
  }

  return { feed, reset };
}
