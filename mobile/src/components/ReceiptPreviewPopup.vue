<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ height: '84%' }"
    @update:show="emit('update:show', $event)"
  >
    <div class="preview-sheet">
      <div class="pv-head">
        <span>58mm 顾客小票预览</span>
        <van-icon name="cross" size="20" @click="emit('update:show', false)" />
      </div>

      <div class="pv-scroll">
        <div class="thermal-paper">
          <pre class="paper-text">{{ receiptText }}</pre>
        </div>
      </div>

      <div class="pv-foot">
        <van-button plain type="primary" round block @click="copyReceipt">
          复制电子小票（可发微信给顾客）
        </van-button>
        <div class="pv-row-btns">
          <van-button
            type="primary"
            plain
            round
            class="flex-1"
            :loading="printingBt"
            @click="printByBluetooth"
          >
            蓝牙直连打印
          </van-button>
          <van-button
            type="primary"
            round
            class="flex-1"
            :loading="printingPc"
            @click="emit('print-pc')"
          >
            电脑代打小票
          </van-button>
        </div>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { showFailToast, showSuccessToast } from 'vant';
import type { OrderDetailVO } from '@shared/order';
import { useAppStore } from '@/stores/app';
import {
  buildOrderReceiptText,
  getSavedBtPrinter,
  printTextToBluetooth
} from '@/utils/nativePlugins';

const props = defineProps<{
  show: boolean;
  order: OrderDetailVO | null;
  printingPc?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'print-pc'): void;
}>();

const appStore = useAppStore();
const printingBt = ref(false);

const receiptText = computed(() => {
  if (!props.order) return '';
  return buildOrderReceiptText(props.order, appStore.shopName || '洗衣店收银系统');
});

async function copyReceipt(): Promise<void> {
  if (!receiptText.value) return;
  try {
    await navigator.clipboard.writeText(receiptText.value);
    showSuccessToast('电子小票已复制，可直接粘贴发给顾客');
  } catch {
    showFailToast('复制失败，请手动长按上方小票文本复制');
  }
}

async function printByBluetooth(): Promise<void> {
  const saved = getSavedBtPrinter();
  if (!saved) {
    showFailToast('请先在「我的 → 蓝牙热敏小票机」绑定蓝牙打印机');
    return;
  }
  printingBt.value = true;
  try {
    await printTextToBluetooth(saved.address, receiptText.value);
    showSuccessToast(`已发送到蓝牙打印机：${saved.name}`);
  } catch (err) {
    showFailToast((err as Error).message || '蓝牙打印失败');
  } finally {
    printingBt.value = false;
  }
}
</script>

<style scoped>
.preview-sheet {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 14px 16px 16px;
  background: #e2e8f0;
}

.pv-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 12px;
}

.pv-scroll {
  flex: 1;
  overflow-y: auto;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-bottom: 12px;
}

.thermal-paper {
  width: 100%;
  max-width: 320px;
  background: #fffef9;
  border-radius: 6px;
  padding: 16px 14px;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
  border-top: 4px dashed #cbd5e1;
  border-bottom: 4px dashed #cbd5e1;
}

.paper-text {
  margin: 0;
  font-family: Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.55;
  color: #0f172a;
  white-space: pre-wrap;
  word-break: break-all;
}

.pv-foot {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
}

.pv-row-btns {
  display: flex;
  gap: 8px;
}

.flex-1 {
  flex: 1;
}
</style>
