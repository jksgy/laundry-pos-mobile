<template>
  <div class="orders-page">
    <van-search
      v-model="keyword"
      placeholder="搜订单号 / 顾客姓名 / 手机号"
      show-action
      @search="reloadOrders"
      @clear="reloadOrders"
    >
      <template #action>
        <div class="search-btn" @click="reloadOrders">搜索</div>
      </template>
    </van-search>

    <van-tabs v-model:active="statusFilter" color="#0f766e" @change="reloadOrders">
      <van-tab name="all" title="全部" />
      <van-tab name="in_progress" title="洗护中" />
      <van-tab name="unpaid" title="未付清" />
      <van-tab name="completed" title="已完成" />
    </van-tabs>

    <van-pull-refresh v-model="refreshing" @refresh="reloadOrders">
      <div class="order-list">
        <div
          v-for="o in orders"
          :key="o.id"
          class="card-box order-card"
          @click="openDetail(o.id)"
        >
          <div class="order-head">
            <span class="order-no">{{ o.orderNo }}</span>
            <van-tag :type="orderStatusTagType(o.orderStatus)" size="medium">
              {{ orderStatusLabel(o.orderStatus) }}
            </van-tag>
          </div>
          <div class="order-mid">
            <div>
              <strong>{{ o.customerName }}</strong>
              <span v-if="o.customerPhone" class="phone"> {{ o.customerPhone }}</span>
            </div>
            <div class="amount">¥{{ fenToYuan(o.payableAmount) }}</div>
          </div>
          <div class="order-foot">
            <span>共 {{ o.totalCount }} 件 · 预计取衣 {{ o.expectedPickupDate }}</span>
            <van-tag :type="payStatusTagType(o.payStatus)" plain>
              {{ payStatusLabel(o.payStatus) }}
            </van-tag>
          </div>
        </div>

        <van-empty v-if="!loading && orders.length === 0" description="暂无符合条件的订单" />

        <div v-if="orders.length < total" class="load-more">
          <van-button size="small" plain type="primary" :loading="loading" @click="loadMore">
            加载更多（{{ orders.length }}/{{ total }}）
          </van-button>
        </div>
      </div>
    </van-pull-refresh>

    <!-- 订单详情弹窗 -->
    <van-popup v-model:show="detailVisible" position="bottom" round :style="{ height: '88%' }">
      <div v-if="detail" class="detail-wrap">
        <div class="detail-header">
          <span>订单详情 · {{ detail.orderNo }}</span>
          <van-icon name="cross" size="20" @click="detailVisible = false" />
        </div>

        <div class="detail-scroll">
          <van-cell-group inset>
            <van-cell title="顾客" :value="`${detail.customerName} ${detail.customerPhone || ''}`" />
            <van-cell title="开单时间" :value="detail.createdAt" />
            <van-cell title="预计取衣" :value="detail.expectedPickupDate" />
            <van-cell title="开单员工" :value="detail.staffName" />
            <van-cell title="应收金额" :value="`¥${fenToYuan(detail.payableAmount)}`" />
            <van-cell title="已收金额" :value="`¥${fenToYuan(detail.paidAmount)}`" />
            <van-cell
              v-if="detail.refundedAmount > 0"
              title="已退金额"
              :value="`¥${fenToYuan(detail.refundedAmount)}`"
            />
            <van-cell v-if="detail.remark" title="整单备注" :value="detail.remark" />
          </van-cell-group>

          <!-- 售后快捷操作栏 -->
          <div v-if="detail.orderStatus !== 'voided'" class="aftersale-bar">
            <van-button
              v-if="detail.orderStatus === 'in_progress'"
              size="small"
              type="primary"
              plain
              @click="openAddItemPopup"
            >
              + 补加衣物
            </van-button>
            <van-button
              v-if="detail.paidAmount > detail.refundedAmount"
              size="small"
              type="warning"
              plain
              @click="openRefundDialog"
            >
              整单退款
            </van-button>
            <van-button
              v-if="detail.orderStatus === 'in_progress'"
              size="small"
              type="danger"
              plain
              @click="openVoidDialog"
            >
              作废订单
            </van-button>
          </div>

          <div class="block-title">衣物明细（{{ detail.items.length }} 件）</div>
          <div v-for="item in detail.items" :key="item.id" class="item-card">
            <div class="item-top">
              <strong>{{ item.categoryName }} · {{ item.serviceTypeName }}</strong>
              <van-tag type="primary" plain>{{ itemStatusLabel(item.status) }}</van-tag>
            </div>
            <div class="item-meta">
              编码：{{ item.itemNo }}
              <span v-if="item.rackNo"> · 架位：{{ item.rackNo }}</span>
              <span v-if="item.color"> · {{ item.color }}</span>
            </div>
            <div v-if="item.defects.length > 0" class="item-meta">
              瑕疵：{{ item.defects.join('、') }}
            </div>
            <div class="item-bottom">
              <span class="item-price">¥{{ fenToYuan(item.finalAmount) }}</span>
              <div class="photo-links">
                <van-button
                  v-for="(p, idx) in item.photos"
                  :key="p"
                  size="mini"
                  type="primary"
                  plain
                  @click="previewPhoto(p)"
                >
                  照片{{ idx + 1 }}
                </van-button>
                <van-button
                  v-if="
                    detail.orderStatus !== 'voided' &&
                    item.status !== 'PICKED' &&
                    item.status !== 'VOIDED' &&
                    item.finalAmount > 0
                  "
                  size="mini"
                  type="danger"
                  plain
                  @click="openSingleItemRefund(item.id, item.categoryName)"
                >
                  单件退款
                </van-button>
              </div>
            </div>
          </div>

          <div v-if="detail.payments.length > 0" class="block-title">收付款记录</div>
          <van-cell-group v-if="detail.payments.length > 0" inset>
            <van-cell
              v-for="p in detail.payments"
              :key="p.id"
              :title="`${payMethodLabel(p.payMethod)} (${p.direction === 'in' ? '收款' : '退款'})`"
              :label="p.createdAt"
              :value="`${p.direction === 'in' ? '+' : '-'}¥${fenToYuan(p.amount)}`"
            />
          </van-cell-group>
        </div>

        <div class="detail-footer">
          <van-button
            type="primary"
            plain
            round
            class="foot-btn"
            @click="receiptPreviewVisible = true"
          >
            小票预览/蓝牙打
          </van-button>
          <van-button
            type="primary"
            round
            class="foot-btn"
            :loading="printingLabels"
            @click="printLabels"
          >
            电脑打印标签
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 弹窗：整单退款 -->
    <van-dialog
      v-model:show="refundVisible"
      title="整单退款"
      show-cancel-button
      @confirm="submitRefund()"
    >
      <div class="dialog-pad">
        <van-field
          v-model="refundForm.amountYuan"
          label="退款金额(元)"
          type="number"
          placeholder="不能超过可退余额"
        />
        <van-field
          v-model="refundForm.reason"
          label="退款原因"
          placeholder="如：顾客取消洗护"
        />
      </div>
    </van-dialog>

    <!-- 弹窗：单件退款 -->
    <van-dialog
      v-model:show="itemRefundVisible"
      :title="`单件退款 · ${itemRefundForm.label}`"
      show-cancel-button
      @confirm="submitItemRefund()"
    >
      <div class="dialog-pad">
        <van-field
          v-model="itemRefundForm.reason"
          label="退款原因"
          placeholder="如：该件衣物不洗了"
        />
      </div>
    </van-dialog>

    <!-- 弹窗：作废订单 -->
    <van-dialog
      v-model:show="voidVisible"
      title="作废订单"
      show-cancel-button
      @confirm="submitVoid()"
    >
      <div class="dialog-pad">
        <van-field
          v-model="voidForm.reason"
          label="作废原因"
          placeholder="如：开错单/重复下单"
        />
      </div>
    </van-dialog>

    <!-- 弹窗：补加衣物 -->
    <van-popup v-model:show="addItemVisible" position="bottom" round :style="{ height: '82%' }">
      <div class="detail-wrap">
        <div class="detail-header">
          <span>为订单补加衣物</span>
          <van-icon name="cross" size="20" @click="addItemVisible = false" />
        </div>
        <div class="detail-scroll pad-h">
          <div class="sub-label">1. 快捷搜索并选择衣物品类</div>
          <van-search
            v-model="addItemSearch"
            placeholder="输入衣物名称或拼音首字母（如：羽绒服 / yrf）"
            shape="round"
            class="add-search-bar"
          />
          <div class="add-cat-grid">
            <button
              v-for="c in filteredAddCategories"
              :key="c.id"
              type="button"
              class="add-cat-chip"
              :class="{ active: addItemForm.categoryId === c.id }"
              @click="pickAddCategory(c.id)"
            >
              {{ c.name }}
            </button>
          </div>
          <div v-if="filteredAddCategories.length === 0" class="empty-search-tip">
            未找到匹配品类，请换个关键词试试
          </div>

          <div class="sub-label">2. 选择服务方式</div>
          <div class="add-srv-grid">
            <button
              v-for="s in addServiceOptions"
              :key="s.serviceTypeId"
              type="button"
              class="add-srv-chip"
              :class="{ active: addItemForm.serviceTypeId === s.serviceTypeId }"
              @click="pickAddService(s)"
            >
              <div>{{ s.serviceTypeName }}</div>
              <small>¥{{ fenToYuan(s.price) }}</small>
            </button>
          </div>

          <div class="sub-label">3. 补款方式</div>
          <select v-model="addItemForm.payMode" class="native-select">
            <option value="later">记入欠款（取衣时补付）</option>
            <option value="wechat">立即微信补收</option>
            <option value="alipay">立即支付宝补收</option>
            <option value="cash">立即现金补收</option>
          </select>

          <van-field
            v-model="addItemForm.remark"
            label="备注"
            placeholder="选填"
            class="mt-10"
          />
        </div>
        <div class="detail-footer">
          <van-button
            type="primary"
            block
            round
            :loading="addingItem"
            @click="submitAddItem()"
          >
            确认补加衣物（¥{{ fenToYuan(addItemForm.unitPrice) }}）
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 58mm 热敏小票预览 / 蓝牙打印 / 复制发微信 -->
    <ReceiptPreviewPopup
      v-model:show="receiptPreviewVisible"
      :order="detail"
      :printing-pc="printingReceipt"
      @print-pc="printReceipt"
    />

    <!-- 店长临时授权弹窗 -->
    <ManagerAuthDialog
      v-model:show="authDialogVisible"
      :permission="authPermission"
      :reason-text="authReasonText"
      @authorized="onAuthorized"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { showFailToast, showImagePreview, showSuccessToast } from 'vant';
