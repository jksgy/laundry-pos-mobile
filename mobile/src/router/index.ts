import { createRouter, createWebHashHistory } from 'vue-router';
import ConnectView from '@/views/ConnectView.vue';
import LoginView from '@/views/LoginView.vue';
import HomeView from '@/views/HomeView.vue';

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/connect' },
    { path: '/connect', component: ConnectView },
    { path: '/login', component: LoginView },
    { path: '/home', component: HomeView }
  ]
});
