<template>
  <div class="main-shell safe-top">
    <van-nav-bar :title="navTitle" fixed placeholder>
      <template #right>
        <van-tag :type="appStore.connected ? 'success' : 'danger'" round @click="retryReconnect">
          {{ appStore.connected ? '实时同步' : '已断开' }}
        </van-tag>
      </template>
    </van-nav-bar>

    <!-- 断网 / 离开门店 Wi-Fi 柔和重连提示条（不丢表单） -->
    <div v-if="!appStore.connected" class="offline-banner" @click="retryReconnect">
      <span>与电脑主机连接已断开，请检查门店 Wi-Fi</span>
      <strong>{{ reconnecting ? '重连中...' : '点击重连' }}</strong>
    </div>

    <!-- 全局常驻：值班人物状态栏 -->
    <div class="duty-bar">
      <div class="duty-left" @click="financeDrawerVisible = true">
        <div
          class="duty-avatar"
          :class="appStore.currentStaff?.role === 'manager' ? 'mgr' : 'clerk'"
        >
          {{ appStore.currentStaff?.name?.slice(0, 1) || '员' }}
        </div>
        <div class="duty-info">
          <div class="duty-name-row">
            <span class="duty-name">{{ appStore.currentStaff?.name || '未登录' }}</span>
            <span
              class="duty-role"
              :class="appStore.currentStaff?.role === 'manager' ? 'mgr' : 'clerk'"
            >
              {{ appStore.currentStaff?.role === 'manager' ? '店长' : '店员' }}
            </span>
          </div>
          <div class="duty-shift-row">
            <span class="status-dot" :class="currentShift ? 'on' : 'off'"></span>
            <span v-if="currentShift" class="duty-shift-text">
              当班中 · {{ currentShift.startAt.slice(11, 16) }} 开班（点此交班）
            </span>
            <span v-else class="duty-shift-text off">
              当前未开班 · 点此快速开班
            </span>
          </div>
        </div>
      </div>
      <button type="button" class="duty-switch-btn" @click="handleLogout">
        <van-icon name="exchange" size="14" />
        <span>切人</span>
      </button>
    </div>

    <div class="page-body">
      <!-- Tab 0: 首页经营看板 -->
      <van-pull-refresh v-if="activeTab === 0" v-model="refreshing" @refresh="loadDashboard">
        <div class="dashboard-wrap">
          <div class="welcome-banner">
            <div>
              <div class="shop-name">{{ appStore.shopName }}</div>
              <div class="staff-line">
                {{ lastSyncText }} · 共用电脑主机实时数据
              </div>
            </div>
            <button type="button" class="banner-refresh-btn" @click="loadDashboard">
              <van-icon name="replay" size="14" />
              <span>刷新</span>
            </button>
          </div>

          <div class="kpi-grid">
            <div class="kpi-card primary">
              <div class="kpi-label">今日实收（元）</div>
              <div class="kpi-value">{{ fenToYuan(dashboard?.todayRealIncomeFen ?? 0) }}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">今日开单</div>
              <div class="kpi-value">{{ dashboard?.todayOrderCount ?? 0 }} <small>单</small></div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">今日收衣</div>
              <div class="kpi-value">{{ dashboard?.todayItemCount ?? 0 }} <small>件</small></div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">今日新会员</div>
              <div class="kpi-value">{{ dashboard?.todayNewMemberCount ?? 0 }} <small>人</small></div>
            </div>
          </div>

          <div class="quick-grid">
            <button type="button" class="quick-btn primary" @click="activeTab = 1">
              <van-icon name="add-o" size="22" />
              <span>收衣开单</span>
            </button>
            <button type="button" class="quick-btn" @click="activeTab = 3">
              <van-icon name="scan" size="22" />
              <span>扫码上架/取衣</span>
            </button>
            <button type="button" class="quick-btn" @click="memberDrawerVisible = true">
              <van-icon name="vip-card-o" size="22" />
              <span>会员新建/充值</span>
            </button>
            <button type="button" class="quick-btn" @click="activeTab = 2">
              <van-icon name="orders-o" size="22" />
              <span>门店订单</span>
            </button>
            <button type="button" class="quick-btn" @click="financeDrawerVisible = true">
              <van-icon name="balance-list-o" size="22" />
              <span>交接班 / 支出</span>
            </button>
            <button type="button" class="quick-btn" @click="reportsDrawerVisible = true">
              <van-icon name="chart-trending-o" size="22" />
              <span>老板经营报表</span>
            </button>
          </div>

          <div class="card-box section-card">
            <div class="section-head">
              <span>门店待办提醒（点击可一键联系）</span>
              <span class="sync-time">{{ lastSyncText }}</span>
            </div>
            <div class="remind-grid">
              <button type="button" class="remind-item" @click="activeTab = 3">
                <div class="remind-num">{{ reminders?.readyCount ?? 0 }}</div>
                <div class="remind-label">待取衣物</div>
              </button>
              <button type="button" class="remind-item warn" @click="openRemindersDrawer('today')">
                <div class="remind-num">{{ reminders?.todayDueCount ?? 0 }}</div>
                <div class="remind-label">今日到期</div>
              </button>
              <button type="button" class="remind-item danger" @click="openRemindersDrawer('over7')">
                <div class="remind-num">
                  {{
                    (reminders?.overdue7Count ?? 0) +
                    (reminders?.overdue30Count ?? 0) +
                    (reminders?.overdue90Count ?? 0)
                  }}
                </div>
                <div class="remind-label">超期未取</div>
              </button>
            </div>
          </div>

          <div class="card-box section-card">
            <div class="section-head">
              <span>今日营收速览</span>
              <van-tag type="success">正式版 v1.0.0</van-tag>
            </div>
            <van-cell-group :border="false">
              <van-cell
                title="今日余额消费"
                :value="`¥${fenToYuan(dashboard?.todayBalanceConsumeFen ?? 0)}`"
              />
              <van-cell
                title="今日会员充值"
                :value="`¥${fenToYuan(dashboard?.todayRechargeFen ?? 0)}`"
              />
              <van-cell
                title="今日已取走衣物"
                :value="`${dashboard?.todayPickedCount ?? 0} 件`"
              />
            </van-cell-group>
          </div>
        </div>
      </van-pull-refresh>

      <!-- Tab 1: 收衣开单 -->
      <ReceiveTab v-else-if="activeTab === 1" @order-created="onOrderCreated" />

      <!-- Tab 2: 订单列表与详情 -->
      <OrdersTab v-else-if="activeTab === 2" ref="ordersTabRef" />

      <!-- Tab 3: 洗护流转与扫码取衣 -->
      <OpsTab v-else-if="activeTab === 3" @ops-updated="loadDashboard" />

      <!-- Tab 4: 我的与连接管理 -->
      <div v-else class="mine-wrap">
        <div class="card-box profile-card">
          <div class="profile-avatar">{{ appStore.currentStaff?.name.slice(0, 1) }}</div>
          <div>
            <div class="profile-name">{{ appStore.currentStaff?.name }}</div>
            <div class="profile-meta">
              角色：{{ appStore.currentStaff?.role === 'manager' ? '店长' : '店员' }} ·
              {{ appStore.shopName }}
            </div>
          </div>
        </div>

        <van-cell-group inset class="mine-cells">
          <van-cell title="会员管理与储值充值" is-link @click="memberDrawerVisible = true" />
          <van-cell title="交接班与日常支出" is-link @click="financeDrawerVisible = true" />
          <van-cell title="老板经营统计报表" is-link @click="reportsDrawerVisible = true" />
          <van-cell title="蓝牙热敏小票机设置" is-link @click="btPrinterVisible = true" />
          <van-cell title="大字体模式（关怀版）" center>
            <template #right-icon>
              <van-switch
                :model-value="appStore.largeFont"
                size="22px"
                active-color="#0f766e"
                @update:model-value="appStore.applyLargeFont"
              />
            </template>
          </van-cell>
          <van-cell title="已连接电脑主机" :value="appStore.serverUrl" />
          <van-cell title="电脑端版本" :value="appStore.serverVersion || '1.0.0'" />
          <van-cell title="手机端版本" value="v1.5.0（正式签名版）" />
          <van-cell title="测试连接状态" is-link @click="testConnection" />
        </van-cell-group>

        <div class="mine-actions">
          <van-button block round type="warning" plain @click="handleLogout">
            切换员工 / 退出登录
          </van-button>
          <van-button block round type="danger" plain @click="handleDisconnect">
            断开并更换电脑主机
          </van-button>
        </div>
      </div>
    </div>

    <van-tabbar v-model="activeTab" active-color="#0f766e" safe-area-inset-bottom>
      <van-tabbar-item icon="wap-home-o">工作台</van-tabbar-item>
      <van-tabbar-item icon="add-o">收衣</van-tabbar-item>
      <van-tabbar-item icon="orders-o">订单</van-tabbar-item>
      <van-tabbar-item icon="scan">洗护取衣</van-tabbar-item>
      <van-tabbar-item icon="user-o">我的</van-tabbar-item>
    </van-tabbar>

    <!-- 全屏会员管理抽屉 -->
    <van-popup
      v-model:show="memberDrawerVisible"
      position="right"
      :style="{ width: '100%', height: '100%' }"
    >
      <div class="drawer-page safe-top">
        <van-nav-bar
          title="会员管理与充值"
          left-text="返回"
          left-arrow
          @click-left="memberDrawerVisible = false"
        />
        <MembersTab @member-updated="loadDashboard" />
      </div>
    </van-popup>

    <!-- 全屏交接班与日常支出抽屉 -->
    <van-popup
      v-model:show="financeDrawerVisible"
      position="right"
      :style="{ width: '100%', height: '100%' }"
    >
      <div class="drawer-page safe-top">
        <van-nav-bar
          title="交接班与日常支出"
          left-text="返回"
          left-arrow
          @click-left="financeDrawerVisible = false"
        />
        <FinanceTab @finance-updated="loadDashboard" />
      </div>
    </van-popup>

    <!-- 全屏老板经营报表抽屉 -->
    <van-popup
      v-model:show="reportsDrawerVisible"
      position="right"
      :style="{ width: '100%', height: '100%' }"
    >
      <div class="drawer-page safe-top">
        <van-nav-bar
          title="老板经营统计报表"
          left-text="返回"
          left-arrow
          @click-left="reportsDrawerVisible = false"
        />
        <ReportsTab />
      </div>
    </van-popup>

    <!-- 全屏待取与超期提醒（一键拨号联系顾客）抽屉 -->
    <van-popup
      v-model:show="remindersDrawerVisible"
      position="right"
      :style="{ width: '100%', height: '100%' }"
    >
      <div class="drawer-page safe-top">
        <van-nav-bar
          title="到期与超期未取提醒"
          left-text="返回"
          left-arrow
          @click-left="remindersDrawerVisible = false"
        />
        <van-tabs v-model:active="reminderTab" color="#0f766e">
          <van-tab name="today" :title="`今日到期(${reminders?.todayDueCount ?? 0})`" />
          <van-tab name="over7" :title="`超7天(${reminders?.overdue7Count ?? 0})`" />
          <van-tab name="over30" :title="`超30天(${reminders?.overdue30Count ?? 0})`" />
          <van-tab name="over90" :title="`超90天(${reminders?.overdue90Count ?? 0})`" />
        </van-tabs>
        <div class="reminder-scroll">
          <div
            v-for="it in activeReminderItems"
            :key="it.itemId"
            class="card-box reminder-card"
          >
            <div class="rem-top">
              <div>
                <strong>{{ it.customerName }}</strong>
                <span class="rem-phone"> {{ it.customerPhone || '无手机号' }}</span>
              </div>
              <van-tag v-if="it.rackNo" type="success">架位 {{ it.rackNo }}</van-tag>
            </div>
            <div class="rem-mid">
              {{ it.categoryName }} · {{ it.itemNo }}
              <span v-if="it.overdueDays > 0" class="rem-overdue"> · 已超期 {{ it.overdueDays }} 天</span>
            </div>
            <div class="rem-foot">
              <span class="rem-date">预计取衣：{{ it.expectedPickupDate }}</span>
              <a v-if="it.customerPhone" :href="`tel:${it.customerPhone}`" class="rem-call-link">
                <van-button size="small" type="primary" round icon="phone-o">
                  拨打电话
                </van-button>
              </a>
            </div>
          </div>
          <van-empty v-if="activeReminderItems.length === 0" description="该分组暂无待联系衣物" />
        </div>
      </div>
    </van-popup>

    <!-- 蓝牙热敏小票机设置弹窗 -->
    <BluetoothPrinterPopup v-model:show="btPrinterVisible" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from 'vant';
