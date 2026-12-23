<template>
  <div class="reports-page">
    <div class="range-bar">
      <button
        v-for="opt in rangeOptions"
        :key="opt.key"
        type="button"
        class="range-btn"
        :class="{ active: rangeKey === opt.key }"
        @click="selectRange(opt.key)"
      >
        {{ opt.label }}
      </button>
    </div>

    <van-pull-refresh v-model="loading" @refresh="loadReports">
      <div class="report-body">
        <div class="date-caption">统计区间：{{ currentRange.startDate }} 至 {{ currentRange.endDate }}</div>

        <!-- 经营总览 -->
        <div class="card-box hero-report">
          <div class="hr-top">
            <div>
              <div class="hr-label">期间净现金流（实收+充值+售卡-退款）</div>
              <div class="hr-val">¥{{ fenToYuan(summary?.netCashflowFen ?? 0) }}</div>
            </div>
            <div class="hr-profit">
              <div class="hr-label">毛利估算</div>
              <div class="hr-pval">¥{{ fenToYuan(profit?.grossProfitFen ?? 0) }}</div>
            </div>
          </div>

          <div class="hr-grid">
            <div>
              <div class="sub-k">营业实收</div>
              <div class="sub-v">¥{{ fenToYuan(summary?.realIncomeFen ?? 0) }}</div>
            </div>
            <div>
              <div class="sub-k">余额消费</div>
              <div class="sub-v">¥{{ fenToYuan(summary?.balanceConsumeFen ?? 0) }}</div>
            </div>
            <div>
              <div class="sub-k">储值收款</div>
              <div class="sub-v">¥{{ fenToYuan(summary?.rechargeFen ?? 0) }}</div>
            </div>
            <div>
              <div class="sub-k">日常支出</div>
              <div class="sub-v">¥{{ fenToYuan(profit?.totalExpenseFen ?? 0) }}</div>
            </div>
            <div>
              <div class="sub-k">开单 / 收衣</div>
              <div class="sub-v">{{ summary?.orderCount ?? 0 }} / {{ summary?.itemCount ?? 0 }}</div>
            </div>
            <div>
              <div class="sub-k">客单价</div>
              <div class="sub-v">¥{{ fenToYuan(summary?.avgOrderFen ?? 0) }}</div>
            </div>
          </div>
        </div>

        <!-- 每日营收趋势柱图 -->
        <div class="card-box">
          <div class="block-title">每日营收趋势（实收 + 余额消费）</div>
          <div v-if="dailyTrend.length > 0" class="bar-chart">
            <div v-for="pt in dailyTrend.slice(-10)" :key="pt.date" class="bar-col">
              <div class="bar-amt">
                {{
                  pt.realIncomeFen + pt.balanceConsumeFen > 0
                    ? Math.round((pt.realIncomeFen + pt.balanceConsumeFen) / 100)
                    : ''
                }}
              </div>
              <div class="bar-track">
                <div
                  class="bar-fill"
                  :style="{ height: `${calcBarHeight(pt.realIncomeFen + pt.balanceConsumeFen)}%` }"
                ></div>
              </div>
              <div class="bar-date">{{ pt.date.slice(5) }}</div>
            </div>
          </div>
          <van-empty v-else image-size="60" description="暂无趋势数据" />
        </div>

        <!-- 支付方式占比 -->
        <div class="card-box">
          <div class="block-title">支付方式净额统计</div>
          <div v-if="payMethods.length > 0" class="progress-list">
            <div v-for="pm in payMethods" :key="pm.payMethod" class="prog-item">
              <div class="prog-head">
                <span>{{ pm.label }}</span>
                <strong>¥{{ fenToYuan(pm.netFen) }}</strong>
              </div>
              <div class="prog-bar">
                <div
                  class="prog-fill"
                  :style="{ width: `${calcPayPercent(pm.netFen)}%` }"
                ></div>
              </div>
            </div>
          </div>
          <van-empty v-else image-size="60" description="暂无支付统计" />
        </div>

        <!-- 热门品类排行 -->
        <div class="card-box">
          <div class="block-title">热门衣物品类 Top 8</div>
          <van-cell-group v-if="categories.length > 0" :border="false">
            <van-cell
              v-for="(c, idx) in categories.slice(0, 8)"
              :key="c.categoryName"
              :title="`${idx + 1}. ${c.categoryName}`"
              :label="`共洗护 ${c.itemCount} 件`"
              :value="`¥${fenToYuan(c.amountFen)}`"
            />
          </van-cell-group>
          <van-empty v-else image-size="60" description="暂无品类统计" />
        </div>

        <!-- 员工绩效 -->
        <div class="card-box">
          <div class="block-title">员工绩效统计</div>
          <van-cell-group v-if="staffStats.length > 0" :border="false">
            <van-cell
              v-for="s in staffStats"
              :key="s.staffId"
              :title="s.staffName"
              :label="`开单 ${s.orderCount} 单 · 收衣 ${s.itemCount} 件 · 充值 ¥${fenToYuan(s.rechargeFen)}`"
              :value="`实收 ¥${fenToYuan(s.realIncomeFen)}`"
            />
          </van-cell-group>
          <van-empty v-else image-size="60" description="暂无员工绩效数据" />
        </div>
      </div>
    </van-pull-refresh>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { showFailToast } from 'vant';
import dayjs from 'dayjs';
import { IPC_CHANNELS } from '@shared/ipc';
import type {
  BusinessSummaryVO,
  CategoryStatVO,
  DailyTrendPointVO,
  PayMethodStatVO,
  ProfitReportVO,
  StaffStatVO
} from '@shared/report';
import { fenToYuan } from '@shared/money';
import { mobileApi } from '@/api/client';

