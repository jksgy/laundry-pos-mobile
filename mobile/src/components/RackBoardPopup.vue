<template>
  <van-popup
    :show="show"
    position="right"
    :style="{ width: '100%', height: '100%' }"
    @update:show="emit('update:show', $event)"
    @opened="loadRacks"
  >
    <div class="rack-page safe-top">
      <van-nav-bar
        title="挂衣格架全景"
        left-text="返回"
        left-arrow
        @click-left="emit('update:show', false)"
      >
        <template #right>
          <span class="nav-refresh" @click="loadRacks">刷新</span>
        </template>
      </van-nav-bar>

      <div class="summary-bar">
        <div class="sum-chip">总计 {{ racks.length }}</div>
        <div class="sum-chip occupied">已占 {{ occupiedCount }}</div>
        <div class="sum-chip free">空闲 {{ freeCount }}</div>
      </div>

      <van-search
        v-model="keyword"
        placeholder="搜架位号（如 A-01）/ 顾客 / 手机号 / 品类"
      />

      <div class="filter-bar">
        <button
          v-for="f in filterOptions"
          :key="f.key"
          type="button"
          class="flt-btn"
          :class="{ active: statusFilter === f.key }"
          @click="statusFilter = f.key"
        >
          {{ f.label }}
        </button>
      </div>

      <div class="rack-scroll">
        <div v-if="loading" class="center-box">
          <van-loading size="24px">正在加载格架分布...</van-loading>
        </div>

        <template v-else>
          <div v-for="group in groupedRacks" :key="group.rowCode" class="row-group">
            <div class="row-title">
              <strong>{{ group.rowCode }} 排</strong>
              <span class="row-stat">
                已占 {{ group.occupied }} / {{ group.items.length }}
              </span>
            </div>
            <div class="slot-grid">
              <button
                v-for="slot in group.items"
                :key="slot.id"
                type="button"
                class="slot-card"
                :class="slot.status"
                @click="onTapSlot(slot)"
              >
                <div class="slot-no">{{ slot.rackNo }}</div>
                <div class="slot-sub">
                  {{ slot.status === 'occupied' ? slot.customerName || '已占用' : '空闲' }}
                </div>
              </button>
            </div>
          </div>

          <van-empty v-if="groupedRacks.length === 0" description="没有符合条件的格架" />
        </template>
      </div>

      <!-- 占用架位衣物详情弹窗 -->
      <van-popup v-model:show="slotPopupVisible" position="bottom" round :style="{ height: '48%' }">
        <div v-if="activeSlot" class="slot-detail">
          <div class="sd-head">
            <span>架位 {{ activeSlot.rackNo }}</span>
            <van-icon name="cross" size="20" @click="slotPopupVisible = false" />
          </div>
          <van-cell-group inset>
            <van-cell title="衣物编码" :value="activeSlot.itemNo || '-'" />
            <van-cell title="衣物品类" :value="activeSlot.categoryName || '-'" />
            <van-cell title="所属订单" :value="activeSlot.orderNo || '-'" />
            <van-cell title="顾客姓名" :value="activeSlot.customerName || '-'" />
            <van-cell title="顾客手机" :value="activeSlot.customerPhone || '-'" />
            <van-cell title="上架时间" :value="activeSlot.doneAt || '-'" />
          </van-cell-group>
          <div v-if="activeSlot.customerPhone" class="sd-foot">
            <a :href="`tel:${activeSlot.customerPhone}`" class="call-link">
              <van-button type="primary" block round icon="phone-o">
                一键拨打顾客电话（{{ activeSlot.customerPhone }}）
              </van-button>
            </a>
          </div>
        </div>
      </van-popup>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { showFailToast, showToast } from 'vant';
import { IPC_CHANNELS } from '@shared/ipc';
import type { RackVO } from '@shared/ops';
import { mobileApi } from '@/api/client';

defineProps<{
  show: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
}>();

const loading = ref(false);
const racks = ref<RackVO[]>([]);
const keyword = ref('');
const statusFilter = ref<'all' | 'occupied' | 'free'>('all');
const slotPopupVisible = ref(false);
const activeSlot = ref<RackVO | null>(null);

