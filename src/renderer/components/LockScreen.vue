<template>
  <div v-if="authStore.locked && authStore.currentStaff" class="lock-overlay">
    <div class="lock-card">
      <div class="lock-title">系统已锁屏</div>
      <div class="lock-staff">
        当前值班：<strong>{{ authStore.currentStaff.name }}</strong>
      </div>
      <p class="lock-tip">请输入当前员工 PIN 码解锁，或切换其他员工登录</p>

      <el-input
        v-model="pin"
        type="password"
        maxlength="6"
        show-password
        size="large"
        placeholder="请输入 PIN 码"
        class="lock-input"
        @keyup.enter="handleUnlock"
      />

      <div class="lock-actions">
        <el-button type="primary" size="large" :loading="unlocking" @click="handleUnlock">
          解锁进入
        </el-button>
        <el-button size="large" @click="handleSwitchStaff">切换员工</el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '@renderer/stores/auth';

const authStore = useAuthStore();
const router = useRouter();
const pin = ref('');
const unlocking = ref(false);

async function handleUnlock(): Promise<void> {
  if (!/^\d{4,6}$/.test(pin.value)) {
    ElMessage.warning('请输入 4~6 位数字 PIN 码');
    return;
  }
  unlocking.value = true;
  try {
    await authStore.unlock(pin.value);
    pin.value = '';
    ElMessage.success('已解锁');
  } finally {
    unlocking.value = false;
  }
}

async function handleSwitchStaff(): Promise<void> {
  await authStore.logout();
  pin.value = '';
  await router.replace('/login');
}
</script>

<style scoped>
.lock-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: rgba(15, 23, 42, 0.78);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
}

.lock-card {
  width: 420px;
  padding: 32px;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
  text-align: center;
}

.lock-title {
  font-size: 24px;
  font-weight: 700;
  color: #0f172a;
}

.lock-staff {
  margin-top: 12px;
  font-size: 18px;
  color: #0e7490;
}

.lock-tip {
  margin: 8px 0 20px;
  color: #64748b;
  font-size: 15px;
}

.lock-input {
  margin-bottom: 20px;
}

.lock-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}
</style>