import dayjs from 'dayjs';
import { IPC_CHANNELS } from '@shared/ipc';
import type { DashboardVO } from '@shared/report';
import type { HomeRemindersVO } from '@shared/ops';
import type { ShiftVO } from '@shared/finance';
import { fenToYuan } from '@shared/money';
import { ApiClientError, mobileApi } from '@/api/client';
import { useAppStore } from '@/stores/app';
import ReceiveTab from '@/components/ReceiveTab.vue';
import OrdersTab from '@/components/OrdersTab.vue';
import OpsTab from '@/components/OpsTab.vue';
import MembersTab from '@/components/MembersTab.vue';
import FinanceTab from '@/components/FinanceTab.vue';
import ReportsTab from '@/components/ReportsTab.vue';
import BluetoothPrinterPopup from '@/components/BluetoothPrinterPopup.vue';

const router = useRouter();
const appStore = useAppStore();

const activeTab = ref(0);
const memberDrawerVisible = ref(false);
const financeDrawerVisible = ref(false);
const reportsDrawerVisible = ref(false);
const remindersDrawerVisible = ref(false);
const btPrinterVisible = ref(false);
const reconnecting = ref(false);
const reminderTab = ref<'today' | 'over7' | 'over30' | 'over90'>('today');
const refreshing = ref(false);
const dashboard = ref<DashboardVO | null>(null);
const reminders = ref<HomeRemindersVO | null>(null);
const currentShift = ref<ShiftVO | null>(null);
const lastSyncText = ref('尚未刷新');
const ordersTabRef = ref<InstanceType<typeof OrdersTab> | null>(null);