import { IPC_CHANNELS, type PageResult } from '@shared/ipc';
import { PERMISSIONS, type Permission } from '@shared/permissions';
import type { FullCatalogVO } from '@shared/catalog';
import type {
  ItemStatus,
  OrderDetailVO,
  OrderQuery,
  OrderStatus,
  OrderSummaryVO,
  PayMethod,
  PayStatus
} from '@shared/order';
import type { PriceMode } from '@shared/pricing';
import { fenToYuan, yuanToFen } from '@shared/money';
import { ApiClientError, mobileApi } from '@/api/client';
import ManagerAuthDialog from './ManagerAuthDialog.vue';
import ReceiptPreviewPopup from './ReceiptPreviewPopup.vue';

const keyword = ref('');
const statusFilter = ref<'all' | 'in_progress' | 'unpaid' | 'completed'>('all');
const refreshing = ref(false);
const loading = ref(false);
const page = ref(1);
const total = ref(0);
const orders = ref<OrderSummaryVO[]>([]);

const detailVisible = ref(false);
const detail = ref<OrderDetailVO | null>(null);
const receiptPreviewVisible = ref(false);
const printingReceipt = ref(false);
const printingLabels = ref(false);

// 售后弹窗状态
const refundVisible = ref(false);
const refundForm = reactive({ amountYuan: '', reason: '' });

