<template>
  <div class="home-page">
    <el-alert
      v-if="clockSkewWarning"
      type="error"
      show-icon
      :closable="false"
      class="home-alert"
      :title="clockSkewWarning"
    />

    <el-alert
      v-if="backupInfo?.isOverdueWarning"
      type="error"
      show-icon
      :closable="false"
      class="home-alert"
      :title="`数据备份告警：距离最近一次成功备份已超过 ${backupInfo.overdueDays} 天，请立即前往【设置 -> 数据管理】执行备份！`"
    />

    <el-alert
      v-if="authStore.settings.consumablesEnabled && (dashboard?.lowStockCount ?? 0) > 0"
      type="warning"
      show-icon
      :closable="false"
      class="home-alert"
      :title="`耗材库存预警：有 ${dashboard?.lowStockCount} 种洗涤耗材低于安全库存阈值，请及时补货！`"
    />

    <div class="welcome-banner">
      <div>
        <h2>欢迎回来，{{ authStore.currentStaff?.name }}</h2>
        <p>当前门店：{{ authStore.settings.shopName }} ｜ 快捷键：F1 收衣 · F2 取衣 · F3 会员 · F8 交班（任意页面支持扫码）</p>
      </div>
      <div class="banner-actions">
        <el-button type="warning" size="large" @click="router.push('/receive')">快速收衣 (F1)</el-button>
        <el-button size="large" @click="router.push('/pickup')">扫码取衣 (F2)</el-button>
      </div>
    </div>

    <!-- 核心指标卡（8 项） -->
    <div class="kpi-grid">
      <el-card shadow="hover" class="stat-card">
        <div class="stat-label">今日营业实收（不含余额）</div>
        <div class="stat-value primary">{{ formatMoney(dashboard?.todayRealIncomeFen ?? 0) }}</div>
        <div class="stat-sub">余额消费 {{ formatMoney(dashboard?.todayBalanceConsumeFen ?? 0) }}</div>
      </el-card>

      <el-card shadow="hover" class="stat-card">
        <div class="stat-label">今日收衣单数 / 件数</div>
        <div class="stat-value">
          {{ dashboard?.todayOrderCount ?? 0 }} 单 / {{ dashboard?.todayItemCount ?? 0 }} 件
        </div>
        <div class="stat-sub">今日已取走 {{ dashboard?.todayPickedCount ?? 0 }} 件</div>
      </el-card>

      <el-card shadow="hover" class="stat-card">
        <div class="stat-label">今日新会员 / 充值</div>
        <div class="stat-value">
          +{{ dashboard?.todayNewMemberCount ?? 0 }} 人
        </div>
        <div class="stat-sub">今日充值 {{ formatMoney(dashboard?.todayRechargeFen ?? 0) }}</div>
      </el-card>

      <el-card shadow="hover" class="stat-card clickable" @click="router.push('/items')">
        <div class="stat-label">待取件总数（已洗完）</div>
        <div class="stat-value">{{ dashboard?.readyCount ?? 0 }} 件</div>
        <div class="stat-sub">今日应取 {{ reminders?.todayDueCount ?? 0 }} 件</div>
      </el-card>
    </div>

    <!-- ECharts 图表区 -->
    <div class="charts-grid">
      <el-card shadow="never" class="chart-card">
        <template #header>
          <div class="card-header">
            <span>近 7 天营业趋势（实收 vs 余额消费）</span>
            <el-button size="small" link type="primary" @click="router.push('/reports')">
              查看详细报表 →
            </el-button>
          </div>
        </template>
        <div ref="trendChartRef" class="chart-box" />
      </el-card>

      <el-card shadow="never" class="chart-card">
        <template #header>
          <div class="card-header">
            <span>今日支付方式占比</span>
          </div>
        </template>
        <div ref="pieChartRef" class="chart-box" />
      </el-card>
    </div>

    <!-- 超期提醒 & 备份状态 -->
    <div class="bottom-grid">
      <el-card shadow="hover" class="stat-card clickable" @click="openReminderList('超期 7 天未取', reminders?.overdue7Items ?? [])">
        <div class="stat-label">超期 7 天未取</div>
        <div class="stat-value warn">{{ reminders?.overdue7Count ?? 0 }} 件</div>
        <div class="stat-sub">点击查看顾客电话提醒取衣</div>
      </el-card>

      <el-card shadow="hover" class="stat-card clickable" @click="openReminderList('超期 30 天未取', reminders?.overdue30Items ?? [])">
        <div class="stat-label">超期 30 / 90 天未取</div>
        <div class="stat-value danger">
          {{ reminders?.overdue30Count ?? 0 }} / {{ reminders?.overdue90Count ?? 0 }} 件
        </div>
        <div class="stat-sub">点击查看超期明细与联系电话</div>
      </el-card>

      <el-card shadow="hover" class="stat-card clickable" @click="router.push('/settings')">
        <div class="stat-label">最近一次成功备份</div>
        <div class="stat-value small" :class="{ danger: backupInfo?.isOverdueWarning }">
          {{ backupInfo?.lastSuccessAt || '尚未备份' }}
        </div>
        <div class="stat-sub">
          <span v-if="backupInfo?.lastSuccessAt">已保留 {{ backupInfo.records.length }} 份本地备份</span>
          <span v-else>点击前往设置执行首次备份</span>
        </div>
      </el-card>
    </div>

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
            <el-button size="small" type="primary" link @click="goPickup(row.orderNo)">
              取衣
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import * as echarts from 'echarts';
import { useAuthStore } from '@renderer/stores/auth';
import { authApi, backupApi, homeApi, reportApi } from '@renderer/api';
import { formatMoney } from '@shared/money';
import type { BackupListVO } from '@shared/ipc';
import type { HomeReminderItemVO, HomeRemindersVO } from '@shared/ops';
import type { DashboardVO } from '@shared/report';

