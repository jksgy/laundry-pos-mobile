<template>
  <div class="main-shell safe-top">
    <van-nav-bar :title="navTitle" fixed placeholder>
      <template #right>
        <van-tag type="success" round>实时同步</van-tag>
      </template>
    </van-nav-bar>

    <div class="page-body">
      <!-- Tab 0: 首页经营看板 -->
      <van-pull-refresh v-if="activeTab === 0" v-model="refreshing" @refresh="loadDashboard">
        <div class="dashboard-wrap">
          <div class="welcome-banner">
            <div>
              <div class="shop-name">{{ appStore.shopName }}</div>
              <div class="staff-line">
                当前值班：{{ appStore.currentStaff?.name }}（{{
                  appStore.currentStaff?.role === 'manager' ? '店长' : '店员'
                }}）
              </div>
            </div>
            <van-button size="small" plain color="#ffffff" round @click="loadDashboard">
              刷新数据
            </van-button>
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
              <span>门店待办提醒</span>
              <span class="sync-time">{{ lastSyncText }}</span>
            </div>
            <div class="remind-grid">
              <div class="remind-item">
                <div class="remind-num">{{ reminders?.readyCount ?? 0 }}</div>
                <div class="remind-label">待取衣物</div>
              </div>
              <div class="remind-item warn">
                <div class="remind-num">{{ reminders?.todayDueCount ?? 0 }}</div>
                <div class="remind-label">今日到期</div>
              </div>
              <div class="remind-item danger">
                <div class="remind-num">
                  {{
                    (reminders?.overdue7Count ?? 0) +
                    (reminders?.overdue30Count ?? 0) +
                    (reminders?.overdue90Count ?? 0)
                  }}
                </div>
                <div class="remind-label">超期未取</div>
              </div>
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
          <van-cell title="已连接电脑主机" :value="appStore.serverUrl" />
          <van-cell title="电脑端版本" :value="appStore.serverVersion || '1.0.0'" />
          <van-cell title="手机端版本" value="v1.0.0（正式版）" />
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
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from 'vant';
import dayjs from 'dayjs';
import { IPC_CHANNELS } from '@shared/ipc';
import type { DashboardVO } from '@shared/report';
import type { HomeRemindersVO } from '@shared/ops';
import { fenToYuan } from '@shared/money';
import { ApiClientError, mobileApi } from '@/api/client';
import { useAppStore } from '@/stores/app';
import ReceiveTab from '@/components/ReceiveTab.vue';
import OrdersTab from '@/components/OrdersTab.vue';
import OpsTab from '@/components/OpsTab.vue';
import MembersTab from '@/components/MembersTab.vue';
import FinanceTab from '@/components/FinanceTab.vue';
import ReportsTab from '@/components/ReportsTab.vue';

const router = useRouter();
const appStore = useAppStore();

const activeTab = ref(0);
const memberDrawerVisible = ref(false);
const financeDrawerVisible = ref(false);
const reportsDrawerVisible = ref(false);
const refreshing = ref(false);
const dashboard = ref<DashboardVO | null>(null);
const reminders = ref<HomeRemindersVO | null>(null);
const lastSyncText = ref('尚未刷新');
const ordersTabRef = ref<InstanceType<typeof OrdersTab> | null>(null);

const navTitle = computed(() => {
  if (activeTab.value === 0) return appStore.shopName;
  if (activeTab.value === 1) return '收衣开单';
  if (activeTab.value === 2) return '门店订单';
  if (activeTab.value === 3) return '洗护与取衣';
  return '我的与连接';
});

async function loadDashboard(): Promise<void> {
  refreshing.value = true;
  try {
    const [dash, rem] = await Promise.all([
      mobileApi.rpc<DashboardVO>(IPC_CHANNELS.REPORT_DASHBOARD),
      mobileApi.rpc<HomeRemindersVO>(IPC_CHANNELS.HOME_REMINDERS)
    ]);
    dashboard.value = dash;
    reminders.value = rem;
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

onMounted(() => {
  void loadDashboard();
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
</style>