const itemRefundVisible = ref(false);
const itemRefundForm = reactive({ itemId: 0, label: '', reason: '' });

const voidVisible = ref(false);
const voidForm = reactive({ reason: '' });

const addItemVisible = ref(false);
const addingItem = ref(false);
const addItemSearch = ref('');
const addCatalog = ref<FullCatalogVO | null>(null);
const addItemForm = reactive({
  categoryId: 0,
  serviceTypeId: 0,
  priceMode: 'piece' as PriceMode,
  unitPrice: 0,
  payMode: 'later' as 'later' | 'wechat' | 'alipay' | 'cash',
  remark: ''
});

const authDialogVisible = ref(false);
const authPermission = ref<Permission>(PERMISSIONS.ORDER_REFUND);
const authReasonText = ref('');
let pendingAuthAction: ((token: string) => Promise<void>) | null = null;

const addCatalogCategories = computed(() => addCatalog.value?.categories ?? []);
const filteredAddCategories = computed(() => {
  const kw = addItemSearch.value.trim().toLowerCase();
  if (!kw) return addCatalogCategories.value;
  return addCatalogCategories.value.filter(
    (c) => c.name.toLowerCase().includes(kw) || (c.pinyin || '').toLowerCase().includes(kw)
  );
});
const addServiceOptions = computed(() => {
  if (!addCatalog.value || !addItemForm.categoryId) return [];
  return addCatalog.value.prices
    .filter((p) => p.categoryId === addItemForm.categoryId)
    .map((p) => {
      const st = addCatalog.value!.serviceTypes.find((s) => s.id === p.serviceTypeId);
      return {
        serviceTypeId: p.serviceTypeId,
        serviceTypeName: st?.name ?? `服务#${p.serviceTypeId}`,
        priceMode: p.priceMode,
        price: p.price
      };
    });
});