type RangeKey = 'today' | '7d' | 'month' | '30d';

const rangeOptions: Array<{ key: RangeKey; label: string }> = [
  { key: 'today', label: '今日' },
  { key: '7d', label: '近 7 天' },
  { key: 'month', label: '本月' },
  { key: '30d', label: '近 30 天' }
];

const rangeKey = ref<RangeKey>('7d');
const loading = ref(false);
const summary = ref<BusinessSummaryVO | null>(null);
const profit = ref<ProfitReportVO | null>(null);
const payMethods = ref<PayMethodStatVO[]>([]);
const categories = ref<CategoryStatVO[]>([]);
const staffStats = ref<StaffStatVO[]>([]);
const dailyTrend = ref<DailyTrendPointVO[]>([]);

const currentRange = computed(() => {
  const endDate = dayjs().format('YYYY-MM-DD');
  if (rangeKey.value === 'today') return { startDate: endDate, endDate };
  if (rangeKey.value === '7d') {
    return { startDate: dayjs().subtract(6, 'day').format('YYYY-MM-DD'), endDate };
  }
  if (rangeKey.value === 'month') {
    return { startDate: dayjs().startOf('month').format('YYYY-MM-DD'), endDate };
  }
  return { startDate: dayjs().subtract(29, 'day').format('YYYY-MM-DD'), endDate };
});

const maxDailyRevenue = computed(() => {
  const max = Math.max(
    ...dailyTrend.value.slice(-10).map((d) => d.realIncomeFen + d.balanceConsumeFen),
    1
  );
  return max;
});

const maxPayNet = computed(() => Math.max(...payMethods.value.map((p) => Math.max(0, p.netFen)), 1));

function calcBarHeight(val: number): number {
  if (val <= 0) return 4;
  return Math.max(8, Math.round((val / maxDailyRevenue.value) * 100));
}

function calcPayPercent(val: number): number {
  if (val <= 0) return 0;
  return Math.max(4, Math.round((val / maxPayNet.value) * 100));
}

function selectRange(key: RangeKey): void {
  rangeKey.value = key;
  void loadReports();
}

async function loadReports(): Promise<void> {
  loading.value = true;
  const range = currentRange.value;
  try {
    const [sumRes, profRes, pmRes, catRes, stfRes, trendRes] = await Promise.all([
      mobileApi.rpc<BusinessSummaryVO>(IPC_CHANNELS.REPORT_SUMMARY, range),
      mobileApi.rpc<ProfitReportVO>(IPC_CHANNELS.REPORT_PROFIT, range),
      mobileApi.rpc<PayMethodStatVO[]>(IPC_CHANNELS.REPORT_BY_PAY_METHOD, range),
      mobileApi.rpc<CategoryStatVO[]>(IPC_CHANNELS.REPORT_BY_CATEGORY, range),
      mobileApi.rpc<StaffStatVO[]>(IPC_CHANNELS.REPORT_BY_STAFF, range),
      mobileApi.rpc<DailyTrendPointVO[]>(IPC_CHANNELS.REPORT_DAILY_TREND, range)
    ]);
    summary.value = sumRes;
    profit.value = profRes;
    payMethods.value = pmRes;
    categories.value = catRes;
    staffStats.value = stfRes;
    dailyTrend.value = trendRes;
  } catch (err) {
    showFailToast((err as Error).message || '加载经营报表失败');
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadReports();
});
</script>

<style scoped>
.reports-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
}

.range-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  padding: 10px 12px;
  background: #ffffff;
}

.range-btn {
  height: 34px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #f8fafc;
  font-size: 13px;
  color: #475569;
}

.range-btn.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
  font-weight: 600;
}

.report-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.date-caption {
  font-size: 12px;
  color: #64748b;
  text-align: center;
}

.hero-report {
  background: linear-gradient(135deg, #0f766e, #0d9488);
  color: #ffffff;
}

.hr-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.22);
}

.hr-label {
  font-size: 11px;
  opacity: 0.88;
}

.hr-val {
  font-size: 26px;
  font-weight: 700;
  margin-top: 4px;
}

.hr-profit {
  text-align: right;
}

.hr-pval {
  font-size: 18px;
  font-weight: 700;
  margin-top: 4px;
}

.hr-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding-top: 12px;
}

.sub-k {
  font-size: 11px;
  opacity: 0.85;
}

.sub-v {
  font-size: 14px;
  font-weight: 700;
  margin-top: 3px;
}

.block-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 12px;
  color: #0f172a;
}

.bar-chart {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 6px;
  height: 145px;
  padding-top: 16px;
}

.bar-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
}

.bar-amt {
  font-size: 10px;
  color: #0f766e;
  height: 14px;
}

.bar-track {
  flex: 1;
  width: 100%;
  max-width: 24px;
  display: flex;
  align-items: flex-end;
  background: #f1f5f9;
  border-radius: 6px;
  overflow: hidden;
  margin: 4px 0;
}

.bar-fill {
  width: 100%;
  background: linear-gradient(180deg, #14b8a6, #0f766e);
  border-radius: 6px 6px 0 0;
}

.bar-date {
  font-size: 10px;
  color: #64748b;
}

.progress-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.prog-head {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  margin-bottom: 4px;
}

.prog-bar {
  height: 8px;
  background: #e2e8f0;
  border-radius: 999px;
  overflow: hidden;
}

.prog-fill {
  height: 100%;
  background: #0f766e;
  border-radius: 999px;
}
</style>
