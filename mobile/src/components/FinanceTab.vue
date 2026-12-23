<template>
  <div class="finance-page">
    <div class="mode-bar">
      <button
        type="button"
        class="mode-btn"
        :class="{ active: mode === 'shift' }"
        @click="mode = 'shift'"
      >
        交接班管理
      </button>
      <button
        type="button"
        class="mode-btn"
        :class="{ active: mode === 'expense' }"
        @click="mode = 'expense'"
      >
        日常支出登记
      </button>
    </div>

    <!-- ==================== 模式 1：交接班 ==================== -->
    <van-pull-refresh v-if="mode === 'shift'" v-model="refreshingShift" @refresh="loadShiftData">
      <div class="body-wrap">
        <!-- 当前班次状态 -->
        <div v-if="currentShift" class="card-box shift-active-card">
          <div class="shift-head">
            <div>
              <van-tag type="success" size="medium">当班中</van-tag>
              <strong class="shift-staff">{{ currentShift.staffName }}</strong>
            </div>
            <span class="muted">开班：{{ currentShift.startAt }}</span>
          </div>

          <div class="shift-kpi-grid">
            <div class="sk-item">
              <div class="sk-label">备用金</div>
              <div class="sk-val">¥{{ fenToYuan(currentShift.openingCashFen) }}</div>
            </div>
            <div class="sk-item primary">
              <div class="sk-label">应有现金</div>
              <div class="sk-val">¥{{ fenToYuan(currentShift.stats.expectedCashFen) }}</div>
            </div>
            <div class="sk-item">
              <div class="sk-label">本班开单</div>
              <div class="sk-val">{{ currentShift.stats.orderCount }} 单</div>
            </div>
            <div class="sk-item">
              <div class="sk-label">收衣 / 取衣</div>
              <div class="sk-val">
                {{ currentShift.stats.receivedItemCount }} / {{ currentShift.stats.pickedItemCount }}
              </div>
            </div>
          </div>

          <van-cell-group :border="false" class="mt-8">
            <van-cell
              title="微信收款（订单+充值+售卡）"
              :value="`¥${fenToYuan(currentShift.stats.orderIncomeWechat + currentShift.stats.rechargeWechat + currentShift.stats.cardSaleWechat)}`"
            />
            <van-cell
              title="支付宝收款（订单+充值+售卡）"
              :value="`¥${fenToYuan(currentShift.stats.orderIncomeAlipay + currentShift.stats.rechargeAlipay + currentShift.stats.cardSaleAlipay)}`"
            />
            <van-cell
              title="现金收入合计"
              :value="`¥${fenToYuan(currentShift.stats.totalCashIn)}`"
            />
            <van-cell
              title="会员余额消费"
              :value="`¥${fenToYuan(currentShift.stats.orderIncomeBalance)}`"
            />
            <van-cell
              title="现金支出 / 现金退款"
              :value="`¥${fenToYuan(currentShift.stats.expenseCash)} / ¥${fenToYuan(currentShift.stats.refundCash)}`"
            />
          </van-cell-group>

          <van-button
            type="warning"
            block
            round
            size="large"
            class="mt-12"
            @click="openCloseShiftPopup"
          >
            立即盘点并交班
          </van-button>
        </div>

        <div v-else class="card-box open-shift-card">
          <div class="open-title">当前尚未开班</div>
          <p class="muted">开班后可自动统计本班现金、微信、支付宝及收衣/取衣明细。</p>
          <van-field
            v-model="openingCashYuan"
            label="备用金(元)"
            type="number"
            placeholder="例如 200（无备用金填 0）"
          />
          <van-button
            type="primary"
            block
            round
            size="large"
            class="mt-12"
            :loading="openingShift"
            @click="submitOpenShift"
          >
            确认开班
          </van-button>
        </div>

        <!-- 历史班次 -->
        <div class="section-title">近期交班记录</div>
        <div v-for="s in shiftHistory" :key="s.id" class="card-box history-card">
          <div class="h-top">
            <strong>{{ s.staffName }}</strong>
            <van-tag :type="s.status === 'open' ? 'success' : 'default'" plain>
              {{ s.status === 'open' ? '当班中' : '已交班' }}
            </van-tag>
          </div>
          <div class="h-meta">{{ s.startAt }} ~ {{ s.endAt || '进行中' }}</div>
          <div class="h-foot">
            <span>应有现金 ¥{{ fenToYuan(s.expectedCashFen) }}</span>
            <span v-if="s.actualCashFen !== null">
              实盘 ¥{{ fenToYuan(s.actualCashFen) }}
              <strong :class="s.cashDiffFen === 0 ? 'ok-txt' : 'warn-txt'">
                ({{ s.cashDiffFen >= 0 ? '+' : '' }}{{ fenToYuan(s.cashDiffFen) }})
              </strong>
            </span>
          </div>
        </div>
        <van-empty v-if="shiftHistory.length === 0" description="暂无交班历史记录" />
      </div>
    </van-pull-refresh>

    <!-- ==================== 模式 2：日常支出 ==================== -->
    <van-pull-refresh v-else v-model="refreshingExpense" @refresh="loadExpenses">
      <div class="body-wrap">
        <div class="card-box expense-summary">
          <div>
            <div class="es-label">本月累计支出（元）</div>
            <div class="es-val">¥{{ fenToYuan(expenseTotalFen) }}</div>
          </div>
          <van-button type="primary" round icon="plus" size="small" @click="openCreateExpense">
            记一笔支出
          </van-button>
        </div>

        <div v-for="exp in expenses" :key="exp.id" class="card-box expense-card">
          <div class="e-top">
            <div class="e-cat">
              <strong>{{ exp.category }}</strong>
              <van-tag type="primary" plain>{{ payMethodLabel(exp.payMethod) }}</van-tag>
            </div>
            <div class="e-amount">-¥{{ fenToYuan(exp.amount) }}</div>
          </div>
          <div class="e-meta">
            {{ exp.occurredAt }} · 经手：{{ exp.staffName }}
            <span v-if="exp.remark"> · {{ exp.remark }}</span>
          </div>
        </div>

        <van-empty v-if="expenses.length === 0" description="本月暂无日常支出记录" />
      </div>
    </van-pull-refresh>

    <!-- 弹窗：交班盘点 -->
    <van-popup v-model:show="closeShiftVisible" position="bottom" round :style="{ height: '64%' }">
      <div v-if="currentShift" class="sheet-wrap">
        <div class="sheet-head">
          <span>现金盘点与交班</span>
          <van-icon name="cross" size="20" @click="closeShiftVisible = false" />
        </div>
        <div class="sheet-scroll">
          <div class="expected-box">
            <span>系统应有现金</span>
            <strong>¥{{ fenToYuan(currentShift.stats.expectedCashFen) }}</strong>
          </div>
          <van-cell-group inset>
            <van-field
              v-model="actualCashYuan"
              label="实盘现金(元)"
              type="number"
              placeholder="输入钱箱清点出的现金金额"
            />
            <van-field
              v-model="diffReason"
              label="差额说明"
              placeholder="长短款时选填原因"
            />
          </van-cell-group>
          <div class="diff-tip" :class="{ ok: cashDiffPreviewFen === 0 }">
            <template v-if="cashDiffPreviewFen === 0">实盘与账面一致（无差额）</template>
            <template v-else>
              现金差额：{{ cashDiffPreviewFen > 0 ? '长款 +' : '短款 ' }}¥{{ fenToYuan(cashDiffPreviewFen) }}
            </template>
          </div>
        </div>
        <div class="sheet-foot">
          <van-button
            type="warning"
            block
            round
            size="large"
            :loading="closingShift"
            @click="submitCloseShift"
          >
            确认交班
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 弹窗：新增支出 -->
    <van-popup v-model:show="expensePopupVisible" position="bottom" round :style="{ height: '72%' }">
      <div class="sheet-wrap">
        <div class="sheet-head">
          <span>记一笔日常支出</span>
          <van-icon name="cross" size="20" @click="expensePopupVisible = false" />
        </div>
        <div class="sheet-scroll pad-h">
          <div class="sub-label">支出分类</div>
          <div class="chip-wrap">
            <button
              v-for="cat in expenseCategories"
              :key="cat"
              type="button"
              class="tag-chip"
              :class="{ active: expenseForm.category === cat }"
              @click="expenseForm.category = cat"
            >
              {{ cat }}
            </button>
          </div>

          <van-cell-group inset class="mt-12">
            <van-field
              v-model="expenseForm.amountYuan"
              label="支出金额(元)"
              type="number"
              required
              placeholder="例如 85.5"
            />
            <van-field
              v-model="expenseForm.remark"
              label="支出说明"
              placeholder="选填，如购买 2 桶干洗剂"
            />
          </van-cell-group>

          <div class="sub-label">付款方式</div>
          <div class="pay-grid">
            <button
              v-for="pm in expensePayMethods"
              :key="pm.value"
              type="button"
              class="pay-btn"
              :class="{ active: expenseForm.payMethod === pm.value }"
              @click="expenseForm.payMethod = pm.value"
            >
              {{ pm.label }}
            </button>
          </div>
        </div>
        <div class="sheet-foot">
          <van-button
            type="primary"
            block
            round
            size="large"
            :loading="savingExpense"
            @click="submitExpense"
          >
            保存支出记录
          </van-button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { showFailToast, showSuccessToast } from 'vant';
