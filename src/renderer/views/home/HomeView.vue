<template>
  <div class="home-page">
    <el-alert
      v-if="backupInfo?.isOverdueWarning"
      type="error"
      show-icon
      :closable="false"
      class="home-alert"
      :title="`数据备份告警：距离最近一次成功备份已超过 ${backupInfo.overdueDays} 天，请立即前往【设置 -> 数据管理】执行备份！`"
    />

    <div class="welcome-banner">
      <div>
        <h2>欢迎回来，{{ authStore.currentStaff?.name }}</h2>
        <p>当前门店：{{ authStore.settings.shopName }} ｜ 快捷键：F1 收衣 · F2 取衣 · F3 会员 · F8 交班</p>
      </div>
      <el-button type="primary" size="large" @click="router.push('/settings')">
        前往数据管理
      </el-button>
    </div>

    <div class="cards-grid">
      <el-card shadow="hover" class="stat-card">
        <div class="stat-label">最近一次成功备份</div>
        <div class="stat-value" :class="{ danger: backupInfo?.isOverdueWarning }">
          {{ backupInfo?.lastSuccessAt || '尚未备份' }}
        </div>
        <div class="stat-sub">
          <span v-if="backupInfo?.lastSuccessAt">
            已保留 {{ backupInfo.records.length }} 条记录
          </span>
          <span v-else>建议立即执行首次备份</span>
        </div>
      </el-card>

      <el-card shadow="hover" class="stat-card">
        <div class="stat-label">今日营业与待取统计</div>
        <div class="stat-value">阶段 4 / 6 实现</div>
        <div class="stat-sub">包含待取衣物、超期提醒与近 7 天营业趋势</div>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@renderer/stores/auth';
import { backupApi } from '@renderer/api';
import type { BackupListVO } from '@shared/ipc';

const authStore = useAuthStore();
const router = useRouter();
const backupInfo = ref<BackupListVO | null>(null);

onMounted(async () => {
  try {
    backupInfo.value = await backupApi.list({ silent: true });
  } catch {
    // 备份模块在步骤 1.10 注册前容错
  }
});
</script>

<style scoped>
.home-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.home-alert {
  font-size: 16px;
}

.welcome-banner {
  background: linear-gradient(120deg, #0891b2 0%, #0d9488 100%);
  color: #ffffff;
  border-radius: 14px;
  padding: 24px 28px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.welcome-banner h2 {
  margin: 0;
  font-size: 24px;
}

.welcome-banner p {
  margin: 8px 0 0;
  opacity: 0.92;
  font-size: 15px;
}

.cards-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 20px;
}

.stat-card {
  border-radius: 14px;
}

.stat-label {
  color: var(--color-text-secondary);
  font-size: 15px;
}

.stat-value {
  margin: 12px 0 8px;
  font-size: 24px;
  font-weight: 700;
  color: var(--color-primary);
}

.stat-value.danger {
  color: var(--status-exception);
}

.stat-sub {
  color: #64748b;
  font-size: 14px;
}
</style>