function orderStatusLabel(s: OrderStatus): string {
  const map: Record<OrderStatus, string> = {
    in_progress: '洗护中',
    partial_picked: '部分取走',
    completed: '已完成',
    voided: '已作废'
  };
  return map[s] ?? s;
}

function orderStatusTagType(s: OrderStatus): 'primary' | 'warning' | 'success' | 'danger' {
  if (s === 'completed') return 'success';
  if (s === 'voided') return 'danger';
  if (s === 'partial_picked') return 'warning';
  return 'primary';
}

function payStatusLabel(s: PayStatus): string {
  const map: Record<PayStatus, string> = {
    paid: '已付清',
    unpaid: '未付款',
    partial: '部分付',
    refunded: '已退款'
  };
  return map[s] ?? s;
}

function payStatusTagType(s: PayStatus): 'success' | 'danger' | 'warning' | 'default' {
  if (s === 'paid') return 'success';
  if (s === 'unpaid') return 'danger';
  if (s === 'partial') return 'warning';
  return 'default';
}

function itemStatusLabel(s: ItemStatus): string {
  const map: Record<ItemStatus, string> = {
    RECEIVED: '已收衣',
    WASHING: '洗护中',
    DONE: '待取衣',
    PICKED: '已取走',
    REWASH: '返洗中',
    EXCEPTION: '异常件',
    VOIDED: '已作废'
  };
  return map[s] ?? s;
}

function payMethodLabel(m: PayMethod): string {
  const map: Record<PayMethod, string> = {
    cash: '现金',
    wechat: '微信',
    alipay: '支付宝',
    balance: '会员余额'
  };
  return map[m] ?? m;
}