const navTitle = computed(() => {
  if (activeTab.value === 0) return appStore.shopName;
  if (activeTab.value === 1) return '收衣开单';
  if (activeTab.value === 2) return '门店订单';
  if (activeTab.value === 3) return '洗护与取衣';
  return '我的与连接';
});

const activeReminderItems = computed(() => {
  if (!reminders.value) return [];
  if (reminderTab.value === 'today') return reminders.value.todayDueItems;
  if (reminderTab.value === 'over7') return reminders.value.overdue7Items;
  if (reminderTab.value === 'over30') return reminders.value.overdue30Items;
  return reminders.value.overdue90Items;
});

function openRemindersDrawer(tab: 'today' | 'over7' | 'over30' | 'over90'): void {
  reminderTab.value = tab;
  remindersDrawerVisible.value = true;
}

async function loadDashboard(): Promise<void> {
  refreshing.value = true;
  try {
    const [dash, rem, shift] = await Promise.all([
      mobileApi.rpc<DashboardVO>(IPC_CHANNELS.REPORT_DASHBOARD),
      mobileApi.rpc<HomeRemindersVO>(IPC_CHANNELS.HOME_REMINDERS),
      mobileApi.rpc<ShiftVO | null>(IPC_CHANNELS.SHIFT_CURRENT).catch(() => null)
    ]);
    dashboard.value = dash;
    reminders.value = rem;
    currentShift.value = shift;
    lastSyncText.value = `更新于 ${dayjs().format('HH:mm:ss')}`;
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'AUTH_003') {
      showFailToast('登录已过期，请重新登录');
      await appStore.logout();
      await router.replace('/login');
      return;
    }
    showFailToast((err as Error).message || '同步数据失败');
  } finally {
    refreshing.value = false;
  }
}

