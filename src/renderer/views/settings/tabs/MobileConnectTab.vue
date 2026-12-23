<template>
  <div class="mobile-connect-tab">
    <div class="section-header">
      <div>
        <h2>手机端连接（局域网同步）</h2>
        <p class="subtitle">
          手机端 APP 与当前电脑连接同一 Wi-Fi 后，扫描下方二维码或手动输入地址即可实时共用本机数据库与打印机。
        </p>
      </div>
      <el-button type="primary" :loading="loading" @click="loadStatus">刷新状态</el-button>
    </div>

    <el-alert
      v-if="status && !status.running"
      type="error"
      show-icon
      :closable="false"
      :title="`局域网服务未运行：${status.errorMessage || '请重启收银系统重试'}`"
      class="mb-16"
    />

    <div v-if="status" class="status-grid">
      <div class="qr-card">
        <div class="badge-row">
          <el-tag :type="status.running ? 'success' : 'danger'" size="large">
            {{ status.running ? '服务运行中' : '服务已停止' }}
          </el-tag>
          <el-tag type="info" size="large">端口 {{ status.port }}</el-tag>
          <el-tag type="primary" size="large">当前在线手机：{{ status.activeMobileCount }} 台</el-tag>
        </div>

        <div v-if="selectedAddress" class="qr-box">
          <img :src="selectedAddress.qrDataUrl" alt="手机端连接二维码" class="qr-img" />
          <div class="url-line">
            <span class="url-text">{{ selectedAddress.url }}</span>
            <el-button size="small" @click="copyUrl(selectedAddress.url)">复制地址</el-button>
          </div>
          <div class="iface-hint">
            当前网卡：{{ selectedAddress.name }}（{{ selectedAddress.ip }}）
          </div>
        </div>
        <div v-else class="empty-qr">
          未检测到局域网 IPv4 地址，请检查电脑是否已连接路由器 Wi-Fi 或网线。
        </div>
      </div>

      <div class="guide-card">
        <h3>手机连接步骤</h3>
        <ol class="step-list">
          <li>确认手机与本电脑连接在<strong>同一个 Wi-Fi / 路由器</strong>下。</li>
          <li>在安卓手机上打开<strong>「洗衣店收银手机端」APP</strong>。</li>
          <li>点击「扫码连接电脑」扫描左侧二维码，或直接输入上方地址点击「测试并连接」。</li>
          <li>选择员工并输入 4~6 位 PIN 码登录（手机登录不会挤掉电脑前台账号）。</li>
        </ol>

        <div v-if="status.addresses.length > 1" class="address-picker">
          <h4>切换本机其他网卡地址</h4>
          <div class="addr-list">
            <button
              v-for="addr in status.addresses"
              :key="addr.ip"
              type="button"
              class="addr-item"
              :class="{ active: selectedIp === addr.ip }"
              @click="selectedIp = addr.ip"
            >
              <span class="addr-name">
                {{ addr.name }}
                <el-tag v-if="addr.recommended" type="success" size="small">推荐</el-tag>
              </span>
              <span class="addr-url">{{ addr.url }}</span>
            </button>
          </div>
        </div>

        <el-alert
          type="warning"
          show-icon
          :closable="false"
          class="mt-16"
          title="若手机提示无法连接，请检查 Windows 防火墙"
          description="首次启动电脑端时若弹出 Windows 防火墙提示，请勾选「专用网络」并点击「允许访问」，或放行 TCP 端口 18680。"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { settingApi } from '@renderer/api';
import type { LanServerStatusVO } from '@shared/ipc';

const loading = ref(false);
const status = ref<LanServerStatusVO | null>(null);
const selectedIp = ref<string>('');

const selectedAddress = computed(() => {
  if (!status.value || status.value.addresses.length === 0) return null;
  return (
    status.value.addresses.find((item) => item.ip === selectedIp.value) ??
    status.value.addresses[0]
  );
});

async function loadStatus(): Promise<void> {
  loading.value = true;
  try {
    const res = await settingApi.getLanStatus();
    if (res) {
      status.value = res;
      if (!selectedIp.value || !res.addresses.some((a) => a.ip === selectedIp.value)) {
        selectedIp.value = res.addresses[0]?.ip ?? '';
      }
    }
  } finally {
    loading.value = false;
  }
}

async function copyUrl(url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    ElMessage.success('连接地址已复制到剪贴板');
  } catch {
    ElMessage.info(`请手动复制：${url}`);
  }
}

onMounted(() => {
  void loadStatus();
});
</script>

<style scoped>
.mobile-connect-tab {
  background: #ffffff;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  padding: 24px;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 20px;
}

.section-header h2 {
  margin: 0 0 6px;
  font-size: 20px;
}

.subtitle {
  margin: 0;
  color: #64748b;
  font-size: 14px;
}

.mb-16 {
  margin-bottom: 16px;
}

.mt-16 {
  margin-top: 16px;
}

.status-grid {
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 24px;
  align-items: start;
}

.qr-card,
.guide-card {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 20px;
}

.badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.qr-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  background: #ffffff;
  border-radius: 10px;
  padding: 18px;
  border: 1px solid #e2e8f0;
}

.qr-img {
  width: 220px;
  height: 220px;
  display: block;
}

.url-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

.url-text {
  font-family: Consolas, monospace;
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
}

.iface-hint {
  margin-top: 8px;
  font-size: 13px;
  color: #64748b;
}

.empty-qr {
  padding: 36px 16px;
  text-align: center;
  color: #64748b;
}

.guide-card h3 {
  margin: 0 0 12px;
  font-size: 17px;
}

.guide-card h4 {
  margin: 18px 0 10px;
  font-size: 14px;
  color: #334155;
}

.step-list {
  margin: 0;
  padding-left: 20px;
  line-height: 1.9;
  color: #334155;
  font-size: 14px;
}

.addr-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.addr-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  cursor: pointer;
  text-align: left;
}

.addr-item.active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.addr-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: #1e293b;
}

.addr-url {
  font-family: Consolas, monospace;
  font-size: 13px;
  color: #475569;
}
</style>
