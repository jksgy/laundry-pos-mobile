<template>
  <div class="pickup-page">
    <!-- 顶部查询栏 -->
    <el-card shadow="never" class="search-card">
      <div class="search-row">
        <el-input
          v-model="keyword"
          size="large"
          placeholder="扫小票/标签条码，或输入单号 / 手机号 / 尾号 / 姓名回车查询"
          clearable
          style="max-width: 520px"
          @keyup.enter="handleSearch"
        >
          <template #append>
            <el-button type="primary" :loading="searching" @click="handleSearch">查询</el-button>
          </template>
        </el-input>

        <div v-if="result?.customer" class="customer-pill">
          <strong>{{ result.customer.customerName }}</strong>
          <span>{{ result.customer.customerPhone }}</span>
          <el-tag v-if="result.customer.memberId" type="warning" size="small">
            会员余额 {{ formatMoney(result.customer.memberBalanceFen) }}
          </el-tag>
        </div>
      </div>
    </el-card>

    <!-- 多位顾客候选 -->
    <el-card v-if="result && result.candidates.length > 0" shadow="never" class="candidate-card">
      <template #header>匹配到多位顾客，请选择：</template>
      <div class="candidate-list">
        <el-button
          v-for="c in result.candidates"
          :key="`${c.customerPhone}_${c.customerName}`"
          size="large"
          @click="selectCandidate(c)"
        >
          {{ c.customerName }}（{{ c.customerPhone || '无手机号' }}）· 未取 {{ c.unpickedCount }} 件
        </el-button>
      </div>
    </el-card>

    <!-- 空态 -->
    <el-empty
      v-else-if="searched && (!result || result.orders.length === 0)"
      description="未查到待取衣物，请确认单号或手机号"
    />

    <!-- 跨订单未取衣物列表 -->
    <div v-else-if="result && result.orders.length > 0" class="orders-wrap">
      <el-card v-for="ord in result.orders" :key="ord.orderId" shadow="never" class="order-card">
        <template #header>
          <div class="order-header">
            <div>
              <strong>单号：{{ ord.orderNo }}</strong>
              <span class="sub-text ml-12">收衣时间：{{ ord.createdAt }}</span>
              <span class="sub-text ml-12">预计取衣：{{ ord.expectedPickupDate }}</span>
            </div>
            <div class="order-pay-info">
              <el-tag v-if="ord.unpaidAmount > 0" type="danger" effect="dark">
                尚欠 {{ formatMoney(ord.unpaidAmount) }}
              </el-tag>
              <el-tag v-else type="success">已结清</el-tag>
            </div>
          </div>
        </template>

        <div class="pickup-items">
          <div
            v-for="it in ord.items"
            :key="it.id"
            class="pickup-item"
            :class="{ checked: selectedItemIds.includes(it.id), unfinished: it.status !== 'DONE' }"
            @click="toggleItem(it)"
          >
            <el-checkbox
              :model-value="selectedItemIds.includes(it.id)"
              @click.stop
              @change="toggleItem(it)"
            />
            <div class="item-body">
              <div class="item-top">
                <span>
                  <strong>{{ it.itemNo }}</strong> · {{ it.categoryName }} - {{ it.serviceTypeName }}
                  <span v-if="it.color">（{{ it.color }}）</span>
                </span>
                <div class="item-tags">
                  <el-tag v-if="it.rackNo" type="primary" effect="dark">格架 {{ it.rackNo }}</el-tag>
                  <el-tag :type="it.status === 'DONE' ? 'success' : 'warning'" size="small">
                    {{ ITEM_STATUS_LABELS[it.status] }}
                  </el-tag>
                  <el-tag v-if="it.storageFeeFen > 0" type="danger" size="small">
                    超期保管费 {{ formatMoney(it.storageFeeFen) }}（洗完 {{ it.daysSinceDone }} 天）
                  </el-tag>
                </div>
              </div>
              <div class="item-meta">
                <span v-if="it.accessories.length > 0" class="acc-warn">
                  随衣附件：{{ it.accessories.map((a) => `${a.name}×${a.qty}`).join('、') }}
                </span>
                <span v-if="it.defects.length > 0">瑕疵：{{ it.defects.join('/') }}</span>
                <span v-if="it.photos.length > 0">含拍照 {{ it.photos.length }} 张</span>
              </div>
            </div>
          </div>
        </div>
      </el-card>

      <!-- 底部取衣结算栏 -->
      <el-card shadow="never" class="footer-bar">
        <div class="footer-content">
          <div class="footer-summary">
            <div>
              已勾选 <strong>{{ selectedItemIds.length }}</strong> 件衣物
              <span v-if="hasUnfinishedSelected" class="warn-text">（含未完成衣物，需店长授权）</span>
            </div>
            <div class="fee-line">
              <span>订单欠款：<strong>{{ formatMoney(selectedDebtFen) }}</strong></span>
              <span class="ml-12">
                超期保管费：<strong>{{ formatMoney(rawStorageFeeFen) }}</strong>
              </span>
              <span v-if="waiveStorageFeeFen > 0" class="ml-12 waive-text">
                已减免 -{{ formatMoney(waiveStorageFeeFen) }}
              </span>
              <el-button
                v-if="rawStorageFeeFen > 0"
                size="small"
                type="warning"
                plain
                class="ml-12"
                @click="openWaiveDialog"
              >
                减免保管费
              </el-button>
            </div>
          </div>

          <div class="footer-right">
            <div class="total-due">
              本次应收：<strong>{{ formatMoney(totalDueFen) }}</strong>
            </div>
            <el-button
              type="primary"
              size="large"
              class="pickup-btn"
              :disabled="selectedItemIds.length === 0"
              @click="startPickupFlow"
            >
              确认取衣
            </el-button>
          </div>
        </div>
      </el-card>
    </div>

    <!-- 附件核对弹窗 -->
    <el-dialog v-model="accessoryDialogVisible" title="取衣附件核对（请逐项确认归还）" width="520px">
      <div class="acc-check-list">
        <div v-for="entry in pendingAccessories" :key="entry.key" class="acc-check-item">
          <el-checkbox v-model="entry.checked" size="large">
            <strong>{{ entry.itemNo }}</strong>（{{ entry.categoryName }}）：{{ entry.label }}
          </el-checkbox>
        </div>
      </div>
      <template #footer>
        <el-button @click="accessoryDialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!allAccessoriesChecked"
          @click="onAccessoriesConfirmed"
        >
          全部核对无误，继续取衣
        </el-button>
      </template>
    </el-dialog>

    <!-- 保管费减免弹窗 -->
    <el-dialog v-model="waiveDialogVisible" title="减免超期保管费" width="440px">
      <el-form label-width="100px">
        <el-form-item label="应收保管费">
          <strong>{{ formatMoney(rawStorageFeeFen) }}</strong>
        </el-form-item>
        <el-form-item label="减免金额(元)">
          <el-input-number
            v-model="waiveYuanInput"
            :min="0"
            :max="Number((rawStorageFeeFen / 100).toFixed(2))"
            :precision="2"
          />
        </el-form-item>
        <el-form-item label="减免原因" required>
          <el-input v-model="waiveReason" placeholder="如：老顾客沟通免收保管费" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="waiveDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmWaive()">确认减免</el-button>
      </template>
    </el-dialog>

    <!-- 取衣结清欠款/保管费弹窗 -->
    <el-dialog v-model="payDialogVisible" title="取衣结清款项" width="520px">
      <div class="checkout-payable">
        本次需付：<strong>{{ formatMoney(totalDueFen) }}</strong>
        <span class="sub-text">
          （欠款 {{ formatMoney(selectedDebtFen) }} + 保管费 {{ formatMoney(finalStorageFeeFen) }}）
        </span>
      </div>
      <el-form label-position="top" size="large">
        <el-form-item label="支付方式">
          <el-radio-group v-model="payMethod">
            <el-radio-button
              v-if="result?.customer?.memberId && result.customer.memberBalanceFen > 0"
              value="balance"
            >
              会员余额 ({{ formatMoney(result.customer.memberBalanceFen) }})
            </el-radio-button>
            <el-radio-button value="cash">现金</el-radio-button>
            <el-radio-button value="wechat">微信</el-radio-button>
            <el-radio-button value="alipay">支付宝</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <template
          v-if="
            payMethod === 'balance' &&
            result?.customer &&
            result.customer.memberBalanceFen < totalDueFen
          "
        >
          <el-alert
            type="warning"
            :closable="false"
            class="mb-12"
            :title="`余额不足，自动混合支付：余额扣 ${formatMoney(result.customer.memberBalanceFen)} + 补差 ${formatMoney(totalDueFen - result.customer.memberBalanceFen)}`"
          />
          <el-form-item label="补差方式">
            <el-radio-group v-model="supplementMethod">
              <el-radio-button value="cash">现金</el-radio-button>
              <el-radio-button value="wechat">微信</el-radio-button>
              <el-radio-button value="alipay">支付宝</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="payDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="doExecutePickup">
          确认收款并完成取衣
        </el-button>
      </template>
    </el-dialog>

    <AuthorizeDialog
      v-model="authDialogVisible"
      :permission="authDialogPermission"
      @authorized="onAuthorized"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage } from 'element-plus';
import { pickupApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { playTone } from '@renderer/composables/useSound';
import AuthorizeDialog from '@renderer/components/AuthorizeDialog.vue';
import { ITEM_STATUS_LABELS } from '@shared/itemStateMachine';
import { formatMoney, yuanToFen } from '@shared/money';
import { PERMISSIONS, type Permission } from '@shared/permissions';
import type { AuthorizeResultVO } from '@shared/ipc';
import type { PayMethod } from '@shared/order';
import type {
  PickupCustomerCandidate,
  PickupOrderItemVO,
  PickupSearchResultVO
} from '@shared/ops';

const route = useRoute();
const authStore = useAuthStore();
const canVoid = computed(() => authStore.can(PERMISSIONS.ORDER_VOID));
const canDiscount = computed(() => authStore.can(PERMISSIONS.ORDER_DISCOUNT));

const keyword = ref('');
const searching = ref(false);
const searched = ref(false);
const result = ref<PickupSearchResultVO | null>(null);
const selectedItemIds = ref<number[]>([]);

const waiveStorageFeeFen = ref(0);
const waiveReason = ref('');
const waiveDialogVisible = ref(false);
const waiveYuanInput = ref(0);

const accessoryDialogVisible = ref(false);
const pendingAccessories = ref<
  Array<{ key: string; itemNo: string; categoryName: string; label: string; checked: boolean }>
>([]);

const payDialogVisible = ref(false);
const payMethod = ref<PayMethod>('cash');
const supplementMethod = ref<'cash' | 'wechat' | 'alipay'>('cash');
const submitting = ref(false);

const authDialogVisible = ref(false);
const authDialogPermission = ref<Permission>(PERMISSIONS.ORDER_VOID);
const authPurpose = ref<'force' | 'waive' | null>(null);
const forceAuthToken = ref<string | undefined>(undefined);
const waiveAuthToken = ref<string | undefined>(undefined);

const selectedItems = computed(() => {
  if (!result.value) return [];
  const idSet = new Set(selectedItemIds.value);
  return result.value.orders.flatMap((o) => o.items.filter((i) => idSet.has(i.id)));
});

const hasUnfinishedSelected = computed(() => selectedItems.value.some((i) => i.status !== 'DONE'));

const selectedDebtFen = computed(() => {
  if (!result.value) return 0;
  const ordIds = new Set(selectedItems.value.map((i) => i.orderId));
  return result.value.orders
    .filter((o) => ordIds.has(o.orderId))
    .reduce((sum, o) => sum + o.unpaidAmount, 0);
});

const rawStorageFeeFen = computed(() =>
  selectedItems.value.reduce((sum, i) => sum + i.storageFeeFen, 0)
);

const finalStorageFeeFen = computed(() =>
  Math.max(0, rawStorageFeeFen.value - waiveStorageFeeFen.value)
);

const totalDueFen = computed(() => selectedDebtFen.value + finalStorageFeeFen.value);

const allAccessoriesChecked = computed(() => pendingAccessories.value.every((a) => a.checked));

async function handleSearch(): Promise<void> {
  const kw = keyword.value.trim();
  if (!kw) return;
  searching.value = true;
  searched.value = true;
  waiveStorageFeeFen.value = 0;
  waiveReason.value = '';
  forceAuthToken.value = undefined;
  waiveAuthToken.value = undefined;
  try {
    const res = await pickupApi.search(kw);
    result.value = res ?? null;
    if (res && res.orders.length > 0) {
      // 默认勾选全部 DONE 状态衣物
      selectedItemIds.value = res.orders.flatMap((o) =>
        o.items.filter((i) => i.status === 'DONE').map((i) => i.id)
      );
      playTone('scan');
    } else {
      selectedItemIds.value = [];
    }
  } finally {
    searching.value = false;
  }
}

function selectCandidate(c: PickupCustomerCandidate): void {
  keyword.value = c.customerPhone || c.customerName;
  void handleSearch();
}

function toggleItem(it: PickupOrderItemVO): void {
  const idx = selectedItemIds.value.indexOf(it.id);
  if (idx >= 0) {
    selectedItemIds.value.splice(idx, 1);
    return;
  }
  if (it.status !== 'DONE' && !canVoid.value && !forceAuthToken.value) {
    authDialogPermission.value = PERMISSIONS.ORDER_VOID;
    authPurpose.value = 'force';
    authDialogVisible.value = true;
    return;
  }
  selectedItemIds.value.push(it.id);
}

function openWaiveDialog(): void {
  waiveYuanInput.value = Number((rawStorageFeeFen.value / 100).toFixed(2));
  waiveReason.value = '';
  waiveDialogVisible.value = true;
}

function confirmWaive(authToken?: string): void {
  if (!waiveReason.value.trim()) {
    ElMessage.warning('请填写减免原因');
    return;
  }
  if (!canDiscount.value && !authToken && !waiveAuthToken.value) {
    authDialogPermission.value = PERMISSIONS.ORDER_DISCOUNT;
    authPurpose.value = 'waive';
    authDialogVisible.value = true;
    return;
  }
  if (authToken) waiveAuthToken.value = authToken;
  waiveStorageFeeFen.value = yuanToFen(waiveYuanInput.value);
  waiveDialogVisible.value = false;
  ElMessage.success('已应用保管费减免');
}

function onAuthorized(res: AuthorizeResultVO): void {
  if (authPurpose.value === 'force') {
    forceAuthToken.value = res.authToken;
    ElMessage.success('已获得强制取衣授权，现在可勾选未完成衣物');
  } else if (authPurpose.value === 'waive') {
    confirmWaive(res.authToken);
  }
  authPurpose.value = null;
}

function startPickupFlow(): void {
  if (selectedItemIds.value.length === 0) return;

  // 若勾选衣物有随衣附件，先弹附件核对弹窗
  const accList: typeof pendingAccessories.value = [];
  for (const it of selectedItems.value) {
    for (const acc of it.accessories) {
      accList.push({
        key: `${it.id}_${acc.name}`,
        itemNo: it.itemNo,
        categoryName: it.categoryName,
        label: `${acc.name} × ${acc.qty}`,
        checked: false
      });
    }
  }
  if (accList.length > 0) {
    pendingAccessories.value = accList;
    accessoryDialogVisible.value = true;
    return;
  }

  proceedAfterAccessories();
}

function onAccessoriesConfirmed(): void {
  accessoryDialogVisible.value = false;
  proceedAfterAccessories();
}

function proceedAfterAccessories(): void {
  if (totalDueFen.value > 0) {
    payMethod.value =
      result.value?.customer?.memberId && result.value.customer.memberBalanceFen > 0
        ? 'balance'
        : 'cash';
    supplementMethod.value = 'cash';
    payDialogVisible.value = true;
  } else {
    void doExecutePickup();
  }
}

async function doExecutePickup(): Promise<void> {
  let payments: Array<{ payMethod: PayMethod; amount: number }> = [];
  if (totalDueFen.value > 0) {
    if (payMethod.value === 'balance' && result.value?.customer) {
      const bal = result.value.customer.memberBalanceFen;
      if (bal >= totalDueFen.value) {
        payments = [{ payMethod: 'balance', amount: totalDueFen.value }];
      } else {
        payments = [
          { payMethod: 'balance', amount: bal },
          { payMethod: supplementMethod.value, amount: totalDueFen.value - bal }
        ];
      }
    } else {
      payments = [{ payMethod: payMethod.value, amount: totalDueFen.value }];
    }
  }

  submitting.value = true;
  try {
    const res = await pickupApi.execute({
      itemIds: selectedItemIds.value,
      forceUnfinished: hasUnfinishedSelected.value,
      waiveStorageFeeFen: waiveStorageFeeFen.value,
      waiveReason: waiveReason.value,
      payments,
      authToken: forceAuthToken.value ?? waiveAuthToken.value
    });
    if (res) {
      playTone('success');
      ElMessage.success(`取衣成功！已取走 ${res.pickedCount} 件衣物，格架已自动释放`);
      payDialogVisible.value = false;
      await handleSearch();
    }
  } finally {
    submitting.value = false;
  }
}

watch(
  () => route.query.code,
  (code) => {
    if (typeof code === 'string' && code.trim()) {
      keyword.value = code.trim();
      void handleSearch();
    }
  },
  { immediate: true }
);
</script>

<style scoped>
.pickup-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.search-card,
.candidate-card,
.order-card,
.footer-bar {
  border-radius: 12px;
}
.search-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.customer-pill {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  background: #f0f9ff;
  border-radius: 10px;
  border: 1px solid #bae6fd;
}
.candidate-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.orders-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.order-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.pickup-items {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pickup-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  cursor: pointer;
}
.pickup-item.checked {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}
.pickup-item.unfinished {
  border-style: dashed;
}
.item-body {
  flex: 1;
}
.item-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.item-tags {
  display: flex;
  gap: 6px;
  align-items: center;
}
.item-meta {
  margin-top: 6px;
  font-size: 13px;
  color: #64748b;
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.acc-warn {
  color: #b45309;
  font-weight: 600;
}
.footer-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.fee-line {
  margin-top: 6px;
  font-size: 14px;
}
.warn-text {
  color: #dc2626;
  font-size: 13px;
}
.waive-text {
  color: #16a34a;
  font-weight: 600;
}
.footer-right {
  display: flex;
  align-items: center;
  gap: 16px;
}
.total-due {
  font-size: 16px;
}
.total-due strong {
  font-size: 26px;
  color: #dc2626;
}
.pickup-btn {
  min-width: 150px;
  height: 50px;
  font-size: 17px;
}
.acc-check-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.checkout-payable {
  font-size: 18px;
  margin-bottom: 16px;
}
.checkout-payable strong {
  font-size: 26px;
  color: #dc2626;
}
.sub-text {
  font-size: 13px;
  color: #64748b;
}
.ml-12 {
  margin-left: 12px;
}
.mb-12 {
  margin-bottom: 12px;
}
</style>
