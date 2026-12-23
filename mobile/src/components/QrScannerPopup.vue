<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ height: '76%' }"
    @update:show="emit('update:show', $event)"
    @opened="startScanner"
    @closed="stopScanner"
  >
    <div class="scanner-sheet">
      <div class="scanner-head">
        <span>{{ title }}</span>
        <van-icon name="cross" size="22" @click="emit('update:show', false)" />
      </div>
      <div :id="readerId" class="reader-box"></div>
      <p class="scanner-tip">{{ tip }}</p>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { onBeforeUnmount } from 'vue';
import { showFailToast } from 'vant';
import { Html5Qrcode } from 'html5-qrcode';

const props = withDefaults(
  defineProps<{
    show: boolean;
    title?: string;
    tip?: string;
    readerId?: string;
  }>(),
  {
    title: '扫码识别',
    tip: '请将摄像头对准衣物水洗标条码、订单条码或二维码',
    readerId: 'ops-barcode-reader'
  }
);

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'scanned', code: string): void;
}>();

let qr: Html5Qrcode | null = null;
let handled = false;

async function startScanner(): Promise<void> {
  handled = false;
  try {
    qr = new Html5Qrcode(props.readerId);
    await qr.start(
      { facingMode: 'environment' },
      { fps: 12, qrbox: { width: 250, height: 180 } },
      async (decodedText) => {
        if (handled || !decodedText) return;
        handled = true;
        if (navigator.vibrate) {
          navigator.vibrate(60);
        }
        const code = decodedText.trim();
        await stopScanner();
        emit('update:show', false);
        emit('scanned', code);
      },
      () => undefined
    );
  } catch (err) {
    showFailToast(`无法打开摄像头：${(err as Error).message}`);
    emit('update:show', false);
  }
}

async function stopScanner(): Promise<void> {
  if (!qr) return;
  try {
    if (qr.isScanning) {
      await qr.stop();
    }
    qr.clear();
  } catch {
    // ignore
  }
  qr = null;
}

onBeforeUnmount(() => {
  void stopScanner();
});
</script>

<style scoped>
.scanner-sheet {
  padding: 16px;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.scanner-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 14px;
}

.reader-box {
  width: 100%;
  border-radius: 12px;
  overflow: hidden;
  background: #000000;
}

.scanner-tip {
  text-align: center;
  color: #64748b;
  font-size: 13px;
  margin-top: 14px;
}
</style>