import dayjs from 'dayjs';
import { IPC_CHANNELS, type PageResult } from '@shared/ipc';
import type { ExpenseListResultVO, ExpenseVO, ShiftVO } from '@shared/finance';
import { fenToYuan, yuanToFen } from '@shared/money';
import { mobileApi } from '@/api/client';

const emit = defineEmits<{
  (e: 'finance-updated'): void;
}>();

const mode = ref<'shift' | 'expense'>('shift');

// 交接班
const refreshingShift = ref(false);
const currentShift = ref<ShiftVO | null>(null);
const shiftHistory = ref<ShiftVO[]>([]);
const openingCashYuan = ref('0');
const openingShift = ref(false);

const closeShiftVisible = ref(false);
const actualCashYuan = ref('');
const diffReason = ref('');
const closingShift = ref(false);

// 日常支出
const refreshingExpense = ref(false);
const expenses = ref<ExpenseVO[]>([]);
const expenseTotalFen = ref(0);
const expensePopupVisible = ref(false);
const savingExpense = ref(false);

const expenseCategories = ['洗涤耗材', '水电燃气', '房租物业', '设备维修', '员工餐补', '日常杂项'];
const expensePayMethods = [
  { value: 'wechat' as const, label: '微信' },
  { value: 'alipay' as const, label: '支付宝' },
  { value: 'cash' as const, label: '现金' },
  { value: 'bank' as const, label: '银行卡' }
];