function onOrderCreated(): void {
  void loadDashboard();
}

async function testConnection(): Promise<void> {
  try {
    const info = await mobileApi.ping(appStore.serverUrl);
    showSuccessToast(`连接正常：${info.shopName}`);
  } catch (err) {
    showFailToast((err as Error).message || '连接异常');
  }
}

async function handleLogout(): Promise<void> {
  await appStore.logout();
  await router.replace('/login');
}

async function handleDisconnect(): Promise<void> {
  await appStore.disconnect();
  await router.replace('/connect');
}

async function retryReconnect(): Promise<void> {
  if (reconnecting.value) return;
  reconnecting.value = true;
  try {
    const ok = await appStore.checkHeartbeat();
    if (ok) {
      showSuccessToast('已恢复与电脑主机连接');
      void loadDashboard();
    } else {
      showFailToast('仍未连上电脑主机，请确认 Wi-Fi 与电脑端运行状态');
    }
  } finally {
    reconnecting.value = false;
  }
}

let heartbeatTimer: number | undefined;
function handleNetworkOnline(): void {
  void appStore.checkHeartbeat();
}
function handleNetworkOffline(): void {
  appStore.connected = false;
}

onMounted(() => {
  void loadDashboard();
  window.addEventListener('online', handleNetworkOnline);
  window.addEventListener('offline', handleNetworkOffline);
  heartbeatTimer = window.setInterval(() => {
    void appStore.checkHeartbeat();
  }, 12000);
});

onBeforeUnmount(() => {
  window.removeEventListener('online', handleNetworkOnline);
  window.removeEventListener('offline', handleNetworkOffline);
  if (heartbeatTimer) {
    window.clearInterval(heartbeatTimer);
  }
});
</script>