async function fetchOrders(reset: boolean): Promise<void> {
  if (reset) {
    page.value = 1;
  }
  loading.value = true;
  try {
    const query: OrderQuery = {
      page: page.value,
      pageSize: 20,
      keyword: keyword.value.trim() || undefined
    };
    if (statusFilter.value === 'in_progress') {
      query.orderStatus = 'in_progress';
    } else if (statusFilter.value === 'completed') {
      query.orderStatus = 'completed';
    } else if (statusFilter.value === 'unpaid') {
      query.payStatus = 'unpaid';
    }
    const res = await mobileApi.rpc<PageResult<OrderSummaryVO>>(IPC_CHANNELS.ORDER_LIST, query);
    total.value = res.total;
    if (reset) {
      orders.value = res.items;
    } else {
      orders.value = [...orders.value, ...res.items];
    }
  } catch (err) {
    showFailToast((err as Error).message || '加载订单失败');
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

function reloadOrders(): void {
  void fetchOrders(true);
}

function loadMore(): void {
  page.value += 1;
  void fetchOrders(false);
}

async function openDetail(id: number): Promise<void> {
  try {
    detail.value = await mobileApi.rpc<OrderDetailVO>(IPC_CHANNELS.ORDER_DETAIL, { id });
    detailVisible.value = true;
  } catch (err) {
    showFailToast((err as Error).message || '获取订单详情失败');
  }
}

async function previewPhoto(relativePath: string): Promise<void> {
  try {
    const res = await mobileApi.rpc<{ dataUrl: string }>(IPC_CHANNELS.PHOTO_READ_BASE64, {
      relativePath
    });
    showImagePreview([res.dataUrl]);
  } catch (err) {
    showFailToast((err as Error).message || '加载照片失败');
  }
}

async function printReceipt(): Promise<void> {
  if (!detail.value) return;
  printingReceipt.value = true;
  try {
    const res = await mobileApi.rpc<{ printed: boolean }>(IPC_CHANNELS.PRINTER_PRINT_RECEIPT, {
      orderId: detail.value.id,
      isReprint: true
    });
    if (res.printed) {
      showSuccessToast('已通过电脑打印机出票');
    } else {
      showFailToast('已加入电脑待打印队列（请检查电脑打印机）');
    }
  } catch (err) {
    showFailToast((err as Error).message || '电脑打印失败');
  } finally {
    printingReceipt.value = false;
  }
}

async function printLabels(): Promise<void> {
  if (!detail.value) return;
  printingLabels.value = true;
  try {
    const res = await mobileApi.rpc<{ printed: boolean }>(IPC_CHANNELS.PRINTER_PRINT_LABELS, {
      orderId: detail.value.id,
      isReprint: true
    });
    if (res.printed) {
      showSuccessToast('已通过电脑打印水洗标签');
    } else {
      showFailToast('已加入电脑待打印队列（请检查电脑标签机）');
    }
  } catch (err) {
    showFailToast((err as Error).message || '电脑打印标签失败');
  } finally {
    printingLabels.value = false;
  }
}

// ==================== 售后操作（退款/作废/单件退/补加衣物） ====================

function requestManagerAuth(
  permission: Permission,
  reasonText: string,
  retryFn: (token: string) => Promise<void>
): void {
  authPermission.value = permission;
  authReasonText.value = reasonText;
  pendingAuthAction = retryFn;
  authDialogVisible.value = true;
}

function onAuthorized(token: string): void {
  const fn = pendingAuthAction;
  pendingAuthAction = null;
  if (fn) {
    void fn(token);
  }
}

function openRefundDialog(): void {
  if (!detail.value) return;
  const maxRefund = Math.max(0, detail.value.paidAmount - detail.value.refundedAmount);
  refundForm.amountYuan = fenToYuan(maxRefund);
  refundForm.reason = '';
  refundVisible.value = true;
}

async function submitRefund(authToken?: string): Promise<void> {
  if (!detail.value) return;
  let amount = 0;
  try {
    amount = yuanToFen(refundForm.amountYuan.trim());
  } catch {
    showFailToast('请输入正确的退款金额');
    return;
  }
  const reason = refundForm.reason.trim() || '手机端退款';
  try {
    await mobileApi.rpc(IPC_CHANNELS.ORDER_REFUND, {
      orderId: detail.value.id,
      amount,
      reason,
      authToken
    });
    showSuccessToast('整单退款成功');
    await openDetail(detail.value.id);
    reloadOrders();
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'AUTH_004') {
      requestManagerAuth(PERMISSIONS.ORDER_REFUND, '整单退款需要店长 PIN 授权', (tk) =>
        submitRefund(tk)
      );
      return;
    }
    showFailToast((err as Error).message || '退款失败');
  }
}

function openSingleItemRefund(itemId: number, label: string): void {
  itemRefundForm.itemId = itemId;
  itemRefundForm.label = label;
  itemRefundForm.reason = '';
  itemRefundVisible.value = true;
}

async function submitItemRefund(authToken?: string): Promise<void> {
  if (!detail.value || !itemRefundForm.itemId) return;
  const reason = itemRefundForm.reason.trim() || '单件退款';
  try {
    await mobileApi.rpc(IPC_CHANNELS.ORDER_REFUND_ITEM, {
      orderId: detail.value.id,
      itemId: itemRefundForm.itemId,
      reason,
      authToken
    });
    showSuccessToast('单件退款成功');
    await openDetail(detail.value.id);
    reloadOrders();
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'AUTH_004') {
      requestManagerAuth(PERMISSIONS.ORDER_REFUND, '单件退款需要店长 PIN 授权', (tk) =>
        submitItemRefund(tk)
      );
      return;
    }
    showFailToast((err as Error).message || '单件退款失败');
  }
}

