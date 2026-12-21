<template>
  <el-card shadow="never" class="orders-card">
    <template #header>
      <div class="filter-row">
        <el-input
          v-model="query.keyword"
          placeholder="搜索订单号 / 手机号 / 顾客姓名"
          clearable
          style="width: 280px"
          @keyup.enter="loadOrders"
        />
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
        />
        <el-button type="primary" @click="loadOrders">查询</el-button>
      </div>
    </template>

    <el-table :data="rows" border stripe>
      <el-table-column prop="orderNo" label="订单号" width="145" />
      <el-table-column prop="customerName" label="顾客" width="110" />
      <el-table-column prop="customerPhone" label="手机号" width="130" />
      <el-table-column prop="totalCount" label="件数" width="70" />
      <el-table-column label="应收" width="110">
        <template #default="scope">{{ formatMoney(scope.row.payableAmount) }}</template>
      </el-table-column>
      <el-table-column label="实付" width="110">
        <template #default="scope">{{ formatMoney(scope.row.paidAmount) }}</template>
      </el-table-column>
      <el-table-column label="支付状态" width="100">
        <template #default="scope">
          <el-tag :type="scope.row.payStatus === 'paid' ? 'success' : 'warning'">
            {{ payStatusLabel(scope.row.payStatus) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="expectedPickupDate" label="预计取衣" width="120" />
      <el-table-column prop="createdAt" label="开单时间" width="175" />
      <el-table-column label="操作" width="230" fixed="right">
        <template #default="scope">
          <el-button size="small" type="primary" @click="openDetail(scope.row.id)">详情</el-button>
          <el-button size="small" @click="reprintReceipt(scope.row.id)">重打小票</el-button>
          <el-button size="small" @click="reprintLabels(scope.row.id)">重打标签</el-button>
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

    <el-drawer v-model="detailVisible" title="订单详情" size="640px">
      <div v-if="detail">
        <el-descriptions :column="2" border class="mb-16">
          <el-descriptions-item label="订单号">{{ detail.orderNo }}</el-descriptions-item>
          <el-descriptions-item label="开单时间">{{ detail.createdAt }}</el-descriptions-item>
          <el-descriptions-item label="顾客">{{ detail.customerName }}</el-descriptions-item>
          <el-descriptions-item label="手机号">{{ detail.customerPhone || '-' }}</el-descriptions-item>
          <el-descriptions-item label="应收金额">{{ formatMoney(detail.payableAmount) }}</el-descriptions-item>
          <el-descriptions-item label="已实付">{{ formatMoney(detail.paidAmount) }}</el-descriptions-item>
          <el-descriptions-item label="预计取衣">{{ detail.expectedPickupDate }}</el-descriptions-item>
          <el-descriptions-item label="收银员">{{ detail.staffName }}</el-descriptions-item>
        </el-descriptions>

        <div class="mb-12">
          <el-button type="primary" plain @click="reprintReceipt(detail.id)">重打顾客小票</el-button>
          <el-button plain @click="reprintLabels(detail.id)">重打全部衣物标签</el-button>
        </div>

        <el-table :data="detail.items" border stripe>
          <el-table-column prop="itemNo" label="衣物编号" width="150" />
          <el-table-column prop="categoryName" label="品类" width="110" />
          <el-table-column prop="serviceTypeName" label="服务" width="80" />
          <el-table-column prop="color" label="颜色" width="75" />
          <el-table-column label="实付" width="95">
            <template #default="scope">{{ formatMoney(scope.row.finalAmount) }}</template>
          </el-table-column>
          <el-table-column prop="status" label="状态" width="95" />
        </el-table>
      </div>
    </el-drawer>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { orderApi, printerApi } from '@renderer/api';
import { formatMoney } from '@shared/money';
import type { OrderDetailVO, OrderSummaryVO } from '@shared/order';

const query = reactive({
  keyword: '',
  page: 1,
  pageSize: 20
});
const dateRange = ref<[string, string] | null>(null);
const rows = ref<OrderSummaryVO[]>([]);
const total = ref(0);

const detailVisible = ref(false);
const detail = ref<OrderDetailVO | null>(null);

function payStatusLabel(status: string): string {
  const map: Record<string, string> = {
    unpaid: '未付款',
    partial: '部分付',
    paid: '已付清',
    refunded: '已退款'
  };
  return map[status] ?? status;
}

async function loadOrders(): Promise<void> {
  const res = await orderApi.list({
    keyword: query.keyword,
    startDate: dateRange.value?.[0],
    endDate: dateRange.value?.[1],
    page: query.page,
    pageSize: query.pageSize
  });
  rows.value = res.items;
  total.value = res.total;
}

async function openDetail(id: number): Promise<void> {
  detail.value = await orderApi.detail({ id });
  detailVisible.value = true;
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
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}
.pager {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
}
.mb-16 {
  margin-bottom: 16px;
}
.mb-12 {
  margin-bottom: 12px;
}
</style>
