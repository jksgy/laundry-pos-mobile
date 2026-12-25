<template>
  <div class="connect-page safe-top safe-bottom">
    <div class="hero">
      <div class="logo-badge">洗</div>
      <h1>洗衣店收银 · 手机端</h1>
      <p>局域网直连电脑主机，实时共用门店数据与打印机</p>
    </div>

    <div class="card-box connect-card">
      <div class="card-title">自动发现门店电脑</div>
      <van-button
        type="primary"
        block
        round
        size="large"
        icon="search"
        :loading="discovering"
        loading-text="正在搜索同 Wi-Fi 电脑主机..."
        @click="scanLanHosts"
      >
        自动搜索局域网电脑主机
      </van-button>

      <div v-if="discoveredHosts.length > 0" class="host-list">
        <button
          v-for="h in discoveredHosts"
          :key="h.url"
          type="button"
          class="host-card"
          @click="connectDiscovered(h.url)"
        >
          <div>
            <div class="host-shop">{{ h.shopName }}</div>
            <div class="host-url">{{ h.url }} · v{{ h.version }}</div>
          </div>
          <van-tag type="success">点击连接</van-tag>
        </button>
      </div>
    </div>

    <div class="card-box connect-card">
      <div class="card-title">手动输入或扫码连接</div>
      <van-field
        v-model="inputUrl"
        label="主机地址"
        placeholder="例如 192.168.10.15:18680"
        clearable
        @keyup.enter="handleConnect"
      />

      <div class="btn-group">
        <van-button
          type="primary"
          plain
          block
          round
          size="large"
          :loading="connecting"
          loading-text="正在连接电脑..."
          @click="handleConnect"
        >
          测试并连接电脑
        </van-button>

        <van-button
          plain
          type="primary"
          block
          round
          size="large"
          icon="scan"
          @click="openScanner"
        >
          扫描电脑端二维码连接
        </van-button>
      </div>
    </div>

    <div class="card-box tips-card">
      <div class="tips-title">如何查看电脑主机地址？</div>
      <ol class="tips-list">
        <li>确认手机与门店电脑连接的是<strong>同一个 Wi-Fi</strong>。</li>
        <li>打开电脑端「洗衣店收银系统」→ 左侧菜单「系统设置」→「手机端连接」。</li>
        <li>直接点击上方「扫描电脑端二维码连接」，或手动输入页面上显示的地址。</li>
      </ol>
    </div>

    <van-popup
      v-model:show="scannerVisible"
      position="bottom"
      round
      :style="{ height: '78%' }"
      @closed="stopScanner"
    >
      <div class="scanner-sheet">
        <div class="scanner-header">
          <span>扫描电脑端连接二维码</span>
          <van-icon name="cross" size="22" @click="scannerVisible = false" />
        </div>
        <div id="connect-qr-reader" class="qr-reader-box"></div>
        <p class="scanner-hint">请将镜头对准电脑端「手机端连接」页面中的二维码</p>
      </div>
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast, showToast } from 'vant';
import { Html5Qrcode } from 'html5-qrcode';
import { useAppStore } from '@/stores/app';
import { discoverLanHosts, type DiscoveredHost } from '@/utils/nativePlugins';

const router = useRouter();
const appStore = useAppStore();

const inputUrl = ref(appStore.serverUrl || '');
const connecting = ref(false);
const discovering = ref(false);
const discoveredHosts = ref<DiscoveredHost[]>([]);
const scannerVisible = ref(false);
let html5Qr: Html5Qrcode | null = null;

async function scanLanHosts(silent = false): Promise<void> {
  discovering.value = true;
  try {
    const hosts = await discoverLanHosts(1700);
    discoveredHosts.value = hosts;
    if (!silent) {
      if (hosts.length > 0) {
        showSuccessToast(`发现 ${hosts.length} 台门店电脑主机`);
      } else {
        showToast('未搜索到主机，请确认电脑已启动新版程序且在同一 Wi-Fi');
      }
    }
  } catch (err) {
    if (!silent) {
      showFailToast((err as Error).message || '自动搜索失败，可改用扫码或手动输入');
    }
  } finally {
    discovering.value = false;
  }
}

async function connectDiscovered(url: string): Promise<void> {
  inputUrl.value = url;
  await handleConnect();
}

async function handleConnect(): Promise<void> {
  if (!inputUrl.value.trim()) {
    showFailToast('请先输入电脑主机地址或扫码');
    return;
  }
  connecting.value = true;
  try {
    await appStore.connectServer(inputUrl.value);
    showSuccessToast(`已连接：${appStore.shopName}`);
    await router.replace('/login');
  } catch (err) {
    showFailToast((err as Error).message || '连接失败');
  } finally {
    connecting.value = false;
  }
}

async function openScanner(): Promise<void> {
  scannerVisible.value = true;
  await nextTick();
  try {
    html5Qr = new Html5Qrcode('connect-qr-reader');
    await html5Qr.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 230, height: 230 } },
      async (decodedText) => {
        if (decodedText) {
          inputUrl.value = decodedText.trim();
          scannerVisible.value = false;
          await stopScanner();
          await handleConnect();
        }
      },
      () => undefined
    );
  } catch (err) {
    showFailToast(`无法开启摄像头，请授予相机权限或手动输入地址（${(err as Error).message}）`);
    scannerVisible.value = false;
  }
}

async function stopScanner(): Promise<void> {
  if (html5Qr) {
    try {
      if (html5Qr.isScanning) {
        await html5Qr.stop();
      }
      html5Qr.clear();
    } catch {
      // ignore
    }
    html5Qr = null;
  }
}

onMounted(() => {
  void scanLanHosts(true);
});

onBeforeUnmount(() => {
  void stopScanner();
});
</script>

<style scoped>
.connect-page {
  min-height: 100vh;
  padding: 28px 18px 32px;
  background: linear-gradient(180deg, #0f766e 0%, #0f766e 220px, #f4f7f8 220px);
}

.hero {
  text-align: center;
  color: #ffffff;
  padding: 18px 0 26px;
}

.logo-badge {
  width: 60px;
  height: 60px;
  margin: 0 auto 12px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28px;
  font-weight: 700;
}

.hero h1 {
  margin: 0 0 6px;
  font-size: 22px;
}

.hero p {
  margin: 0;
  font-size: 13px;
  opacity: 0.9;
}

.connect-card {
  margin-bottom: 16px;
}

.card-title {
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 10px;
}

.btn-group {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 18px;
}

.tips-card {
  font-size: 13px;
  color: #475569;
}

.tips-title {
  font-weight: 600;
  color: #0f172a;
  margin-bottom: 8px;
}

.tips-list {
  margin: 0;
  padding-left: 18px;
  line-height: 1.8;
}

.scanner-sheet {
  padding: 16px;
  display: flex;
  flex-direction: column;
  height: 100%;
}

.scanner-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 14px;
}

.qr-reader-box {
  width: 100%;
  border-radius: 12px;
  overflow: hidden;
  background: #000000;
}

.scanner-hint {
  text-align: center;
  color: #64748b;
  font-size: 13px;
  margin-top: 14px;
}

.host-list {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.host-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  text-align: left;
  padding: 12px;
  border-radius: 10px;
  border: 1.5px solid #99f6e4;
  background: #f0fdfa;
}

.host-shop {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}

.host-url {
  font-size: 12px;
  color: #0f766e;
  font-family: Consolas, monospace;
  margin-top: 2px;
}
</style>
