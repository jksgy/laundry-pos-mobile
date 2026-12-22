<template>
  <el-card shadow="never" class="orders-card">
    <template #header>
      <div class="filter-row">
        <el-input
          v-model="query.keyword"
          placeholder="订单号 / 手机号 / 姓名"
          clearable
          style="width: 210px"
          @keyup.enter="handleSearch"
        />
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          style="width: 240px"
        />
        <el-select v-model="query.orderStatus" placeholder="订单状态" clearable style="width: 120px">
          <el-option label="进行中" value="in_progress" />
          <el-option label="部分取件" value="partial_picked" />
          <el-option label="已完成" value="completed" />
          <el-option label="已作废" value="voided" />
        </el-select>
        <el-select v-model="query.payStatus" placeholder="支付状态" clearable style="width: 115px">
          <el-option label="未付款" value="unpaid" />
          <el-option label="部分付" value="partial" />
          <el-option label="已付清" value="paid" />
          <el-option label="已退款" value="refunded" />
        </el-select>
        <el-select v-model="query.payMethod" placeholder="支付方式" clearable style="width: 120px">
          <el-option label="现金" value="cash" />
          <el-option label="微信" value="wechat" />
          <el-option label="支付宝" value="alipay" />
          <el-option label="会员余额" value="balance" />
        </el-select>
        <el-checkbox v-model="onlyUrgent">仅看加急</el-checkbox>
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
        <el-button v-if="canExport" plain @click="exportExcel">导出 Excel</el-button>
      </div>
    </template>

    <el-table v-loading="loading" :data="rows" border stripe @row-click="openDetailRow">
      <el-table-column prop="orderNo" label="订单号" width="145" />
      <el-table-column label="顾客" width="150">
        <template #default="{ row }">
          <el-tag v-if="row.isUrgent" type="danger" size="small" class="mr-4">急</el-tag>
          {{ row.customerName }}
          <div class="sub-text">{{ row.customerPhone }}</div>
        </template>
      </el-table-column>
      <el-table-column prop="totalCount" label="件数" width="65" align="center" />
      <el-table-column label="应收" width="100" align="right">
        <template #default="{ row }">{{ formatMoney(row.payableAmount) }}</template>
      </el-table-column>
      <el-table-column label="实付 / 已退" width="130" align="right">
        <template #default="{ row }">
          <div>{{ formatMoney(row.paidAmount) }}</div>
          <div v-if="row.refundedAmount > 0" class="refund-text">
            退 {{ formatMoney(row.refundedAmount) }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="订单状态" width="100">
        <template #default="{ row }">
          <el-tag :type="orderStatusTag(row.orderStatus)" size="small">
            {{ orderStatusLabel(row.orderStatus) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="支付状态" width="95">
        <template #default="{ row }">
          <el-tag :type="row.payStatus === 'paid' ? 'success' : row.payStatus === 'refunded' ? 'info' : 'warning'" size="small">
            {{ payStatusLabel(row.payStatus) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="staffName" label="收银员" width="90" />
      <el-table-column prop="createdAt" label="开单时间" width="165" />
      <el-table-column label="操作" width="220" fixed="right">
        <template #default="{ row }">
          <el-button size="small" type="primary" @click.stop="openDetail(row.id)">详情</el-button>
          <el-button size="small" @click.stop="reprintReceipt(row.id)">重打小票</el-button>
          <el-button size="small" @click.stop="reprintLabels(row.id)">重打标签</el-button>
        </template>
      </el-table-column>
    </el-table>

    <div class="pager">
      <el-pagination
        v-model:current-page="query.page"
        :page-size="query.pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="loadOrders"
      />
    </div>

    <!-- 订单详情多 Tab 抽屉 -->
    <el-drawer v-model="detailVisible" title="订单完整详情" size="760px">
      <div v-if="detail">
        <div class="action-bar mb-12">
          <el-button type="primary" plain size="small" @click="reprintReceipt(detail.id)">
            重打小票
          </el-button>
          <el-button plain size="small" @click="reprintLabels(detail.id)">重打标签</el-button>
          <el-button
            v-if="detail.orderStatus !== 'completed' && detail.orderStatus !== 'voided'"
            type="success"
            plain
            size="small"
            @click="openAddItemDialog"
          >
            + 修改加衣
          </el-button>
          <el-button
            v-if="detail.paidAmount > detail.refundedAmount && detail.orderStatus !== 'voided'"
            type="warning"
            plain
            size="small"
            @click="openRefundDialog"
          >
            部分退款
          </el-button>
          <el-button
            v-if="detail.orderStatus !== 'voided'"
            type="danger"
            plain
            size="small"
            @click="openVoidDialog"
          >
            作废订单
          </el-button>
        </div>

        <el-tabs v-model="detailTab">
          <el-tab-pane label="基本信息" name="base">
            <el-descriptions :column="2" border size="small">
              <el-descriptions-item label="订单号">{{ detail.orderNo }}</el-descriptions-item>
              <el-descriptions-item label="开单时间">{{ detail.createdAt }}</el-descriptions-item>
              <el-descriptions-item label="顾客">{{ detail.customerName }}</el-descriptions-item>
              <el-descriptions-item label="手机号">{{ detail.customerPhone || '-' }}</el-descriptions-item>
              <el-descriptions-item label="订单状态">
                {{ orderStatusLabel(detail.orderStatus) }}
              </el-descriptions-item>
              <el-descriptions-item label="支付状态">
                {{ payStatusLabel(detail.payStatus) }}
              </el-descriptions-item>
              <el-descriptions-item label="原价">{{ formatMoney(detail.originalAmount) }}</el-descriptions-item>
              <el-descriptions-item label="应收金额">{{ formatMoney(detail.payableAmount) }}</el-descriptions-item>
              <el-descriptions-item label="累计实付">{{ formatMoney(detail.paidAmount) }}</el-descriptions-item>
              <el-descriptions-item label="累计已退">{{ formatMoney(detail.refundedAmount) }}</el-descriptions-item>
              <el-descriptions-item label="预计取衣">{{ detail.expectedPickupDate }}</el-descriptions-item>
              <el-descriptions-item label="收银员">{{ detail.staffName }}</el-descriptions-item>
              <el-descriptions-item v-if="detail.voidReason" label="作废原因" :span="2">
                {{ detail.voidReason }}（{{ detail.voidedAt }}）
              </el-descriptions-item>
            </el-descriptions>
          </el-tab-pane>

          <el-tab-pane :label="`衣物明细 (${detail.items.length})`" name="items">
            <el-table :data="detail.items" border stripe size="small">
              <el-table-column prop="itemNo" label="衣物编号" width="145" />
              <el-table-column label="品类 / 服务" min-width="140">
                <template #default="{ row }">
                  {{ row.categoryName }} · {{ row.serviceTypeName }}
                </template>
              </el-table-column>
              <el-table-column label="金额" width="85" align="right">
                <template #default="{ row }">{{ formatMoney(row.finalAmount) }}</template>
              </el-table-column>
              <el-table-column label="格架" width="75">
                <template #default="{ row }">{{ row.rackNo || '-' }}</template>
              </el-table-column>
              <el-table-column label="状态" width="85">
                <template #default="{ row }">
                  <el-tag size="small">{{ ITEM_STATUS_LABELS[row.status as ItemStatus] }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="95">
                <template #default="{ row }">
                  <el-button
                    v-if="
                      detail.orderStatus !== 'voided' &&
                      row.status !== 'VOIDED' &&
                      row.status !== 'PICKED'
                    "
                    size="small"
                    type="danger"
                    link
                    @click="openSingleItemRefund(row as OrderItemVO)"
                  >
                    单件退款
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <el-tab-pane :label="`支付与退款 (${detail.payments.length})`" name="payments">
            <el-table :data="detail.payments" border stripe size="small">
              <el-table-column prop="createdAt" label="时间" width="155" />
              <el-table-column label="方向" width="70">
                <template #default="{ row }">
                  <el-tag :type="row.direction === 'in' ? 'success' : 'danger'" size="small">
                    {{ row.direction === 'in' ? '收款' : '退款' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="方式" width="90">
                <template #default="{ row }">{{ payMethodLabel(row.payMethod) }}</template>
              </el-table-column>
              <el-table-column label="金额" width="100" align="right">
                <template #default="{ row }">
                  {{ row.direction === 'out' ? '-' : '+' }}{{ formatMoney(row.amount) }}
                </template>
              </el-table-column>
              <el-table-column label="本金/赠拆分" width="145">
                <template #default="{ row }">
                  <span v-if="row.payMethod === 'balance'">
                    本 {{ formatMoney(row.balancePrincipal) }} / 赠 {{ formatMoney(row.balanceGift) }}
                  </span>
                  <span v-else>-</span>
                </template>
              </el-table-column>
              <el-table-column prop="remark" label="备注" show-overflow-tooltip />
            </el-table>
          </el-tab-pane>

          <el-tab-pane :label="`操作日志 (${orderLogs.length})`" name="logs">
            <el-table :data="orderLogs" border size="small">
              <el-table-column prop="createdAt" label="时间" width="155" />
              <el-table-column prop="action" label="动作" width="140" />
              <el-table-column prop="staffName" label="操作人" width="85" />
              <el-table-column prop="remark" label="说明" />
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </div>
    </el-drawer>

    <!-- 作废订单弹窗 -->
    <el-dialog v-model="voidVisible" title="作废整单（全额原路退回）" width="440px">
      <el-form label-width="90px">
        <el-form-item label="作废原因" required>
          <el-input v-model="voidReason" placeholder="必填，如：顾客取消送洗" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="voidVisible = false">取消</el-button>
        <el-button type="danger" :loading="submitting" @click="submitVoid()">确认作废</el-button>
      </template>
    </el-dialog>

    <!-- 部分退款 / 单件退款弹窗 -->
    <el-dialog
      v-model="refundVisible"
      :title="refundItemTarget ? `单件退款 (${refundItemTarget.itemNo})` : '订单部分退款'"
      width="460px"
    >
      <el-form label-width="100px">
        <el-form-item v-if="!refundItemTarget" label="退款金额(元)" required>
          <el-input-number v-model="refundYuan" :min="0.01" :precision="2" />
        </el-form-item>
        <el-form-item v-else label="退款说明">
          <span>系统将按该件分摊后的实付金额自动原路退回，并标记衣物为已作废</span>
        </el-form-item>
        <el-form-item label="退款原因" required>
          <el-input v-model="refundReason" placeholder="必填，如：衣物无法清洗 / 顾客协商退款" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="refundVisible = false">取消</el-button>
        <el-button type="danger" :loading="submitting" @click="submitRefund()">确认退款</el-button>
      </template>
    </el-dialog>

    <!-- 修改订单加衣弹窗 -->
    <el-dialog v-model="addItemVisible" title="修改订单：增加衣物并补差" width="500px">
      <el-form label-width="100px">
        <el-form-item label="选择品类" required>
          <el-select v-model="addItemForm.categoryId" filterable style="width: 100%" @change="syncAddItemPrice">
            <el-option
              v-for="c in catalog?.categories ?? []"
              :key="c.id"
              :label="c.name"
              :value="c.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="服务类型" required>
          <el-select v-model="addItemForm.serviceTypeId" style="width: 100%" @change="syncAddItemPrice">
            <el-option
              v-for="s in catalog?.serviceTypes ?? []"
              :key="s.id"
              :label="s.name"
              :value="s.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="单价(元)">
          <el-input-number v-model="addItemForm.unitPriceYuan" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="立即补收">
          <el-radio-group v-model="addItemForm.payMethod">
            <el-radio-button value="cash">现金</el-radio-button>
            <el-radio-button value="wechat">微信</el-radio-button>
            <el-radio-button value="alipay">支付宝</el-radio-button>
            <el-radio-button value="later">取衣时付</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="修改备注">
          <el-input v-model="addItemForm.remark" placeholder="如：顾客补送 1 件外套" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="addItemVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitAddItem()">确认加衣</el-button>
      </template>
    </el-dialog>

    <AuthorizeDialog
      v-model="authDialogVisible"
      :permission="authDialogPermission"
      @authorized="onAuthorized"
    />
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { catalogApi, logApi, orderApi, printerApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import AuthorizeDialog from '@renderer/components/AuthorizeDialog.vue';
import { ITEM_STATUS_LABELS } from '@shared/itemStateMachine';
import { formatMoney, yuanToFen } from '@shared/money';
import { PERMISSIONS, type Permission } from '@shared/permissions';
import type { FullCatalogVO } from '@shared/catalog';
import type { AuthorizeResultVO, OperationLogVO } from '@shared/ipc';
import type {
  ItemStatus,
  OrderDetailVO,
  OrderItemVO,
  OrderQuery,
  OrderSummaryVO,
  PayMethod
} from '@shared/order';

const authStore = useAuthStore();
const canExport = computed(() => authStore.can(PERMISSIONS.DATA_EXPORT));
const canVoid = computed(() => authStore.can(PERMISSIONS.ORDER_VOID));
const canRefund = computed(() => authStore.can(PERMISSIONS.ORDER_REFUND));
const canEditOrder = computed(() => authStore.can(PERMISSIONS.ORDER_EDIT_PRICE));

const loading = ref(false);
const submitting = ref(false);
const query = reactive<OrderQuery>({
  keyword: '',
  orderStatus: undefined,
  payStatus: undefined,
  payMethod: undefined,
  page: 1,
  pageSize: 20
});
const dateRange = ref<[string, string] | null>(null);
const onlyUrgent = ref(false);
const rows = ref<OrderSummaryVO[]>([]);
const total = ref(0);

const detailVisible = ref(false);
const detailTab = ref('base');
const detail = ref<OrderDetailVO | null>(null);
const orderLogs = ref<OperationLogVO[]>([]);

const voidVisible = ref(false);
const voidReason = ref('');

const refundVisible = ref(false);
const refundItemTarget = ref<OrderItemVO | null>(null);
const refundYuan = ref(0);
const refundReason = ref('');

const catalog = ref<FullCatalogVO | null>(null);
const addItemVisible = ref(false);
const addItemForm = reactive({
  categoryId: undefined as number | undefined,
  serviceTypeId: undefined as number | undefined,
  unitPriceYuan: 15,
  payMethod: 'cash' as 'cash' | 'wechat' | 'alipay' | 'later',
  remark: ''
});

const authDialogVisible = ref(false);
const authDialogPermission = ref<Permission>(PERMISSIONS.ORDER_VOID);
const pendingAction = ref<'void' | 'refund' | 'addItem' | null>(null);

function payStatusLabel(status: string): string {
  const map: Record<string, string> = {
    unpaid: '未付款',
    partial: '部分付',
    paid: '已付清',
    refunded: '已退款'
  };
  return map[status] ?? status;
}

function orderStatusLabel(status: string): string {
  const map: Record<string, string> = {
    in_progress: '进行中',
    partial_picked: '部分取件',
    completed: '已完成',
    voided: '已作废'
  };
  return map[status] ?? status;
}

function orderStatusTag(status: string): 'primary' | 'success' | 'warning' | 'info' {
  const map: Record<string, 'primary' | 'success' | 'warning' | 'info'> = {
    in_progress: 'primary',
    partial_picked: 'warning',
    completed: 'success',
    voided: 'info'
  };
  return map[status] ?? 'info';
}

function payMethodLabel(method: string): string {
  const map: Record<string, string> = {
    cash: '现金',
    wechat: '微信',
    alipay: '支付宝',
    balance: '会员余额'
  };
  return map[method] ?? method;
}

function buildQuery(): OrderQuery {
  return {
    ...query,
    startDate: dateRange.value?.[0],
    endDate: dateRange.value?.[1],
    isUrgent: onlyUrgent.value ? true : undefined
  };
}

async function loadOrders(): Promise<void> {
  loading.value = true;
  try {
    const res = await orderApi.list(buildQuery());
    if (res) {
      rows.value = res.items;
      total.value = res.total;
    }
  } finally {
    loading.value = false;
  }
}

function handleSearch(): void {
  query.page = 1;
  void loadOrders();
}

function resetQuery(): void {
  query.keyword = '';
  query.orderStatus = undefined;
  query.payStatus = undefined;
  query.payMethod = undefined;
  dateRange.value = null;
  onlyUrgent.value = false;
  query.page = 1;
  void loadOrders();
}

async function openDetail(id: number): Promise<void> {
  const d = await orderApi.detail({ id });
  if (!d) return;
  detail.value = d;
  detailTab.value = 'base';
  detailVisible.value = true;
  const logs = await logApi.query({ targetId: d.orderNo, page: 1, pageSize: 50 }, { silent: true });
  orderLogs.value = logs?.items ?? [];
}

function openDetailRow(row: OrderSummaryVO): void {
  void openDetail(row.id);
}

async function reprintReceipt(orderId: number): Promise<void> {
  const res = await printerApi.printReceipt(orderId, true);
  if (res.printed) ElMessage.success('小票已重打');
  else ElMessage.warning('打印失败，已加入待打印队列');
}

async function reprintLabels(orderId: number): Promise<void> {
  const res = await printerApi.printLabels(orderId, undefined, true);
  if (res.printed) ElMessage.success('标签已重打');
  else ElMessage.warning('打印失败，已加入待打印队列');
}

function openVoidDialog(): void {
  voidReason.value = '';
  voidVisible.value = true;
}

async function submitVoid(authToken?: string): Promise<void> {
  if (!detail.value) return;
  if (!voidReason.value.trim()) {
    ElMessage.warning('请填写作废原因');
    return;
  }
  if (!canVoid.value && !authToken) {
    authDialogPermission.value = PERMISSIONS.ORDER_VOID;
    pendingAction.value = 'void';
    authDialogVisible.value = true;
    return;
  }
  submitting.value = true;
  try {
    const res = await orderApi.voidOrder({
      orderId: detail.value.id,
      reason: voidReason.value,
      authToken
    });
    if (res) {
      ElMessage.success(`订单已作废，原路退回 ${formatMoney(res.refundedFen)}`);
      voidVisible.value = false;
      await openDetail(detail.value.id);
      await loadOrders();
    }
  } finally {
    submitting.value = false;
  }
}

function openRefundDialog(): void {
  if (!detail.value) return;
  refundItemTarget.value = null;
  refundYuan.value = Number(((detail.value.paidAmount - detail.value.refundedAmount) / 100).toFixed(2));
  refundReason.value = '';
  refundVisible.value = true;
}

function openSingleItemRefund(item: OrderItemVO): void {
  refundItemTarget.value = item;
  refundReason.value = '';
  refundVisible.value = true;
}

async function submitRefund(authToken?: string): Promise<void> {
  if (!detail.value) return;
  if (!refundReason.value.trim()) {
    ElMessage.warning('请填写退款原因');
    return;
  }
  if (!canRefund.value && !authToken) {
    authDialogPermission.value = PERMISSIONS.ORDER_REFUND;
    pendingAction.value = 'refund';
    authDialogVisible.value = true;
    return;
  }
  submitting.value = true;
  try {
    const res = refundItemTarget.value
      ? await orderApi.refundItem({
          orderId: detail.value.id,
          itemId: refundItemTarget.value.id,
          reason: refundReason.value,
          authToken
        })
      : await orderApi.refund({
          orderId: detail.value.id,
          amount: yuanToFen(refundYuan.value),
          reason: refundReason.value,
          authToken
        });
    if (res) {
      ElMessage.success(`退款成功：原路退回 ${formatMoney(res.refundedFen)}`);
      refundVisible.value = false;
      await openDetail(detail.value.id);
      await loadOrders();
    }
  } finally {
    submitting.value = false;
  }
}

async function openAddItemDialog(): Promise<void> {
  if (!catalog.value) {
    catalog.value = await catalogApi.getFull(false);
  }
  addItemForm.categoryId = catalog.value?.categories[0]?.id;
  addItemForm.serviceTypeId = catalog.value?.serviceTypes[0]?.id;
  syncAddItemPrice();
  addItemForm.payMethod = 'cash';
  addItemForm.remark = '';
  addItemVisible.value = true;
}

function syncAddItemPrice(): void {
  if (!catalog.value || !addItemForm.categoryId || !addItemForm.serviceTypeId) return;
  const p = catalog.value.prices.find(
    (x) => x.categoryId === addItemForm.categoryId && x.serviceTypeId === addItemForm.serviceTypeId
  );
  if (p) {
    addItemForm.unitPriceYuan = Number((p.price / 100).toFixed(2));
  }
}

async function submitAddItem(authToken?: string): Promise<void> {
  if (!detail.value || !addItemForm.categoryId || !addItemForm.serviceTypeId) return;
  if (!canEditOrder.value && !authToken) {
    authDialogPermission.value = PERMISSIONS.ORDER_EDIT_PRICE;
    pendingAction.value = 'addItem';
    authDialogVisible.value = true;
    return;
  }
  const priceFen = yuanToFen(addItemForm.unitPriceYuan);
  const payments: Array<{ payMethod: PayMethod; amount: number }> =
    addItemForm.payMethod !== 'later' && priceFen > 0
      ? [{ payMethod: addItemForm.payMethod, amount: priceFen }]
      : [];

  submitting.value = true;
  try {
    const updated = await orderApi.addItem({
      orderId: detail.value.id,
      item: {
        categoryId: addItemForm.categoryId,
        serviceTypeId: addItemForm.serviceTypeId,
        priceMode: 'piece',
        unitPrice: priceFen,
        quantityX100: 100,
        addons: [],
        defects: [],
        accessories: [],
        photoPaths: []
      },
      payments,
      remark: addItemForm.remark,
      authToken
    });
    if (updated) {
      ElMessage.success('订单加衣成功');
      addItemVisible.value = false;
      await openDetail(detail.value.id);
      await loadOrders();
    }
  } finally {
    submitting.value = false;
  }
}

function onAuthorized(res: AuthorizeResultVO): void {
  if (pendingAction.value === 'void') void submitVoid(res.authToken);
  else if (pendingAction.value === 'refund') void submitRefund(res.authToken);
  else if (pendingAction.value === 'addItem') void submitAddItem(res.authToken);
  pendingAction.value = null;
}

async function exportExcel(): Promise<void> {
  const res = await orderApi.exportExcel(buildQuery());
  if (res) ElMessage.success(`订单已导出至：${res.filePath}`);
}

onMounted(() => {
  void loadOrders();
});
</script>

<style scoped>
.orders-card {
  border-radius: 12px;
}
.filter-row {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.pager {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
}
.action-bar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.sub-text {
  font-size: 12px;
  color: #64748b;
}
.refund-text {
  font-size: 12px;
  color: #dc2626;
}
.mr-4 {
  margin-right: 4px;
}
.mb-12 {
  margin-bottom: 12px;
}
</style>
