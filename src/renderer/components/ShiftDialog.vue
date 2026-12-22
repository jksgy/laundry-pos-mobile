<template>
  <div>
    <!-- 开班备用金弹窗 -->
    <el-dialog
      v-model="openShiftVisible"
      title="开班录入备用金"
      width="420px"
      :close-on-click-modal="false"
    >
      <p class="tip-text">
        当前员工 <strong>{{ authStore.currentStaff?.name }}</strong> 尚未开班，请录入收银抽屉期初备用金（元）：
      </p>
      <el-input-number
        v-model="openingCashYuan"
        :min="0"
        :precision="2"
        :step="50"
        size="large"
        style="width: 100%"
      />
      <template #footer>
        <el-button @click="openShiftVisible = false">稍后开班</el-button>
        <el-button type="primary" :loading="submitting" @click="confirmOpenShift">
          确认开班
        </el-button>
      </template>
    </el-dialog>

    <!-- 交班对账弹窗（含历史交班查询 Tab） -->
    <el-dialog v-model="closeShiftVisible" title="交班对账与班次历史" width="760px">
      <el-tabs v-model="activeTab" @tab-change="onTabChange">
        <el-tab-pane label="当前班次交班" name="current">
          <div v-if="!currentShift" class="empty-shift">
            <p>您当前尚未开班。</p>
            <el-button type="primary" @click="triggerOpenShift">立即开班</el-button>
          </div>
          <div v-else>
            <el-alert
              v-if="currentShift.isCrossDay"
              type="warning"
              show-icon
              :closable="false"
              class="mb-12"
              :title="`检测到跨日未交班（开班时间：${currentShift.startAt}），请先完成上一班交班后再开启新班次！`"
            />

            <el-descriptions :column="3" border size="small">
              <el-descriptions-item label="开班时间">{{ currentShift.startAt }}</el-descriptions-item>
              <el-descriptions-item label="收衣单数 / 件数">
                {{ currentShift.stats.orderCount }} 单 / {{ currentShift.stats.receivedItemCount }} 件
              </el-descriptions-item>
              <el-descriptions-item label="取衣件数 / 次卡抵扣">
                {{ currentShift.stats.pickedItemCount }} 件 / {{ currentShift.stats.cardDeductTimes }} 次
              </el-descriptions-item>
              <el-descriptions-item label="订单现金">{{ formatMoney(currentShift.stats.orderIncomeCash) }}</el-descriptions-item>
              <el-descriptions-item label="订单微信">{{ formatMoney(currentShift.stats.orderIncomeWechat) }}</el-descriptions-item>
              <el-descriptions-item label="订单支付宝">{{ formatMoney(currentShift.stats.orderIncomeAlipay) }}</el-descriptions-item>
              <el-descriptions-item label="会员余额消费">{{ formatMoney(currentShift.stats.orderIncomeBalance) }}</el-descriptions-item>
              <el-descriptions-item label="充值现金 / 微信 / 支付宝">
                {{ formatMoney(currentShift.stats.rechargeCash) }} / {{ formatMoney(currentShift.stats.rechargeWechat) }} / {{ formatMoney(currentShift.stats.rechargeAlipay) }}
              </el-descriptions-item>
              <el-descriptions-item label="现金退款 / 现金支出">
                -{{ formatMoney(currentShift.stats.refundCash) }} / -{{ formatMoney(currentShift.stats.expenseCash) }}
              </el-descriptions-item>
            </el-descriptions>

            <div class="cash-check-box">
              <div class="formula-line">
                应有现金 = 备用金 {{ formatMoney(currentShift.openingCashFen) }} + 现金收入
                {{ formatMoney(currentShift.stats.totalCashIn) }} - 现金退款
                {{ formatMoney(currentShift.stats.refundCash) }} - 现金支出
                {{ formatMoney(currentShift.stats.expenseCash) }} =
                <strong class="expected-val">{{ formatMoney(currentShift.expectedCashFen) }}</strong>
              </div>

              <el-form label-width="110px" class="mt-12">
                <el-form-item label="实点现金(元)" required>
                  <el-input-number v-model="actualCashYuan" :min="0" :precision="2" size="large" />
                  <span
                    class="diff-badge"
                    :class="cashDiffFen === 0 ? 'diff-ok' : 'diff-err'"
                  >
                    差额：{{ cashDiffFen >= 0 ? '+' : '' }}{{ formatMoney(cashDiffFen) }}
                  </span>
                </el-form-item>
                <el-form-item v-if="cashDiffFen !== 0" label="差额说明" required>
                  <el-input
                    v-model="diffReason"
                    placeholder="实点现金与应有现金不符，必须填写原因"
                  />
                </el-form-item>
              </el-form>
            </div>

            <div class="close-footer">
              <el-button @click="closeShiftVisible = false">取消</el-button>
              <el-button type="primary" size="large" :loading="submitting" @click="confirmCloseShift">
                确认交班并退出登录
              </el-button>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="交班历史记录" name="history">
          <el-table :data="historyList" border stripe size="small" max-height="380">
            <el-table-column prop="staffName" label="员工" width="85" />
            <el-table-column prop="startAt" label="开班时间" width="155" />
            <el-table-column prop="endAt" label="交班时间" width="155" />
            <el-table-column label="备用金" width="85" align="right">
              <template #default="{ row }">{{ formatMoney(row.openingCashFen) }}</template>
            </el-table-column>
            <el-table-column label="应有现金" width="90" align="right">
              <template #default="{ row }">{{ formatMoney(row.expectedCashFen) }}</template>
            </el-table-column>
            <el-table-column label="实点现金" width="90" align="right">
              <template #default="{ row }">
                {{ row.actualCashFen !== null ? formatMoney(row.actualCashFen) : '-' }}
              </template>
            </el-table-column>
            <el-table-column label="差额" width="85" align="right">
              <template #default="{ row }">
                <span :class="row.cashDiffFen === 0 ? '' : 'diff-err'">
                  {{ formatMoney(row.cashDiffFen) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="diffReason" label="差额说明" show-overflow-tooltip />
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { shiftApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { formatMoney, yuanToFen } from '@shared/money';
import type { ShiftVO } from '@shared/finance';

const router = useRouter();
const authStore = useAuthStore();

const openShiftVisible = ref(false);
const openingCashYuan = ref(200);
const closeShiftVisible = ref(false);
const activeTab = ref<'current' | 'history'>('current');
const currentShift = ref<ShiftVO | null>(null);
const actualCashYuan = ref(0);
const diffReason = ref('');
const historyList = ref<ShiftVO[]>([]);
const submitting = ref(false);

const cashDiffFen = computed(() => {
  if (!currentShift.value) return 0;
  try {
    return yuanToFen(actualCashYuan.value) - currentShift.value.expectedCashFen;
  } catch {
    return 0;
  }
});

async function checkShiftOnLogin(): Promise<void> {
  const cur = await shiftApi.current({ silent: true }).catch(() => null);
  currentShift.value = cur;
  if (!cur) {
    openingCashYuan.value = 200;
    openShiftVisible.value = true;
  } else if (cur.isCrossDay) {
    actualCashYuan.value = Number((cur.expectedCashFen / 100).toFixed(2));
    diffReason.value = '';
    activeTab.value = 'current';
    closeShiftVisible.value = true;
  }
}

async function openDialog(): Promise<void> {
  const cur = await shiftApi.current();
  currentShift.value = cur;
  if (cur) {
    actualCashYuan.value = Number((cur.expectedCashFen / 100).toFixed(2));
    diffReason.value = '';
  }
  activeTab.value = 'current';
  closeShiftVisible.value = true;
}

function triggerOpenShift(): void {
  closeShiftVisible.value = false;
  openingCashYuan.value = 200;
  openShiftVisible.value = true;
}

async function confirmOpenShift(): Promise<void> {
  submitting.value = true;
  try {
    const res = await shiftApi.open({ openingCashFen: yuanToFen(openingCashYuan.value) });
    if (res) {
      currentShift.value = res;
      openShiftVisible.value = false;
      ElMessage.success(`开班成功，备用金 ${formatMoney(res.openingCashFen)}`);
    }
  } finally {
    submitting.value = false;
  }
}

async function confirmCloseShift(): Promise<void> {
  if (!currentShift.value) return;
  if (cashDiffFen.value !== 0 && !diffReason.value.trim()) {
    ElMessage.warning('存在现金差额，请填写差额说明');
    return;
  }
  submitting.value = true;
  try {
    const res = await shiftApi.close({
      shiftId: currentShift.value.id,
      actualCashFen: yuanToFen(actualCashYuan.value),
      diffReason: diffReason.value
    });
    if (res) {
      ElMessage.success('交班完成，即将自动退出登录');
      closeShiftVisible.value = false;
      await authStore.logout();
      await router.replace('/login');
    }
  } finally {
    submitting.value = false;
  }
}

async function onTabChange(name: string | number): Promise<void> {
  if (name === 'history') {
    const res = await shiftApi.list({ page: 1, pageSize: 30 });
    historyList.value = res?.items ?? [];
  }
}

defineExpose({
  checkShiftOnLogin,
  openDialog
});
</script>

<style scoped>
.tip-text {
  margin: 0 0 12px;
  font-size: 15px;
}
.empty-shift {
  text-align: center;
  padding: 36px 0;
}
.cash-check-box {
  margin-top: 16px;
  padding: 14px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}
.formula-line {
  font-size: 14px;
  line-height: 1.6;
}
.expected-val {
  font-size: 20px;
  color: var(--color-primary);
}
.diff-badge {
  margin-left: 14px;
  font-weight: 700;
  font-size: 15px;
}
.diff-ok {
  color: #16a34a;
}
.diff-err {
  color: #dc2626;
}
.close-footer {
  margin-top: 18px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
.mt-12 {
  margin-top: 12px;
}
.mb-12 {
  margin-bottom: 12px;
}
</style>
