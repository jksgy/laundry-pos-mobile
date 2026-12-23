<template>
  <div class="settings-layout">
    <div class="settings-menu">
      <button
        v-for="tab in visibleTabs"
        :key="tab.key"
        type="button"
        class="menu-btn"
        :class="{ active: activeTab === tab.key }"
        @click="activeTab = tab.key"
      >
        {{ tab.label }}
      </button>
    </div>

    <div class="settings-body">
      <ShopInfoTab v-if="activeTab === 'shop'" />
      <CatalogPriceTab v-else-if="activeTab === 'catalog'" />
      <MemberRulesTab v-else-if="activeTab === 'memberRules'" />
      <PrinterSettingsTab v-else-if="activeTab === 'printer'" />
      <StaffManageTab v-else-if="activeTab === 'staff'" />
      <BusinessRulesTab v-else-if="activeTab === 'rules'" />
      <MobileConnectTab v-else-if="activeTab === 'mobile'" />
      <DataManageTab v-else-if="activeTab === 'data'" />
      <AboutTab v-else-if="activeTab === 'about'" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useAuthStore } from '@renderer/stores/auth';
import { PERMISSIONS, type Permission } from '@shared/permissions';
import ShopInfoTab from './tabs/ShopInfoTab.vue';
import CatalogPriceTab from './tabs/CatalogPriceTab.vue';
import MemberRulesTab from './tabs/MemberRulesTab.vue';
import PrinterSettingsTab from './tabs/PrinterSettingsTab.vue';
import StaffManageTab from './tabs/StaffManageTab.vue';
import BusinessRulesTab from './tabs/BusinessRulesTab.vue';
import MobileConnectTab from './tabs/MobileConnectTab.vue';
import DataManageTab from './tabs/DataManageTab.vue';
import AboutTab from './tabs/AboutTab.vue';

interface TabItem {
  key: 'shop' | 'catalog' | 'memberRules' | 'printer' | 'staff' | 'rules' | 'mobile' | 'data' | 'about';
  label: string;
  permission?: Permission;
}

const allTabs: TabItem[] = [
  { key: 'shop', label: '店铺信息' },
  { key: 'catalog', label: '价格与服务' },
  { key: 'memberRules', label: '会员与储值', permission: PERMISSIONS.SETTING_MANAGE },
  { key: 'printer', label: '打印设置' },
  { key: 'staff', label: '员工管理', permission: PERMISSIONS.STAFF_MANAGE },
  { key: 'rules', label: '业务规则' },
  { key: 'mobile', label: '手机端连接' },
  { key: 'data', label: '数据管理' },
  { key: 'about', label: '关于系统' }
];

const authStore = useAuthStore();
const visibleTabs = computed(() =>
  allTabs.filter((tab) => !tab.permission || authStore.can(tab.permission))
);

const activeTab = ref<TabItem['key']>('shop');
</script>

<style scoped>
.settings-layout {
  display: grid;
  grid-template-columns: 200px 1fr;
  gap: 20px;
  align-items: start;
}

.settings-menu {
  background: #ffffff;
  border-radius: 12px;
  padding: 10px;
  border: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.menu-btn {
  height: 46px;
  padding: 0 16px;
  border: none;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  font-size: 16px;
  color: var(--color-text);
  cursor: pointer;
}

.menu-btn:hover {
  background: #f1f5f9;
}

.menu-btn.active {
  background: var(--color-primary-soft);
  color: var(--color-primary-hover);
  font-weight: 600;
}

.settings-body {
  min-width: 0;
}
</style>
