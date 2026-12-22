<template>
  <div class="app-layout" @mousemove="resetIdleTimer" @keydown="resetIdleTimer" @click="resetIdleTimer">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-logo">洗</div>
        <div class="brand-name">{{ authStore.settings.shopName || '洁净收银' }}</div>
      </div>

      <nav class="nav-list">
        <router-link
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          :class="{ active: route.path === item.path }"
        >
          <span class="nav-label">{{ item.label }}</span>
          <span v-if="item.shortcut" class="nav-shortcut">{{ item.shortcut }}</span>
        </router-link>
      </nav>
    </aside>

    <div class="main-column">
      <header class="topbar">
        <div class="topbar-left">
          <span class="page-title">{{ currentTitle }}</span>
          <span class="clock">{{ clockText }}</span>
        </div>

        <div class="topbar-right">
          <div class="staff-pill">
            <span class="staff-role-tag">
              {{ authStore.currentStaff?.role === 'manager' ? '店长' : '店员' }}
            </span>
            <span class="staff-name">{{ authStore.currentStaff?.name }}</span>
          </div>

          <el-badge :value="printQueue.length" :hidden="printQueue.length === 0">
            <el-button
              v-if="printQueue.length > 0"
              type="danger"
              plain
              @click="openPrintQueueDialog"
            >
              待补打
            </el-button>
          </el-badge>
          <el-button type="warning" plain @click="handleShiftClick">交班 (F8)</el-button>
          <el-button @click="handleLock">锁屏</el-button>
          <el-button type="danger" plain @click="handleLogout">退出</el-button>
        </div>
      </header>

      <main class="content-area">
        <router-view />
      </main>
    </div>

    <el-dialog v-model="printQueueVisible" title="待打印任务队列（打印机恢复后可一键补打）" width="640px">
      <el-table :data="printQueue" border stripe>
        <el-table-column prop="title" label="任务" width="180" />
        <el-table-column prop="errorMsg" label="失败原因" />
        <el-table-column prop="createdAt" label="时间" width="165" />
        <el-table-column label="操作" width="140">
          <template #default="scope">
            <el-button size="small" type="primary" @click="retryPrintJob(scope.row.id)">
              补打
            </el-button>
            <el-button size="small" type="danger" plain @click="clearPrintJob(scope.row.id)">
              移除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>

    <ShiftDialog ref="shiftDialogRef" />
    <LockScreen />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import dayjs from 'dayjs';
import { ElMessage, ElMessageBox } from 'element-plus';
import { useAuthStore } from '@renderer/stores/auth';
import { printerApi } from '@renderer/api';
import { useHotkeys } from '@renderer/composables/useHotkeys';
import { classifyScanCode, useScanner } from '@renderer/composables/useScanner';
import LockScreen from '@renderer/components/LockScreen.vue';
import ShiftDialog from '@renderer/components/ShiftDialog.vue';
import type { PrintJobVO } from '@shared/printer';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const navItems = computed(() => {
  const base = [
    { path: '/home', label: '首页', shortcut: '' },
    { path: '/receive', label: '收衣', shortcut: 'F1' },
    { path: '/pickup', label: '取衣', shortcut: 'F2' },
    { path: '/items', label: '衣物', shortcut: '' },
    { path: '/orders', label: '订单', shortcut: '' },
    { path: '/members', label: '会员', shortcut: 'F3' },
    { path: '/expenses', label: '支出', shortcut: '' }
  ];
  if (authStore.settings.consumablesEnabled) {
    base.push({ path: '/consumables', label: '耗材', shortcut: '' });
  }
  base.push({ path: '/reports', label: '报表', shortcut: '' });
  if (authStore.currentStaff?.role === 'manager') {
    base.push({ path: '/logs', label: '日志', shortcut: '' });
  }
  base.push({ path: '/settings', label: '设置', shortcut: '' });
  return base;
});

const currentTitle = computed(() => {
  const matched = navItems.value.find((n) => n.path === route.path);
  return matched?.label ?? '洗衣店收银系统';
});

const shiftDialogRef = ref<InstanceType<typeof ShiftDialog> | null>(null);

const clockText = ref(dayjs().format('YYYY-MM-DD HH:mm:ss'));
const printQueue = ref<PrintJobVO[]>([]);
const printQueueVisible = ref(false);
let clockTimer: ReturnType<typeof setInterval> | null = null;
let queueTimer: ReturnType<typeof setInterval> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