const filterOptions: Array<{ key: 'all' | 'occupied' | 'free'; label: string }> = [
  { key: 'all', label: '全部架位' },
  { key: 'occupied', label: '仅看已占用' },
  { key: 'free', label: '仅看空闲' }
];

const occupiedCount = computed(() => racks.value.filter((r) => r.status === 'occupied').length);
const freeCount = computed(() => racks.value.filter((r) => r.status === 'free').length);

const groupedRacks = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  const filtered = racks.value.filter((r) => {
    if (statusFilter.value !== 'all' && r.status !== statusFilter.value) return false;
    if (!kw) return true;
    return (
      r.rackNo.toLowerCase().includes(kw) ||
      (r.customerName || '').toLowerCase().includes(kw) ||
      (r.customerPhone || '').toLowerCase().includes(kw) ||
      (r.categoryName || '').toLowerCase().includes(kw) ||
      (r.itemNo || '').toLowerCase().includes(kw)
    );
  });

  const map = new Map<string, RackVO[]>();
  for (const r of filtered) {
    const arr = map.get(r.rowCode) ?? [];
    arr.push(r);
    map.set(r.rowCode, arr);
  }
  return Array.from(map.entries()).map(([rowCode, items]) => ({
    rowCode,
    items,
    occupied: items.filter((i) => i.status === 'occupied').length
  }));
});

async function loadRacks(): Promise<void> {
  loading.value = true;
  try {
    racks.value = await mobileApi.rpc<RackVO[]>(IPC_CHANNELS.RACK_LIST);
  } catch (err) {
    showFailToast((err as Error).message || '加载格架失败');
  } finally {
    loading.value = false;
  }
}

function onTapSlot(slot: RackVO): void {
  if (slot.status !== 'occupied') {
    showToast(`架位 ${slot.rackNo} 当前空闲`);
    return;
  }
  activeSlot.value = slot;
  slotPopupVisible.value = true;
}
</script>

<style scoped>
.rack-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
}

.nav-refresh {
  color: #ffffff;
  font-size: 14px;
}

.summary-bar {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding: 10px 12px 4px;
  background: #ffffff;
}

.sum-chip {
  text-align: center;
  padding: 7px 4px;
  border-radius: 8px;
  background: #f1f5f9;
  font-size: 13px;
  font-weight: 600;
  color: #334155;
}

.sum-chip.occupied {
  background: #ccfbf1;
  color: #0f766e;
}

.sum-chip.free {
  background: #f8fafc;
  color: #64748b;
  border: 1px solid #e2e8f0;
}

.filter-bar {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding: 0 12px 10px;
  background: #ffffff;
}

.flt-btn {
  height: 32px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  font-size: 12px;
  color: #475569;
}

.flt-btn.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
  font-weight: 600;
}

.rack-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.center-box {
  padding: 36px 0;
  text-align: center;
}

.row-group {
  background: #ffffff;
  border-radius: 12px;
  padding: 12px;
  margin-bottom: 12px;
}

.row-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
  margin-bottom: 10px;
}

.row-stat {
  font-size: 12px;
  color: #64748b;
}

.slot-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.slot-card {
  border-radius: 10px;
  padding: 8px 4px;
  text-align: center;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
}

.slot-card.occupied {
  border-color: #0f766e;
  background: #f0fdfa;
}

.slot-card.disabled {
  opacity: 0.45;
}

.slot-no {
  font-size: 13px;
  font-weight: 700;
  color: #0f172a;
}

.slot-card.occupied .slot-no {
  color: #0f766e;
}

.slot-sub {
  font-size: 11px;
  color: #64748b;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.slot-detail {
  padding: 14px 0 18px;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
}

.sd-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 16px 10px;
  font-size: 16px;
  font-weight: 700;
}

.sd-foot {
  padding: 14px 16px 0;
  margin-top: auto;
}

.call-link {
  text-decoration: none;
  display: block;
}
</style>
