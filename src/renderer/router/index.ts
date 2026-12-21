import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@renderer/stores/auth';
import SetupView from '@renderer/views/setup/SetupView.vue';
import LoginView from '@renderer/views/login/LoginView.vue';
import MainLayout from '@renderer/layouts/MainLayout.vue';
import HomeView from '@renderer/views/home/HomeView.vue';
import SettingsView from '@renderer/views/settings/SettingsView.vue';
import StagePlaceholder from '@renderer/components/StagePlaceholder.vue';

const routes: RouteRecordRaw[] = [
  { path: '/setup', name: 'setup', component: SetupView, meta: { public: true } },
  { path: '/login', name: 'login', component: LoginView, meta: { public: true } },
  {
    path: '/',
    component: MainLayout,
    redirect: '/home',
    children: [
      { path: 'home', name: 'home', component: HomeView },
      {
        path: 'receive',
        name: 'receive',
        component: StagePlaceholder,
        props: {
          title: '收衣开单',
          stage: '阶段 2 实现',
          description: '支持品类网格、拼音速搜、瑕疵拍照、挂单结算与小票/标签打印。'
        }
      },
      {
        path: 'pickup',
        name: 'pickup',
        component: StagePlaceholder,
        props: {
          title: '扫码取衣',
          stage: '阶段 4 实现',
          description: '支持扫小票/标签、部分取衣、附件核对、超期保管费与欠款结清。'
        }
      },
      {
        path: 'items',
        name: 'items',
        component: StagePlaceholder,
        props: {
          title: '衣物与格架管理',
          stage: '阶段 4 实现',
          description: '支持批量扫码改状态、智能格架分配与衣物全生命周期时间线。'
        }
      },
      {
        path: 'orders',
        name: 'orders',
        component: StagePlaceholder,
        props: {
          title: '订单管理',
          stage: '阶段 2 / 5 实现',
          description: '支持多条件查询、详情查看、重打票据、订单修改、作废与原路退款。'
        }
      },
      {
        path: 'members',
        name: 'members',
        component: StagePlaceholder,
        props: {
          title: '会员管理',
          stage: '阶段 3 实现',
          description: '支持会员档案、等级折扣、本金/赠送分账充值、次卡与老会员导入。'
        }
      },
      {
        path: 'reports',
        name: 'reports',
        component: StagePlaceholder,
        props: {
          title: '营业报表统计',
          stage: '阶段 6 实现',
          description: '支持营业概况、支付方式、品类服务、员工业绩、支出与利润报表及导出。'
        }
      },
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