async function refreshPrintQueue(): Promise<void> {
  try {
    printQueue.value = await printerApi.queueList({ silent: true });
  } catch {
    // ignore
  }
}

function openPrintQueueDialog(): void {
  void refreshPrintQueue();
  printQueueVisible.value = true;
}

async function retryPrintJob(jobId: string): Promise<void> {
  const res = await printerApi.retryJob(jobId);
  if (res.printed) {
    ElMessage.success('补打成功');
    await refreshPrintQueue();
  }
}

async function clearPrintJob(jobId: string): Promise<void> {
  await printerApi.clearJob(jobId);
  await refreshPrintQueue();
}

function resetIdleTimer(): void {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  const minutes = authStore.settings.autoLockMinutes;
  if (!minutes || minutes <= 0 || authStore.locked || !authStore.isLoggedIn) {
    return;
  }
  idleTimer = setTimeout(() => {
    void authStore.lock();
  }, minutes * 60 * 1000);
}

watch(
  () => [authStore.settings.autoLockMinutes, authStore.locked, authStore.isLoggedIn],
  () => resetIdleTimer(),
  { immediate: true }
);

function handleShiftClick(): void {
  void shiftDialogRef.value?.openDialog();
}

async function handleLock(): Promise<void> {
  await authStore.lock();
}

async function handleLogout(): Promise<void> {
  const confirmed = await ElMessageBox.confirm('确认退出当前员工账号？', '退出登录', {
    confirmButtonText: '确认退出',
    cancelButtonText: '取消',
    type: 'warning'
  }).catch(() => false);
  if (!confirmed) return;

  await authStore.logout();
  await router.replace('/login');
}

useHotkeys({
  F1: () => void router.push('/receive'),
  F2: () => void router.push('/pickup'),
  F3: () => void router.push('/members'),
  F8: () => handleShiftClick(),
  Escape: () => {
    if (route.path !== '/home') {
      void router.push('/home');
    }
  }
});

// 全局扫码枪路由分发：订单号 -> 取衣页；衣物号 -> 衣物管理/批量扫码页
useScanner((code) => {
  if (authStore.locked || !authStore.isLoggedIn) return;
  const kind = classifyScanCode(code);
  if (kind === 'order') {
    void router.push({ path: '/pickup', query: { code, ts: String(Date.now()) } });
  } else if (kind === 'item') {
    void router.push({ path: '/items', query: { scanCode: code, ts: String(Date.now()) } });
  }
});

onMounted(() => {
  clockTimer = setInterval(() => {
    clockText.value = dayjs().format('YYYY-MM-DD HH:mm:ss');
  }, 1000);
  void refreshPrintQueue();
  queueTimer = setInterval(() => {
    void refreshPrintQueue();
  }, 5000);
  resetIdleTimer();
  void shiftDialogRef.value?.checkShiftOnLogin();
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
  if (queueTimer) clearInterval(queueTimer);
  if (idleTimer) clearTimeout(idleTimer);
});
</script>

<style scoped>
.app-layout {
  display: flex;
  width: 100%;
  height: 100vh;
  overflow: hidden;
}

.sidebar {
  width: 210px;
  flex-shrink: 0;
  background: #0f172a;
  color: #e2e8f0;
  display: flex;
  flex-direction: column;
  padding: 16px 12px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.brand-logo {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: var(--color-primary);
  color: #ffffff;
  font-size: 20px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.brand-name {
  font-size: 17px;
  font-weight: 700;
  color: #ffffff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 16px;
}

.nav-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  padding: 0 16px;
  border-radius: 10px;
  color: #cbd5e1;
  text-decoration: none;
  font-size: 17px;
  font-weight: 500;
  transition: background 0.15s ease;
}

.nav-item:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
}

.nav-item.active {
  background: var(--color-primary);
  color: #ffffff;
  font-weight: 600;
}

.nav-shortcut {
  font-size: 12px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.16);
}

.main-column {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.topbar {
  height: 68px;
  flex-shrink: 0;
  background: #ffffff;
  border-bottom: 1px solid var(--color-border);
  padding: 0 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 20px;
}

.page-title {
  font-size: 20px;
  font-weight: 700;
  color: var(--color-text);
}

.clock {
  font-size: 15px;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.staff-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
}

.staff-role-tag {
  font-size: 13px;
  font-weight: 700;
}

.staff-name {
  font-size: 16px;
  font-weight: 600;
}

.content-area {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px;
}
</style>