const authStore = useAuthStore();
const router = useRouter();
const backupInfo = ref<BackupListVO | null>(null);
const clockSkewWarning = ref<string | null>(null);
const reminders = ref<HomeRemindersVO | null>(null);
const dashboard = ref<DashboardVO | null>(null);

const trendChartRef = ref<HTMLElement | null>(null);
const pieChartRef = ref<HTMLElement | null>(null);
let trendChart: echarts.ECharts | null = null;
let pieChart: echarts.ECharts | null = null;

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

function renderCharts(): void {
  if (!dashboard.value) return;

  if (trendChartRef.value) {
    trendChart = echarts.init(trendChartRef.value);
    const dates = dashboard.value.last7DaysTrend.map((d) => d.date.slice(5));
    const realData = dashboard.value.last7DaysTrend.map((d) =>
      Number((d.realIncomeFen / 100).toFixed(2))
    );
    const balData = dashboard.value.last7DaysTrend.map((d) =>
      Number((d.balanceConsumeFen / 100).toFixed(2))
    );
    trendChart.setOption({
      tooltip: { trigger: 'axis' },
      legend: { data: ['营业实收(元)', '余额消费(元)'], bottom: 0 },
      grid: { left: 48, right: 20, top: 20, bottom: 36 },
      xAxis: { type: 'category', data: dates },
      yAxis: { type: 'value' },
      series: [
        { name: '营业实收(元)', type: 'line', smooth: true, data: realData, itemStyle: { color: '#0891b2' } },
        { name: '余额消费(元)', type: 'line', smooth: true, data: balData, itemStyle: { color: '#f59e0b' } }
      ]
    });
  }

  if (pieChartRef.value) {
    pieChart = echarts.init(pieChartRef.value);
    const pieData = dashboard.value.todayPayMethods.map((p) => ({
      name: p.label,
      value: Number((p.amountFen / 100).toFixed(2))
    }));
    pieChart.setOption({
      tooltip: { trigger: 'item', formatter: '{b}: ¥{c} ({d}%)' },
      legend: { bottom: 0 },
      series: [
        {
          type: 'pie',
          radius: ['42%', '68%'],
          center: ['50%', '45%'],
          data: pieData.length > 0 ? pieData : [{ name: '今日暂无收款', value: 0 }]
        }
      ]
    });
  }
}

function handleResize(): void {
  trendChart?.resize();
  pieChart?.resize();
}

onMounted(async () => {
  const [boot, bk, rem, dash] = await Promise.all([
    authApi.bootstrapStatus({ silent: true }).catch(() => null),
    backupApi.list({ silent: true }).catch(() => null),
    homeApi.reminders({ silent: true }).catch(() => null),
    reportApi.dashboard({ silent: true }).catch(() => null)
  ]);
  clockSkewWarning.value = boot?.clockSkewWarning ?? null;
  backupInfo.value = bk;
  reminders.value = rem;
  dashboard.value = dash;
  await nextTick();
  renderCharts();
  window.addEventListener('resize', handleResize);
});

onUnmounted(() => {
  window.removeEventListener('resize', handleResize);
  trendChart?.dispose();
  pieChart?.dispose();
});
</script>

<style scoped>
.home-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.home-alert {
  font-size: 15px;
}
.welcome-banner {
  background: linear-gradient(120deg, #0891b2 0%, #0d9488 100%);
  color: #ffffff;
  border-radius: 14px;
  padding: 20px 26px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.welcome-banner h2 {
  margin: 0;
  font-size: 22px;
}
.welcome-banner p {
  margin: 6px 0 0;
  opacity: 0.92;
  font-size: 14px;
}
.banner-actions {
  display: flex;
  gap: 10px;
}
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}
.charts-grid {
  display: grid;
  grid-template-columns: 1.5fr 1fr;
  gap: 16px;
}
.bottom-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}
.stat-card,
.chart-card {
  border-radius: 14px;
}
.stat-card.clickable {
  cursor: pointer;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}
.chart-box {
  height: 250px;
  width: 100%;
}
.stat-label {
  color: var(--color-text-secondary);
  font-size: 14px;
}
.stat-value {
  margin: 10px 0 6px;
  font-size: 24px;
  font-weight: 700;
  color: #0f172a;
}
.stat-value.primary {
  color: var(--color-primary);
}
.stat-value.small {
  font-size: 18px;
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
</style>
