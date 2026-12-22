import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@renderer/stores/auth';
import SetupView from '@renderer/views/setup/SetupView.vue';
import LoginView from '@renderer/views/login/LoginView.vue';
import MainLayout from '@renderer/layouts/MainLayout.vue';
import HomeView from '@renderer/views/home/HomeView.vue';
import ReceiveView from '@renderer/views/receive/ReceiveView.vue';
import PickupView from '@renderer/views/pickup/PickupView.vue';
import ItemsView from '@renderer/views/items/ItemsView.vue';
import OrdersView from '@renderer/views/orders/OrdersView.vue';
import MembersView from '@renderer/views/members/MembersView.vue';
import ExpensesView from '@renderer/views/expenses/ExpensesView.vue';
import ReportsView from '@renderer/views/reports/ReportsView.vue';
import ConsumablesView from '@renderer/views/consumables/ConsumablesView.vue';
import LogsView from '@renderer/views/logs/LogsView.vue';
import SettingsView from '@renderer/views/settings/SettingsView.vue';

const routes: RouteRecordRaw[] = [
  { path: '/setup', name: 'setup', component: SetupView, meta: { public: true } },
  { path: '/login', name: 'login', component: LoginView, meta: { public: true } },
  {
    path: '/',
    component: MainLayout,
    redirect: '/home',
    children: [
      { path: 'home', name: 'home', component: HomeView },
      { path: 'receive', name: 'receive', component: ReceiveView },
      { path: 'pickup', name: 'pickup', component: PickupView },
      { path: 'items', name: 'items', component: ItemsView },
      { path: 'orders', name: 'orders', component: OrdersView },
      { path: 'members', name: 'members', component: MembersView },
      { path: 'expenses', name: 'expenses', component: ExpensesView },
      { path: 'consumables', name: 'consumables', component: ConsumablesView },
      { path: 'reports', name: 'reports', component: ReportsView },
      { path: 'logs', name: 'logs', component: LogsView },
      { path: 'settings', name: 'settings', component: SettingsView }
    ]
  }
];

export const router = createRouter({
  history: createWebHashHistory(),
  routes
});

let bootstrapped = false;

router.beforeEach(async (to) => {
  const authStore = useAuthStore();
  if (!bootstrapped) {
    await authStore.bootstrap();
    bootstrapped = true;
  }

  if (!authStore.initialized) {
    return to.path === '/setup' ? true : '/setup';
  }

  if (to.path === '/setup') {
    return '/login';
  }

  if (!authStore.isLoggedIn && !to.meta.public) {
    return '/login';
  }

  if (authStore.isLoggedIn && to.path === '/login') {
    return '/home';
  }

  return true;
});
