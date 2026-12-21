<template>
  <div class="login-page">
    <div class="login-container">
      <div class="login-left">
        <div class="shop-badge">{{ authStore.settings.shopName || '洗衣店收银系统' }}</div>
        <h2>选择值班员工</h2>
        <div class="staff-grid">
          <button
            v-for="item in staffList"
            :key="item.id"
            type="button"
            class="staff-card"
            :class="{ active: selectedStaffId === item.id }"
            @click="selectStaff(item.id)"
          >
            <div class="staff-avatar">{{ item.name.slice(0, 1) }}</div>
            <div class="staff-name">{{ item.name }}</div>
            <div class="staff-role">{{ item.role === 'manager' ? '店长' : '店员' }}</div>
          </button>
        </div>
      </div>

      <div class="login-right">
        <div class="pin-header">
          <span class="pin-target">
            {{ selectedStaff ? `请输入 ${selectedStaff.name} 的 PIN 码` : '请先选择左侧员工' }}
          </span>
          <div class="pin-dots">
            <span
              v-for="idx in 6"
              :key="idx"
              class="pin-dot"
              :class="{ filled: idx <= pin.length }"
            />
          </div>
        </div>

        <div class="keypad">
          <button
            v-for="digit in ['1', '2', '3', '4', '5', '6', '7', '8', '9']"
            :key="digit"
            type="button"
            class="key-btn"
            @click="appendDigit(digit)"
          >
            {{ digit }}
          </button>
          <button type="button" class="key-btn key-action" @click="clearPin">清空</button>
          <button type="button" class="key-btn" @click="appendDigit('0')">0</button>
          <button type="button" class="key-btn key-action" @click="backspace">退格</button>
        </div>

        <el-button
          type="primary"
          size="large"
          class="login-btn"
          :disabled="!selectedStaffId || pin.length < 4"
          :loading="submitting"
          @click="handleLogin"
        >
          确认登录 (Enter)
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { authApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import type { StaffLoginCardVO } from '@shared/ipc';

const router = useRouter();
const authStore = useAuthStore();

const staffList = ref<StaffLoginCardVO[]>([]);
const selectedStaffId = ref<number | null>(null);
const pin = ref('');
const submitting = ref(false);

const selectedStaff = computed(
  () => staffList.value.find((s) => s.id === selectedStaffId.value) ?? null
);

function selectStaff(id: number): void {
  selectedStaffId.value = id;
  pin.value = '';
}

function appendDigit(digit: string): void {
  if (pin.value.length >= 6) return;
  pin.value += digit;
}

function backspace(): void {
  pin.value = pin.value.slice(0, -1);
}

function clearPin(): void {
  pin.value = '';
}

async function handleLogin(): Promise<void> {
  if (!selectedStaffId.value) {
    ElMessage.warning('请先选择员工');
    return;
  }
  if (pin.value.length < 4) {
    ElMessage.warning('请输入 4~6 位 PIN 码');
    return;
  }

  submitting.value = true;
  try {
    await authStore.login(selectedStaffId.value, pin.value);
    pin.value = '';
    await router.replace('/home');
  } catch {
    pin.value = '';
  } finally {
    submitting.value = false;
  }
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    appendDigit(e.key);
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    backspace();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    clearPin();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    void handleLogin();
  }
}

onMounted(async () => {
  staffList.value = await authApi.loginList();
  if (staffList.value.length > 0) {
    selectedStaffId.value = staffList.value[0].id;
  }
  window.addEventListener('keydown', onKeyDown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown);
});
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  background: linear-gradient(135deg, #ecfeff 0%, #e0f2fe 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.login-container {
  width: 960px;
  min-height: 540px;
  background: #ffffff;
  border-radius: 20px;
  box-shadow: 0 18px 48px rgba(14, 116, 144, 0.14);
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  overflow: hidden;
}

.login-left {
  padding: 36px;
  background: #f8fafc;
  border-right: 1px solid #e2e8f0;
}

.shop-badge {
  display: inline-block;
  padding: 6px 14px;
  border-radius: 999px;
  background: #cffafe;
  color: #0e7490;
  font-weight: 600;
  margin-bottom: 16px;
}

.login-left h2 {
  margin: 0 0 20px;
  font-size: 22px;
  color: #0f172a;
}

.staff-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}

.staff-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 20px 12px;
  border-radius: 14px;
  border: 2px solid #e2e8f0;
  background: #ffffff;
  cursor: pointer;
  transition: all 0.15s ease;
}

.staff-card:hover {
  border-color: #38bdf8;
}

.staff-card.active {
  border-color: #0891b2;
  background: #ecfeff;
  box-shadow: 0 4px 12px rgba(8, 145, 178, 0.16);
}

.staff-avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: #0891b2;
  color: #ffffff;
  font-size: 24px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.staff-name {
  font-size: 18px;
  font-weight: 600;
  color: #0f172a;
}

.staff-role {
  font-size: 14px;
  color: #64748b;
}

.login-right {
  padding: 36px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.pin-header {
  text-align: center;
}

.pin-target {
  font-size: 18px;
  font-weight: 600;
  color: #1e293b;
}

.pin-dots {
  display: flex;
  justify-content: center;
  gap: 14px;
  margin-top: 18px;
}

.pin-dot {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid #cbd5e1;
  background: #ffffff;
}

.pin-dot.filled {
  border-color: #0891b2;
  background: #0891b2;
}

.keypad {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin: 24px 0;
}

.key-btn {
  height: 60px;
  border-radius: 12px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  font-size: 24px;
  font-weight: 600;
  color: #0f172a;
  cursor: pointer;
}

.key-btn:hover {
  background: #e0f2fe;
  border-color: #38bdf8;
}

.key-btn:active {
  background: #bae6fd;
}

.key-action {
  font-size: 18px;
  color: #475569;
}

.login-btn {
  width: 100%;
  height: 52px;
  font-size: 18px;
}
</style>
