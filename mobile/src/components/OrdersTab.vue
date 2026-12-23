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
            <van-cell v-if="detail.remark" title="整单备注" :value="detail.remark" />
          </van-cell-group>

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
              <div v-if="item.photos.length > 0" class="photo-links">
                <van-button
                  v-for="(p, idx) in item.photos"
                  :key="p"
                  size="mini"
                  type="primary"
                  plain
                  @click="previewPhoto(p)"
                >
                  查看照片{{ idx + 1 }}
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
            :loading="printingReceipt"
            @click="printReceipt"
          >
            电脑打印小票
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
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { showFailToast, showImagePreview, showSuccessToast } from 'vant';
import { IPC_CHANNELS, type PageResult } from '@shared/ipc';
import type {
  ItemStatus,
  OrderDetailVO,
  OrderQuery,
  OrderStatus,
  OrderSummaryVO,
  PayMethod,
  PayStatus
} from '@shared/order';
import { fenToYuan } from '@shared/money';
import { mobileApi } from '@/api/client';

const keyword = ref('');
const statusFilter = ref<'all' | 'in_progress' | 'unpaid' | 'completed'>('all');
const refreshing = ref(false);
const loading = ref(false);
const page = ref(1);
const total = ref(0);
const orders = ref<OrderSummaryVO[]>([]);

const detailVisible = ref(false);
const detail = ref<OrderDetailVO | null>(null);
const printingReceipt = ref(false);
const printingLabels = ref(false);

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
</style>