function openVoidDialog(): void {
  voidForm.reason = '';
  voidVisible.value = true;
}

async function submitVoid(authToken?: string): Promise<void> {
  if (!detail.value) return;
  const reason = voidForm.reason.trim() || '作废订单';
  try {
    await mobileApi.rpc(IPC_CHANNELS.ORDER_VOID, {
      orderId: detail.value.id,
      reason,
      authToken
    });
    showSuccessToast('订单已作废');
    await openDetail(detail.value.id);
    reloadOrders();
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'AUTH_004') {
      requestManagerAuth(PERMISSIONS.ORDER_VOID, '作废订单需要店长 PIN 授权', (tk) => submitVoid(tk));
      return;
    }
    showFailToast((err as Error).message || '作废失败');
  }
}

async function openAddItemPopup(): Promise<void> {
  if (!addCatalog.value) {
    try {
      addCatalog.value = await mobileApi.rpc<FullCatalogVO>(IPC_CHANNELS.CATALOG_GET_FULL, {
        includeDisabled: false
      });
    } catch (err) {
      showFailToast((err as Error).message || '加载价格表失败');
      return;
    }
  }
  addItemSearch.value = '';
  const firstCat = addCatalog.value.categories[0];
  if (firstCat) {
    addItemForm.categoryId = firstCat.id;
    onAddCategoryChange();
  }
  addItemForm.payMode = 'later';
  addItemForm.remark = '';
  addItemVisible.value = true;
}

function pickAddCategory(categoryId: number): void {
  addItemForm.categoryId = categoryId;
  onAddCategoryChange();
}

function pickAddService(opt: (typeof addServiceOptions.value)[number]): void {
  addItemForm.serviceTypeId = opt.serviceTypeId;
  addItemForm.priceMode = opt.priceMode;
  addItemForm.unitPrice = opt.price;
}

function onAddCategoryChange(): void {
  const firstOpt = addServiceOptions.value[0];
  if (firstOpt) {
    addItemForm.serviceTypeId = firstOpt.serviceTypeId;
    addItemForm.priceMode = firstOpt.priceMode;
    addItemForm.unitPrice = firstOpt.price;
  } else {
    addItemForm.serviceTypeId = 0;
    addItemForm.unitPrice = 0;
  }
}

function onAddServiceChange(): void {
  const found = addServiceOptions.value.find((s) => s.serviceTypeId === addItemForm.serviceTypeId);
  if (found) {
    addItemForm.priceMode = found.priceMode;
    addItemForm.unitPrice = found.price;
  }
}

