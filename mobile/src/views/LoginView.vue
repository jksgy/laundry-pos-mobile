<template>
  <div class="login-page safe-top safe-bottom">
    <van-nav-bar
      :title="appStore.shopName"
      left-text="换主机"
      left-arrow
      @click-left="goConnect"
    />

    <div class="content">
      <div class="server-pill">
        <van-tag type="success">已连电脑主机</van-tag>
        <span class="server-url">{{ appStore.serverUrl }}</span>
      </div>

      <div class="section-title">1. 选择登录员工</div>
      <div v-if="loadingList" class="loading-box">
        <van-loading size="24px">正在获取门店员工...</van-loading>
      </div>
      <div v-else class="staff-grid">
        <button
          v-for="s in staffList"
          :key="s.id"
          type="button"
          class="staff-card"
          :class="{ active: selectedStaffId === s.id }"
          @click="selectedStaffId = s.id"
        >
          <div class="avatar">{{ s.name.slice(0, 1) }}</div>
          <div class="name">{{ s.name }}</div>
          <van-tag :type="s.role === 'manager' ? 'warning' : 'primary'" size="medium">
            {{ s.role === 'manager' ? '店长' : '店员' }}
          </van-tag>
        </button>
      </div>

      <div class="section-title">2. 输入员工 PIN 码</div>
      <div class="card-box pin-box">
        <div class="pin-dots">
          <div
            v-for="idx in 6"
            :key="idx"
            class="pin-dot"
            :class="{ filled: pin.length >= idx }"
          >
            <span v-if="pin.length >= idx">●</span>
          </div>
        </div>

        <div class="keypad">
          <button
            v-for="num in ['1', '2', '3', '4', '5', '6', '7', '8', '9']"
            :key="num"
            type="button"
            class="key-btn"
            @click="appendPin(num)"
          >
            {{ num }}
          </button>
          <button type="button" class="key-btn muted" @click="pin = ''">清空</button>
          <button type="button" class="key-btn" @click="appendPin('0')">0</button>
          <button type="button" class="key-btn muted" @click="backspace">删除</button>
        </div>

        <van-button
          type="primary"
          block
          round
          size="large"
          class="submit-btn"
          :loading="submitting"
          :disabled="!selectedStaffId || pin.length < 4"
          @click="handleLogin"
        >
          登录手机端
        </van-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from 'vant';
import type { StaffLoginCardVO } from '@shared/ipc';
import { mobileApi } from '@/api/client';
import { useAppStore } from '@/stores/app';

const router = useRouter();
const appStore = useAppStore();

const loadingList = ref(false);
const staffList = ref<StaffLoginCardVO[]>([]);
const selectedStaffId = ref<number | null>(null);
const pin = ref('');
const submitting = ref(false);

async function loadStaff(): Promise<void> {
  loadingList.value = true;
  try {
    staffList.value = await mobileApi.loginList();
    if (staffList.value.length > 0) {
      selectedStaffId.value = staffList.value[0].id;
    }
  } catch (err) {
    showFailToast((err as Error).message || '获取员工列表失败');
  } finally {
    loadingList.value = false;
  }
}

function appendPin(digit: string): void {
  if (pin.value.length < 6) {
    pin.value += digit;
  }
}

function backspace(): void {
  pin.value = pin.value.slice(0, -1);
}

async function handleLogin(): Promise<void> {
  if (!selectedStaffId.value || pin.value.length < 4) return;
  submitting.value = true;
  try {
    await appStore.login(selectedStaffId.value, pin.value);
    showSuccessToast(`欢迎，${appStore.currentStaff?.name}`);
    await router.replace('/home');
  } catch (err) {
    pin.value = '';
    showFailToast((err as Error).message || 'PIN 码错误');
  } finally {
    submitting.value = false;
  }
}

function goConnect(): void {
  void router.replace('/connect');
}

onMounted(() => {
  void loadStaff();
});
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  background: var(--bg-page);
}

.content {
  padding: 14px 16px 28px;
}

.server-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  font-size: 13px;
  color: #475569;
}

.server-url {
  font-family: Consolas, monospace;
}

.section-title {
  font-size: 14px;
  font-weight: 600;
  color: #334155;
  margin: 12px 0 10px;
}

.loading-box {
  padding: 24px;
  text-align: center;
}

.staff-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 16px;
}

.staff-card {
  background: #ffffff;
  border: 2px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.staff-card.active {
  border-color: var(--brand-primary);
  background: #f0fdfa;
}

.avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: var(--brand-primary);
  color: #ffffff;
  font-size: 17px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.name {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
}

.pin-dots {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 8px;
  margin-bottom: 16px;
}

.pin-dot {
  height: 44px;
  border: 1.5px solid #cbd5e1;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  color: var(--brand-primary);
  background: #f8fafc;
}

.pin-dot.filled {
  border-color: var(--brand-primary);
  background: #f0fdfa;
}

.keypad {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 16px;
}

.key-btn {
  height: 50px;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  background: #ffffff;
  font-size: 20px;
  font-weight: 600;
  color: #0f172a;
}

.key-btn:active {
  background: #e2e8f0;
}

.key-btn.muted {
  font-size: 15px;
  color: #64748b;
  background: #f8fafc;
}

.submit-btn {
  margin-top: 4px;
}
</style>
