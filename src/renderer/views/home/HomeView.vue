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
        <p>当前门店：{{ authStore.settings.shopName }} ｜ 快捷键：F1 收衣 · F2 取衣 · F3 会员 · F8 交班（任意页面扫码自动识别）</p>
      </div>
      <div class="banner-actions">
        <el-button type="warning" size="large" @click="router.push('/receive')">快速收衣 (F1)</el-button>
        <el-button size="large" @click="router.push('/pickup')">扫码取衣 (F2)</el-button>
      </div>
    </div>

    <!-- 阶段 4：待取与超期提醒卡片 -->
    <div class="reminder-grid">
      <el-card shadow="hover" class="stat-card clickable" @click="router.push('/items')">
        <div class="stat-label">待取衣物总数（已洗完上架）</div>
        <div class="stat-value">{{ reminders?.readyCount ?? 0 }} 件</div>
        <div class="stat-sub">点击查看全部衣物与格架状态</div>
      </el-card>

      <el-card shadow="hover" class="stat-card clickable" @click="openReminderList('今日应取衣物', reminders?.todayDueItems ?? [])">
        <div class="stat-label">今日应取衣物</div>
        <div class="stat-value">{{ reminders?.todayDueCount ?? 0 }} 件</div>
        <div class="stat-sub">点击查看今日预计取衣顾客名单</div>
      </el-card>

      <el-card shadow="hover" class="stat-card clickable" @click="openReminderList('超期 7 天未取', reminders?.overdue7Items ?? [])">
        <div class="stat-label">超期 7 天未取</div>
        <div class="stat-value warn">{{ reminders?.overdue7Count ?? 0 }} 件</div>
        <div class="stat-sub">点击查看顾客电话，方便提醒取衣</div>
      </el-card>

      <el-card shadow="hover" class="stat-card clickable" @click="openReminderList('超期 30 天未取（已产生保管费）', reminders?.overdue30Items ?? [])">
        <div class="stat-label">超期 30 / 90 天未取</div>
        <div class="stat-value danger">
          {{ reminders?.overdue30Count ?? 0 }} / {{ reminders?.overdue90Count ?? 0 }} 件
        </div>
        <div class="stat-sub">点击查看超期明细与联系电话</div>
      </el-card>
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
        <div class="stat-label">快捷入口</div>
        <div class="quick-links">
          <el-button plain @click="router.push('/items')">批量扫码流转与格架</el-button>
          <el-button plain @click="router.push('/members')">会员储值与次卡</el-button>
          <el-button plain @click="router.push('/settings')">系统与数据备份</el-button>
        </div>
      </el-card>
    </div>

    <!-- 提醒名单弹窗 -->
    <el-dialog v-model="reminderDialogVisible" :title="reminderDialogTitle" width="740px">
      <el-table :data="reminderDialogItems" border stripe max-height="400">
        <el-table-column prop="itemNo" label="衣物编号" width="145" />
        <el-table-column prop="customerName" label="顾客" width="100" />
        <el-table-column prop="customerPhone" label="联系电话" width="130" />
        <el-table-column prop="categoryName" label="品类" width="100" />
        <el-table-column prop="rackNo" label="格架" width="85" />
        <el-table-column label="超期天数" width="90">
          <template #default="{ row }">{{ row.overdueDays }} 天</template>
        </el-table-column>
        <el-table-column label="操作" width="80">
          <template #default="{ row }">
            <el-button
              size="small"
              type="primary"
              link
              @click="goPickup(row.orderNo)"
            >
              取衣
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@renderer/stores/auth';
import { backupApi, homeApi } from '@renderer/api';
import type { BackupListVO } from '@shared/ipc';
import type { HomeReminderItemVO, HomeRemindersVO } from '@shared/ops';

const authStore = useAuthStore();
const router = useRouter();
const backupInfo = ref<BackupListVO | null>(null);
const reminders = ref<HomeRemindersVO | null>(null);

const reminderDialogVisible = ref(false);
const reminderDialogTitle = ref('');
const reminderDialogItems = ref<HomeReminderItemVO[]>([]);

function openReminderList(title: string, items: HomeReminderItemVO[]): void {
  reminderDialogTitle.value = `${title}（共 ${items.length} 件）`;
  reminderDialogItems.value = items;
  reminderDialogVisible.value = true;
}

function goPickup(orderNo: string): void {
  reminderDialogVisible.value = false;
  void router.push({ path: '/pickup', query: { code: orderNo } });
}

onMounted(async () => {
  const [bk, rem] = await Promise.all([
    backupApi.list({ silent: true }).catch(() => null),
    homeApi.reminders({ silent: true }).catch(() => null)
  ]);
  backupInfo.value = bk;
  reminders.value = rem;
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
  gap: 16px;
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

.banner-actions {
  display: flex;
  gap: 10px;
}

.reminder-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.cards-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 20px;
}

.stat-card {
  border-radius: 14px;
}

.stat-card.clickable {
  cursor: pointer;
}

.stat-label {
  color: var(--color-text-secondary);
  font-size: 15px;
}

.stat-value {
  margin: 12px 0 8px;
  font-size: 26px;
  font-weight: 700;
  color: var(--color-primary);
}

.stat-value.warn {
  color: #d97706;
}

.stat-value.danger {
  color: var(--status-exception);
}

.stat-sub {
  color: #64748b;
  font-size: 13px;
}

.quick-links {
  margin-top: 14px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
</style>