const expenseForm = reactive({
  category: '洗涤耗材',
  amountYuan: '',
  payMethod: 'wechat' as 'cash' | 'wechat' | 'alipay' | 'bank',
  remark: ''
});

function payMethodLabel(m: string): string {
  const map: Record<string, string> = {
    cash: '现金',
    wechat: '微信',
    alipay: '支付宝',
    bank: '银行卡'
  };
  return map[m] ?? m;
}

const cashDiffPreviewFen = computed(() => {
  if (!currentShift.value) return 0;
  let actual = 0;
  try {
    actual = actualCashYuan.value.trim() ? yuanToFen(actualCashYuan.value.trim()) : 0;
  } catch {
    actual = 0;
  }
  return actual - currentShift.value.stats.expectedCashFen;
});

async function loadShiftData(): Promise<void> {
  refreshingShift.value = true;
  try {
    const [cur, list] = await Promise.all([
      mobileApi.rpc<ShiftVO | null>(IPC_CHANNELS.SHIFT_CURRENT),
      mobileApi.rpc<PageResult<ShiftVO>>(IPC_CHANNELS.SHIFT_LIST, { page: 1, pageSize: 15 })
    ]);
    currentShift.value = cur;
    shiftHistory.value = list.items;
  } catch (err) {
    showFailToast((err as Error).message || '加载交接班数据失败');
  } finally {
    refreshingShift.value = false;
  }
}