<style scoped>
.main-shell {
  min-height: 100vh;
  padding-bottom: 62px;
}

.dashboard-wrap {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.welcome-banner {
  background: linear-gradient(135deg, #0f766e, #0d9488);
  color: #ffffff;
  border-radius: 14px;
  padding: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.shop-name {
  font-size: 18px;
  font-weight: 700;
  margin-bottom: 4px;
}

.staff-line {
  font-size: 13px;
  opacity: 0.9;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.kpi-card {
  background: #ffffff;
  border-radius: 12px;
  padding: 14px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}

.kpi-card.primary {
  background: #f0fdfa;
  border: 1px solid #99f6e4;
}

.kpi-label {
  font-size: 12px;
  color: #64748b;
  margin-bottom: 6px;
}

.kpi-value {
  font-size: 24px;
  font-weight: 700;
  color: #0f172a;
}

.kpi-card.primary .kpi-value {
  color: #0f766e;
}

.kpi-value small {
  font-size: 13px;
  font-weight: 400;
  color: #64748b;
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.quick-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 52px;
  border-radius: 12px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0f172a;
  font-size: 15px;
  font-weight: 600;
}

.quick-btn.primary {
  background: #0f766e;
  border-color: #0f766e;
  color: #ffffff;
}

.section-card {
  padding: 14px 16px;
}

.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 12px;
}

.sync-time {
  font-size: 12px;
  font-weight: 400;
  color: #64748b;
}

.remind-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  text-align: center;
}

.remind-item {
  border: none;
  background: #f8fafc;
  border-radius: 10px;
  padding: 12px 6px;
}

.remind-item.warn {
  background: #fffbeb;
  color: #b45309;
}

.remind-item.danger {
  background: #fef2f2;
  color: #b91c1c;
}

.remind-num {
  font-size: 22px;
  font-weight: 700;
  margin-bottom: 4px;
}

.remind-label {
  font-size: 12px;
}

.placeholder-wrap {
  padding: 60px 20px;
}

.mine-wrap {
  padding: 14px;
}

.profile-card {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 14px;
}

.profile-avatar {
  width: 50px;
  height: 50px;
  border-radius: 50%;
  background: var(--brand-primary);
  color: #ffffff;
  font-size: 22px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.profile-name {
  font-size: 17px;
  font-weight: 700;
  margin-bottom: 4px;
}

.profile-meta {
  font-size: 13px;
  color: #64748b;
}

.mine-cells {
  margin: 0 0 18px;
}

.mine-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.drawer-page {
  height: 100%;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
}

.reminder-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.reminder-card {
  padding: 12px 14px;
}

.rem-top,
.rem-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.rem-phone {
  font-size: 13px;
  color: #64748b;
  margin-left: 4px;
}

.rem-mid {
  font-size: 13px;
  color: #475569;
  margin: 6px 0 8px;
}

.rem-overdue {
  color: #dc2626;
  font-weight: 600;
}

.rem-date {
  font-size: 12px;
  color: #94a3b8;
}

.rem-call-link {
  text-decoration: none;
}

.offline-banner {
  background: #fff7ed;
  border-bottom: 1px solid #fed7aa;
  color: #c2410c;
  padding: 9px 14px;
  font-size: 13px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.duty-bar {
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  padding: 9px 14px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.duty-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.duty-avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.duty-avatar.mgr {
  background: linear-gradient(135deg, #d97706, #f59e0b);
  box-shadow: 0 2px 6px rgba(217, 119, 6, 0.35);
}

.duty-avatar.clerk {
  background: linear-gradient(135deg, #0f766e, #14b8a6);
  box-shadow: 0 2px 6px rgba(15, 118, 110, 0.3);
}

.duty-info {
  min-width: 0;
}

.duty-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.duty-name {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}

.duty-role {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
}

.duty-role.mgr {
  background: #fef3c7;
  color: #b45309;
}

.duty-role.clerk {
  background: #ccfbf1;
  color: #0f766e;
}

.duty-shift-row {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 3px;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.status-dot.on {
  background: #10b981;
  box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.2);
}

.status-dot.off {
  background: #f59e0b;
  box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.2);
}

.duty-shift-text {
  font-size: 12px;
  color: #0f766e;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.duty-shift-text.off {
  color: #b45309;
}

.duty-switch-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 11px;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #334155;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}

.duty-switch-btn:active {
  background: #e2e8f0;
}

.banner-refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 7px 13px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.55);
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
}

.banner-refresh-btn:active {
  background: rgba(255, 255, 255, 0.3);
}
</style>
