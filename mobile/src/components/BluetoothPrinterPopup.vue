<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ height: '74%' }"
    @update:show="emit('update:show', $event)"
    @opened="onOpened"
  >
    <div class="bt-sheet">
      <div class="bt-head">
        <span>蓝牙热敏小票机设置</span>
        <van-icon name="cross" size="20" @click="emit('update:show', false)" />
      </div>

      <div class="bt-body">
        <div class="current-card">
          <div class="cur-label">当前默认蓝牙打印机</div>
          <div v-if="savedDevice" class="cur-row">
            <div>
              <strong>{{ savedDevice.name }}</strong>
              <div class="cur-addr">{{ savedDevice.address }}</div>
            </div>
            <div class="cur-actions">
              <van-button size="small" type="primary" :loading="testing" @click="testPrint">
                测试打印
              </van-button>
              <van-button size="small" type="danger" plain @click="unbindDevice">解绑</van-button>
            </div>
          </div>
          <div v-else class="cur-empty">尚未绑定蓝牙小票机（可先在手机系统蓝牙中配对后点击下方扫描）</div>
        </div>

        <div class="scan-head">
          <span>手机已配对蓝牙设备</span>
          <van-button size="small" type="primary" plain :loading="loading" @click="loadPaired">
            刷新配对列表
          </van-button>
        </div>

        <div class="dev-list">
          <div v-for="dev in devices" :key="dev.address" class="dev-row">
            <div>
              <div class="dev-name">{{ dev.name }}</div>
              <div class="dev-addr">{{ dev.address }}</div>
            </div>
            <van-button
              size="small"
              :type="savedDevice?.address === dev.address ? 'success' : 'primary'"
              plain
              @click="bindDevice(dev)"
            >
              {{ savedDevice?.address === dev.address ? '已绑定' : '设为默认' }}
            </van-button>
          </div>
          <van-empty
            v-if="!loading && devices.length === 0"
            image-size="64"
            description="未检测到已配对蓝牙设备（如暂未购买打印机，可直接在订单详情使用「小票预览/复制发微信」）"
          />
        </div>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { showFailToast, showSuccessToast } from 'vant';
import {
  getSavedBtPrinter,
  listPairedBluetoothPrinters,
  printTextToBluetooth,
  saveBtPrinter,
  type PairedBluetoothDevice
} from '@/utils/nativePlugins';
import { useAppStore } from '@/stores/app';

defineProps<{
  show: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
}>();

const appStore = useAppStore();
const savedDevice = ref<PairedBluetoothDevice | null>(getSavedBtPrinter());
const devices = ref<PairedBluetoothDevice[]>([]);
const loading = ref(false);
const testing = ref(false);

async function loadPaired(): Promise<void> {
  loading.value = true;
  try {
    devices.value = await listPairedBluetoothPrinters();
  } catch (err) {
    showFailToast((err as Error).message || '读取蓝牙设备失败');
  } finally {
    loading.value = false;
  }
}

function onOpened(): void {
  savedDevice.value = getSavedBtPrinter();
  void loadPaired();
}

function bindDevice(dev: PairedBluetoothDevice): void {
  saveBtPrinter(dev);
  savedDevice.value = dev;
  showSuccessToast(`已绑定：${dev.name}`);
}

function unbindDevice(): void {
  saveBtPrinter(null);
  savedDevice.value = null;
  showSuccessToast('已解绑蓝牙打印机');
}

async function testPrint(): Promise<void> {
  if (!savedDevice.value) return;
  testing.value = true;
  try {
    const sample = [
      `      ${appStore.shopName}`,
      '================================',
      '蓝牙热敏小票机测试页',
      `设备: ${savedDevice.value.name}`,
      `时间: ${new Date().toLocaleString()}`,
      '================================',
      '打印正常，可投入门店使用！'
    ].join('\n');
    await printTextToBluetooth(savedDevice.value.address, sample);
    showSuccessToast('测试小票已发送至蓝牙打印机');
  } catch (err) {
    showFailToast((err as Error).message || '测试打印失败');
  } finally {
    testing.value = false;
  }
}
</script>

<style scoped>
.bt-sheet {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 14px 16px 16px;
  background: var(--bg-page);
}

.bt-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 12px;
}

.bt-body {
  flex: 1;
  overflow-y: auto;
}

.current-card {
  background: #f0fdfa;
  border: 1px solid #99f6e4;
  border-radius: 12px;
  padding: 12px 14px;
  margin-bottom: 14px;
}

.cur-label {
  font-size: 12px;
  color: #0f766e;
  margin-bottom: 6px;
}

.cur-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.cur-addr {
  font-size: 12px;
  color: #64748b;
  font-family: Consolas, monospace;
}

.cur-actions {
  display: flex;
  gap: 6px;
}

.cur-empty {
  font-size: 13px;
  color: #475569;
}

.scan-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 10px;
}

.dev-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dev-row {
  background: #ffffff;
  border-radius: 10px;
  padding: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.dev-name {
  font-size: 14px;
  font-weight: 600;
}

.dev-addr {
  font-size: 12px;
  color: #64748b;
  font-family: Consolas, monospace;
  margin-top: 2px;
}
</style>
