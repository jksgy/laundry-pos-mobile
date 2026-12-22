<template>
  <div class="reports-page">
    <!-- 顶部时间快捷栏 -->
    <el-card shadow="never" class="toolbar-card">
      <div class="toolbar">
        <div class="presets">
          <el-button
            v-for="p in presets"
            :key="p.key"
            :type="activePreset === p.key ? 'primary' : 'default'"
            size="small"
            @click="applyPreset(p.key)"
          >
            {{ p.label }}
          </el-button>
          <el-date-picker
            v-model="dateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            style="width: 245px"
            @change="onCustomDateChange"
          />
          <el-button type="primary" :loading="loading" @click="loadCurrentTab">刷新</el-button>
        </div>

        <div class="actions">
          <el-button v-if="canExport" type="success" plain @click="exportExcel">
            导出多 Sheet Excel
          </el-button>
          <el-button plain @click="printPage">打印当前报表</el-button>
        </div>
      </div>
    </el-card>

    <el-tabs v-model="activeTab" type="border-card" @tab-change="loadCurrentTab">
      <!-- 1. 营业概况 -->
      <el-tab-pane label="营业概况" name="summary">
        <el-alert
          type="info"
          :closable="false"
          class="mb-14"
          title="口径说明：营业实收按支付时间统计（现金+微信+支付宝，不含余额消费避免与充值重复）；余额消费、充值售卡、退款均单独列示；订单数与件数已剔除作废单。"
        />
        <div v-if="summary" class="kpi-grid">
          <div class="kpi-box">
            <div class="k">营业实收（不含余额）</div>
            <div class="v primary">{{ formatMoney(summary.realIncomeFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">会员余额消费</div>
            <div class="v">{{ formatMoney(summary.balanceConsumeFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">营业总创收（含余额）</div>
            <div class="v">{{ formatMoney(summary.totalOrderRevenueFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">现金流净收入</div>
            <div class="v green">{{ formatMoney(summary.netCashflowFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">有效订单 / 收衣件数</div>
            <div class="v">{{ summary.orderCount }} 单 / {{ summary.itemCount }} 件</div>
          </div>
          <div class="kpi-box">
            <div class="k">客单价 / 取衣件数</div>
            <div class="v">{{ formatMoney(summary.avgOrderFen) }} / {{ summary.pickedCount }} 件</div>
          </div>
          <div class="kpi-box">
            <div class="k">充值 / 售卡收款</div>
            <div class="v">{{ formatMoney(summary.rechargeFen) }} / {{ formatMoney(summary.cardSaleFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">非余额退款 / 退回余额</div>
            <div class="v danger">
              -{{ formatMoney(summary.refundNonBalanceFen) }} / -{{ formatMoney(summary.refundBalanceFen) }}
            </div>
          </div>
        </div>

        <el-table :data="trendRows" border stripe size="small" class="mt-16" max-height="360">
          <el-table-column prop="date" label="日期" width="120" />
          <el-table-column prop="orderCount" label="订单数" width="90" align="right" />
          <el-table-column label="营业实收" align="right">
            <template #default="{ row }">{{ formatMoney(row.realIncomeFen) }}</template>
          </el-table-column>
          <el-table-column label="余额消费" align="right">
            <template #default="{ row }">{{ formatMoney(row.balanceConsumeFen) }}</template>
          </el-table-column>
          <el-table-column label="充值收款" align="right">
            <template #default="{ row }">{{ formatMoney(row.rechargeFen) }}</template>
          </el-table-column>
          <el-table-column label="支出" align="right">
            <template #default="{ row }">{{ formatMoney(row.expenseFen) }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- 2. 支付方式 -->
      <el-tab-pane label="支付方式" name="payMethod">
        <el-alert
          type="info"
          :closable="false"
          class="mb-14"
          title="口径说明：严格基于 payment 表支付发生时间聚合，与员工交班单按渠道汇总口径完全一致。"
        />
        <el-table :data="payMethodRows" border stripe>
          <el-table-column prop="label" label="支付方式" width="120" />
          <el-table-column label="订单/保管费收款" align="right">
            <template #default="{ row }">{{ formatMoney(row.orderInFen) }}</template>
          </el-table-column>
          <el-table-column label="储值充值收款" align="right">
            <template #default="{ row }">{{ formatMoney(row.rechargeInFen) }}</template>
          </el-table-column>
          <el-table-column label="次卡售卡收款" align="right">
            <template #default="{ row }">{{ formatMoney(row.cardSaleInFen) }}</template>
          </el-table-column>
          <el-table-column label="退款/撤销支出" align="right">
            <template #default="{ row }">-{{ formatMoney(row.refundOutFen) }}</template>
          </el-table-column>
          <el-table-column label="渠道净额" align="right">
            <template #default="{ row }">
              <strong>{{ formatMoney(row.netFen) }}</strong>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- 3. 品类与服务 -->
      <el-tab-pane label="品类与服务" name="category">
        <el-alert
          type="info"
          :closable="false"
          class="mb-14"
          title="口径说明：按开单时间统计有效订单与有效衣物（已剔除作废单与作废衣物）。"
        />
        <div class="two-col">
          <div>
            <h4 class="sub-title">按品类销售排行</h4>
            <el-table :data="categoryRows" border stripe size="small" max-height="420">
              <el-table-column prop="categoryName" label="品类" />
              <el-table-column prop="itemCount" label="件数" width="85" align="right" />
              <el-table-column label="金额" width="120" align="right">
                <template #default="{ row }">{{ formatMoney(row.amountFen) }}</template>
              </el-table-column>
            </el-table>
          </div>
          <div>
            <h4 class="sub-title">按服务类型统计</h4>
            <el-table :data="serviceRows" border stripe size="small" max-height="420">
              <el-table-column prop="serviceTypeName" label="服务类型" />
              <el-table-column prop="itemCount" label="件数" width="85" align="right" />
              <el-table-column label="金额" width="120" align="right">
                <template #default="{ row }">{{ formatMoney(row.amountFen) }}</template>
              </el-table-column>
            </el-table>
          </div>
        </div>
      </el-tab-pane>

      <!-- 4. 员工业绩 -->
      <el-tab-pane label="员工业绩" name="staff">
        <el-alert
          type="info"
          :closable="false"
          class="mb-14"
          title="口径说明：员工收款、充值与退款均按 payment.staff_id 统计，与对应员工的交班单合计完全一致。"
        />
        <el-table :data="staffRows" border stripe>
          <el-table-column prop="staffName" label="员工姓名" width="120" />
          <el-table-column prop="orderCount" label="开单数" width="90" align="right" />
          <el-table-column prop="itemCount" label="收衣件数" width="95" align="right" />
          <el-table-column label="订单实收" align="right">
            <template #default="{ row }">{{ formatMoney(row.realIncomeFen) }}</template>
          </el-table-column>
          <el-table-column label="余额消费" align="right">
            <template #default="{ row }">{{ formatMoney(row.balanceConsumeFen) }}</template>
          </el-table-column>
          <el-table-column label="充值/售卡" align="right">
            <template #default="{ row }">{{ formatMoney(row.rechargeFen) }}</template>
          </el-table-column>
          <el-table-column label="退款总额" align="right">
            <template #default="{ row }">-{{ formatMoney(row.refundFen) }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- 5. 会员分析 -->
      <el-tab-pane label="会员分析" name="member">
        <el-alert
          type="info"
          :closable="false"
          class="mb-14"
          title="口径说明：新增会员、充值与消费按所选区间统计；余额总负债与沉睡会员数为截至当前的实时快照。"
        />
        <div v-if="memberStat" class="kpi-grid">
          <div class="kpi-box">
            <div class="k">区间新增会员</div>
            <div class="v">{{ memberStat.newMemberCount }} 人</div>
          </div>
          <div class="kpi-box">
            <div class="k">区间储值实充 / 赠送</div>
            <div class="v">
              {{ formatMoney(memberStat.rechargeTotalFen) }} / {{ formatMoney(memberStat.rechargeGiftFen) }}
            </div>
          </div>
          <div class="kpi-box">
            <div class="k">区间会员余额消费</div>
            <div class="v">{{ formatMoney(memberStat.balanceConsumeFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">当前活跃会员总数</div>
            <div class="v">{{ memberStat.totalActiveMembers }} 人</div>
          </div>
          <div class="kpi-box">
            <div class="k">余额总负债（本金 + 赠送）</div>
            <div class="v danger">{{ formatMoney(memberStat.totalLiabilityFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">其中本金负债 / 赠送余额</div>
            <div class="v">
              {{ formatMoney(memberStat.totalPrincipalLiabilityFen) }} / {{ formatMoney(memberStat.totalGiftLiabilityFen) }}
            </div>
          </div>
          <div class="kpi-box">
            <div class="k">30 天未消费沉睡会员</div>
            <div class="v">{{ memberStat.sleeping30Count }} 人</div>
          </div>
          <div class="kpi-box">
            <div class="k">90 天未消费沉睡会员</div>
            <div class="v">{{ memberStat.sleeping90Count }} 人</div>
          </div>
        </div>
      </el-tab-pane>

      <!-- 6. 支出统计 -->
      <el-tab-pane label="支出统计" name="expense">
        <el-alert
          type="info"
          :closable="false"
          class="mb-14"
          title="口径说明：按支出发生日期（expense.occurred_at）汇总，包含门店日常开销与异常衣物赔付支出。"
        />
        <div v-if="expenseStat" class="mb-14">
          区间总支出：<strong class="danger-val">{{ formatMoney(expenseStat.totalExpenseFen) }}</strong>
        </div>
        <div class="two-col">
          <el-table :data="expenseStat?.byCategory ?? []" border stripe size="small">
            <el-table-column prop="category" label="支出分类" />
            <el-table-column prop="count" label="笔数" width="80" align="right" />
            <el-table-column label="金额" width="120" align="right">
              <template #default="{ row }">{{ formatMoney(row.amountFen) }}</template>
            </el-table-column>
          </el-table>
          <el-table :data="expenseStat?.byPayMethod ?? []" border stripe size="small">
            <el-table-column prop="label" label="支付方式" />
            <el-table-column label="金额" width="140" align="right">
              <template #default="{ row }">{{ formatMoney(row.amountFen) }}</template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <!-- 7. 利润报表（需 REPORT_PROFIT 权限） -->
      <el-tab-pane v-if="canViewProfit" label="经营利润" name="profit">
        <el-alert
          type="info"
          :closable="false"
          class="mb-14"
          title="口径说明：经营毛利 =（营业实收 + 会员余额消费 - 订单退款）- 区间内总支出（仅限具备利润查看权限的店长查看）。"
        />
        <div v-if="profitStat" class="kpi-grid">
          <div class="kpi-box">
            <div class="k">营业总收入（实收+余额消费）</div>
            <div class="v">{{ formatMoney(profitStat.orderRevenueFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">订单退款</div>
            <div class="v danger">-{{ formatMoney(profitStat.orderRefundFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">总支出</div>
            <div class="v danger">-{{ formatMoney(profitStat.totalExpenseFen) }}</div>
          </div>
          <div class="kpi-box">
            <div class="k">经营毛利润</div>
            <div class="v" :class="profitStat.grossProfitFen >= 0 ? 'green' : 'danger'">
              {{ formatMoney(profitStat.grossProfitFen) }}
            </div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import dayjs from 'dayjs';
import { ElMessage } from 'element-plus';
import { reportApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { formatMoney } from '@shared/money';
import { PERMISSIONS } from '@shared/permissions';
import type {
  BusinessSummaryVO,
  CategoryStatVO,
  DailyTrendPointVO,
  ExpenseReportVO,
  MemberReportVO,
  PayMethodStatVO,
  ProfitReportVO,
  ServiceStatVO,
  StaffStatVO
} from '@shared/report';

const authStore = useAuthStore();
const canViewProfit = computed(() => authStore.can(PERMISSIONS.REPORT_PROFIT));
const canExport = computed(() => authStore.can(PERMISSIONS.DATA_EXPORT));

const presets = [
  { key: 'today', label: '今日' },
  { key: 'yesterday', label: '昨日' },
  { key: 'week', label: '本周' },
  { key: 'month', label: '本月' },
  { key: 'lastMonth', label: '上月' }
] as const;

const activePreset = ref<string>('month');
const activeTab = ref('summary');
const loading = ref(false);
const dateRange = ref<[string, string]>([
  dayjs().startOf('month').format('YYYY-MM-DD'),
  dayjs().format('YYYY-MM-DD')
]);

const summary = ref<BusinessSummaryVO | null>(null);
const trendRows = ref<DailyTrendPointVO[]>([]);
const payMethodRows = ref<PayMethodStatVO[]>([]);
const categoryRows = ref<CategoryStatVO[]>([]);
const serviceRows = ref<ServiceStatVO[]>([]);
const staffRows = ref<StaffStatVO[]>([]);
const memberStat = ref<MemberReportVO | null>(null);
const expenseStat = ref<ExpenseReportVO | null>(null);
const profitStat = ref<ProfitReportVO | null>(null);

function applyPreset(key: string): void {
  activePreset.value = key;
  const now = dayjs();
  if (key === 'today') {
    const d = now.format('YYYY-MM-DD');
    dateRange.value = [d, d];
  } else if (key === 'yesterday') {
    const d = now.subtract(1, 'day').format('YYYY-MM-DD');
    dateRange.value = [d, d];
  } else if (key === 'week') {
    const start = now.subtract((now.day() + 6) % 7, 'day').format('YYYY-MM-DD');
    dateRange.value = [start, now.format('YYYY-MM-DD')];
  } else if (key === 'month') {
    dateRange.value = [now.startOf('month').format('YYYY-MM-DD'), now.format('YYYY-MM-DD')];
  } else if (key === 'lastMonth') {
    const lm = now.subtract(1, 'month');
    dateRange.value = [lm.startOf('month').format('YYYY-MM-DD'), lm.endOf('month').format('YYYY-MM-DD')];
  }
  void loadCurrentTab();
}

function onCustomDateChange(): void {
  activePreset.value = 'custom';
  void loadCurrentTab();
}

async function loadCurrentTab(): Promise<void> {
  if (!dateRange.value || dateRange.value.length < 2) return;
  const range = { startDate: dateRange.value[0], endDate: dateRange.value[1] };
  loading.value = true;
  try {
    if (activeTab.value === 'summary') {
      const [s, t] = await Promise.all([reportApi.summary(range), reportApi.dailyTrend(range)]);
      summary.value = s;
      trendRows.value = t;
    } else if (activeTab.value === 'payMethod') {
      payMethodRows.value = await reportApi.byPayMethod(range);
    } else if (activeTab.value === 'category') {
      const [c, s] = await Promise.all([reportApi.byCategory(range), reportApi.byService(range)]);
      categoryRows.value = c;
      serviceRows.value = s;
    } else if (activeTab.value === 'staff') {
      staffRows.value = await reportApi.byStaff(range);
    } else if (activeTab.value === 'member') {
      memberStat.value = await reportApi.memberStats(range);
    } else if (activeTab.value === 'expense') {
      expenseStat.value = await reportApi.expenseStats(range);
    } else if (activeTab.value === 'profit' && canViewProfit.value) {
      profitStat.value = await reportApi.profit(range);
    }
  } finally {
    loading.value = false;
  }
}

async function exportExcel(): Promise<void> {
  const range = { startDate: dateRange.value[0], endDate: dateRange.value[1] };
  const res = await reportApi.exportExcel(range);
  if (res) ElMessage.success(`多 Sheet 报表已导出至：${res.filePath}`);
}

function printPage(): void {
  window.print();
}

onMounted(() => {
  void loadCurrentTab();
});
</script>

<style scoped>
.reports-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.toolbar-card {
  border-radius: 12px;
}
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.presets,
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}
.kpi-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 14px;
}
.kpi-box .k {
  font-size: 13px;
  color: #64748b;
}
.kpi-box .v {
  margin-top: 6px;
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
}
.kpi-box .v.primary {
  color: var(--color-primary);
}
.kpi-box .v.green {
  color: #16a34a;
}
.kpi-box .v.danger,
.danger-val {
  color: #dc2626;
}
.two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.sub-title {
  margin: 0 0 8px;
  font-size: 15px;
}
.mb-14 {
  margin-bottom: 14px;
}
.mt-16 {
  margin-top: 16px;
}
</style>
