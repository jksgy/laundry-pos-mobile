import { onMounted, onUnmounted } from 'vue';
import { classifyScanCode, createScannerDetector } from '@shared/scanner';

export { classifyScanCode, createScannerDetector };

/**
 * 页面级 / 全局级扫码监听钩子（使用 capture 阶段监听，即使焦点在输入框也能识别）
 */
export function useScanner(onScan: (code: string) => void): void {
  const detector = createScannerDetector({ onScan });

  function handleKeydown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const res = detector.feed({ key: e.key, timestamp: e.timeStamp || performance.now() });
    if (res.consumed) {
      e.preventDefault();
      e.stopPropagation();
      // 若焦点在某个输入框，清空扫码枪误落入的尾部字符
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement &&
        res.scannedCode &&
        active.value.endsWith(res.scannedCode)
      ) {
        active.value = active.value.slice(0, -res.scannedCode.length);
        active.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeydown, true);
  });

  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeydown, true);
  });
}