async function submitOpenShift(): Promise<void> {
  let openingFen = 0;
  try {
    openingFen = openingCashYuan.value.trim() ? yuanToFen(openingCashYuan.value.trim()) : 0;
  } catch {
    showFailToast('请输入正确的备用金金额');
    return;
  }
  openingShift.value = true;
  try {
    await mobileApi.rpc<ShiftVO>(IPC_CHANNELS.SHIFT_OPEN, { openingCashFen: openingFen });
    showSuccessToast('开班成功');
    await loadShiftData();
  } catch (err) {
    showFailToast((err as Error).message || '开班失败');
  } finally {
    openingShift.value = false;
  }
}

function openCloseShiftPopup(): void {
  if (!currentShift.value) return;
  actualCashYuan.value = fenToYuan(currentShift.value.stats.expectedCashFen);
  diffReason.value = '';
  closeShiftVisible.value = true;
}

async function submitCloseShift(): Promise<void> {
  if (!currentShift.value) return;
  let actualFen = 0;
  try {
    actualFen = yuanToFen(actualCashYuan.value.trim());
  } catch {
    showFailToast('请输入正确的实盘现金金额');
    return;
  }
  closingShift.value = true;
  try {
    await mobileApi.rpc<ShiftVO>(IPC_CHANNELS.SHIFT_CLOSE, {
      shiftId: currentShift.value.id,
      actualCashFen: actualFen,
      diffReason: diffReason.value.trim() || undefined
    });
    closeShiftVisible.value = false;
    showSuccessToast('交班完成');
    emit('finance-updated');
    await loadShiftData();
  } catch (err) {
    showFailToast((err as Error).message || '交班失败');
  } finally {
    closingShift.value = false;
  }
}

async function loadExpenses(): Promise<void> {
  refreshingExpense.value = true;
  try {
    const startDate = dayjs().startOf('month').format('YYYY-MM-DD');
    const endDate = dayjs().format('YYYY-MM-DD');
    const res = await mobileApi.rpc<ExpenseListResultVO>(IPC_CHANNELS.EXPENSE_LIST, {
      page: 1,
      pageSize: 30,
      startDate,
      endDate
    });
    expenses.value = res.items;
    expenseTotalFen.value = res.totalAmountFen;
  } catch (err) {
    showFailToast((err as Error).message || '加载支出记录失败');
  } finally {
    refreshingExpense.value = false;
  }
}

function openCreateExpense(): void {
  expenseForm.category = '洗涤耗材';
  expenseForm.amountYuan = '';
  expenseForm.payMethod = 'wechat';
  expenseForm.remark = '';
  expensePopupVisible.value = true;
}

async function submitExpense(): Promise<void> {
  let amountFen = 0;
  try {
    amountFen = yuanToFen(expenseForm.amountYuan.trim());
  } catch {
    showFailToast('请输入正确的支出金额');
    return;
  }
  if (amountFen <= 0) {
    showFailToast('支出金额必须大于 0');
    return;
  }
  savingExpense.value = true;
  try {
    await mobileApi.rpc<ExpenseVO>(IPC_CHANNELS.EXPENSE_CREATE, {
      category: expenseForm.category,
      amount: amountFen,
      payMethod: expenseForm.payMethod,
      remark: expenseForm.remark.trim() || undefined
    });
    expensePopupVisible.value = false;
    showSuccessToast('支出已登记');
    emit('finance-updated');
    await Promise.all([loadExpenses(), loadShiftData()]);
  } catch (err) {
    showFailToast((err as Error).message || '登记支出失败');
  } finally {
    savingExpense.value = false;
  }
}