async function submitAddItem(authToken?: string): Promise<void> {
  if (!detail.value || !addItemForm.categoryId || !addItemForm.serviceTypeId) {
    showFailToast('请选择有效的品类与服务');
    return;
  }
  addingItem.value = true;
  try {
    const payments =
      addItemForm.payMode === 'later'
        ? []
        : [{ payMethod: addItemForm.payMode, amount: addItemForm.unitPrice }];
    await mobileApi.rpc(IPC_CHANNELS.ORDER_ADD_ITEM, {
      orderId: detail.value.id,
      item: {
        categoryId: addItemForm.categoryId,
        serviceTypeId: addItemForm.serviceTypeId,
        priceMode: addItemForm.priceMode,
        unitPrice: addItemForm.unitPrice,
        quantityX100: 100,
        addons: [],
        defects: [],
        accessories: [],
        photoPaths: []
      },
      payments,
      remark: addItemForm.remark.trim() || undefined,
      authToken
    });
    addItemVisible.value = false;
    showSuccessToast('补加衣物成功');
    await openDetail(detail.value.id);
    reloadOrders();
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'AUTH_004') {
      requestManagerAuth(PERMISSIONS.ORDER_EDIT_PRICE, '补加衣物需要店长 PIN 授权', (tk) =>
        submitAddItem(tk)
      );
      return;
    }
    showFailToast((err as Error).message || '补加衣物失败');
  } finally {
    addingItem.value = false;
  }
}

defineExpose({ reloadOrders, openDetail });

onMounted(() => {
  void fetchOrders(true);
});
</script>

<style scoped>
.orders-page {
  padding-bottom: 24px;
}

.search-btn {
  color: #0f766e;
  font-weight: 600;
}

.order-list {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.order-card {
  padding: 14px;
}

.order-head,
.order-mid,
.order-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.order-no {
  font-family: Consolas, monospace;
  font-size: 13px;
  color: #475569;
}

.order-mid {
  margin: 8px 0;
  font-size: 15px;
}

.phone {
  font-size: 13px;
  color: #64748b;
  margin-left: 4px;
}

.amount {
  font-size: 17px;
  font-weight: 700;
  color: #0f766e;
}

.order-foot {
  font-size: 12px;
  color: #64748b;
}

.load-more {
  text-align: center;
  padding: 8px 0;
}

.detail-wrap {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 14px 0 12px;
  background: var(--bg-page);
}

.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 16px 10px;
  font-size: 16px;
  font-weight: 600;
}

.detail-scroll {
  flex: 1;
  overflow-y: auto;
  padding-bottom: 12px;
}

.block-title {
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  margin: 14px 16px 8px;
}

.item-card {
  background: #ffffff;
  margin: 0 16px 8px;
  border-radius: 12px;
  padding: 12px;
}

.item-top,
.item-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.item-meta {
  font-size: 12px;
  color: #64748b;
  margin-top: 4px;
}

.item-bottom {
  margin-top: 8px;
}

.item-price {
  font-weight: 700;
  color: #0f766e;
}

.photo-links {
  display: flex;
  gap: 6px;
}

.detail-footer {
  display: flex;
  gap: 10px;
  padding: 10px 16px 0;
  background: #ffffff;
  border-top: 1px solid #e2e8f0;
}

.foot-btn {
  flex: 1;
}

.aftersale-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 16px 0;
}

.dialog-pad {
  padding: 12px 16px;
}

.pad-h {
  padding: 0 16px 12px;
}

.sub-label {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin: 12px 0 6px;
}

.native-select {
  width: 100%;
  height: 40px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 0 10px;
  background: #ffffff;
  font-size: 14px;
}

.mt-10 {
  margin-top: 10px;
}

.add-search-bar {
  padding: 0 0 8px;
  background: transparent;
}

.add-cat-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  max-height: 168px;
  overflow-y: auto;
}

.add-cat-chip {
  border: 1.5px solid #cbd5e1;
  background: #ffffff;
  border-radius: 10px;
  padding: 9px 6px;
  font-size: 13px;
  color: #0f172a;
}

.add-cat-chip.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
  font-weight: 600;
}

.empty-search-tip {
  text-align: center;
  font-size: 12px;
  color: #94a3b8;
  padding: 12px 0;
}

.add-srv-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.add-srv-chip {
  border: 1.5px solid #cbd5e1;
  background: #ffffff;
  border-radius: 10px;
  padding: 8px 6px;
  font-size: 13px;
  color: #0f172a;
}

.add-srv-chip.active {
  border-color: #0f766e;
  background: #f0fdfa;
  color: #0f766e;
  font-weight: 600;
}

.add-srv-chip small {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: #64748b;
}
</style>