onMounted(() => {
  void Promise.all([loadShiftData(), loadExpenses()]);
});
</script>

<style scoped>
.finance-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
}

.mode-bar {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 10px 12px;
  background: #ffffff;
}

.mode-btn {
  height: 38px;
  border: 1.5px solid #e2e8f0;
  border-radius: 10px;
  background: #f8fafc;
  font-size: 14px;
  font-weight: 600;
  color: #475569;
}

.mode-btn.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
}

.body-wrap {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.shift-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.shift-staff {
  margin-left: 8px;
  font-size: 16px;
}

.muted {
  font-size: 12px;
  color: #64748b;
}

.shift-kpi-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.sk-item {
  background: #f8fafc;
  border-radius: 10px;
  padding: 10px 12px;
}

.sk-item.primary {
  background: #f0fdfa;
  border: 1px solid #99f6e4;
}

.sk-label {
  font-size: 12px;
  color: #64748b;
}

.sk-val {
  font-size: 18px;
  font-weight: 700;
  color: #0f172a;
  margin-top: 3px;
}

.sk-item.primary .sk-val {
  color: #0f766e;
}

.open-title {
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 4px;
}

.section-title {
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  margin-top: 4px;
}

.history-card {
  padding: 12px 14px;
}

.h-top,
.h-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.h-meta {
  font-size: 12px;
  color: #64748b;
  margin: 5px 0;
}

.h-foot {
  font-size: 13px;
}

.ok-txt {
  color: #0f766e;
}

.warn-txt {
  color: #dc2626;
}

.expense-summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: linear-gradient(135deg, #0f766e, #0d9488);
  color: #ffffff;
}

.es-label {
  font-size: 12px;
  opacity: 0.9;
}

.es-val {
  font-size: 24px;
  font-weight: 700;
  margin-top: 4px;
}

.expense-card {
  padding: 12px 14px;
}

.e-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.e-cat {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
}

.e-amount {
  font-size: 16px;
  font-weight: 700;
  color: #dc2626;
}

.e-meta {
  margin-top: 6px;
  font-size: 12px;
  color: #64748b;
}

.mt-8 {
  margin-top: 8px;
}

.mt-12 {
  margin-top: 12px;
}

.sheet-wrap {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 14px 0 12px;
  background: var(--bg-page);
}

.sheet-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 16px 10px;
  font-size: 16px;
  font-weight: 600;
}

.sheet-scroll {
  flex: 1;
  overflow-y: auto;
}

.pad-h {
  padding: 0 16px;
}

.sheet-foot {
  padding: 10px 16px 0;
  background: #ffffff;
  border-top: 1px solid #e2e8f0;
}

.expected-box {
  margin: 0 16px 12px;
  background: #f0fdfa;
  border: 1px solid #99f6e4;
  border-radius: 12px;
  padding: 12px 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
}

.expected-box strong {
  font-size: 20px;
  color: #0f766e;
}

.diff-tip {
  text-align: center;
  font-size: 13px;
  color: #dc2626;
  margin-top: 10px;
}

.diff-tip.ok {
  color: #0f766e;
  font-weight: 600;
}

.sub-label {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin: 10px 0 8px;
}

.chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tag-chip {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  border-radius: 16px;
  padding: 6px 12px;
  font-size: 13px;
}

.tag-chip.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
}

.pay-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.pay-btn {
  height: 40px;
  border: 1.5px solid #cbd5e1;
  border-radius: 10px;
  background: #ffffff;
  font-size: 14px;
  font-weight: 600;
}

.pay-btn.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
}
</style>
