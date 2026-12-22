<template>
  <div class="expenses-page">
    <!-- 汇总卡片 -->
    <div class="summary-row">
      <el-card shadow="never" class="summary-card">
        <div class="label">当前筛选支出合计</div>
        <div class="val">{{ formatMoney(data?.totalAmountFen ?? 0) }}</div>
      </el-card>
      <el-card
        v-for="cat in (data?.byCategory ?? []).slice(0, 4)"
        :key="cat.category"
        shadow="never"
        class="summary-card"
      >
        <div class="label">{{ cat.category }}（{{ cat.count }}笔）</div>
        <div class="val sub">{{ formatMoney(cat.amountFen) }}</div>
      </el-card>
    </div>

    <el-card shadow="never" class="table-card">
      <template #header>
        <div class="toolbar">
          <div class="filters">
            <el-select v-model="query.category" placeholder="全部分类" clearable style="width: 140px">
              <el-option v-for="c in expenseCategories" :key="c" :label="c" :value="c" />
            </el-select>
            <el-select v-model="query.payMethod" placeholder="支付方式" clearable style="width: 120px">
              <el-option label="现金" value="cash" />
              <el-option label="微信" value="wechat" />
              <el-option label="支付宝" value="alipay" />
              <el-option label="银行卡" value="bank" />
            </el-select>
            <el-date-picker
              v-model="dateRange"
              type="daterange"
              value-format="YYYY-MM-DD"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              style="width: 240px"
            />
            <el-button type="primary" @click="handleSearch">查询</el-button>
          </div>
          <el-button type="primary" @click="openCreateDialog">+ 登记支出</el-button>
        </div>
      </template>

      <el-table v-loading="loading" :data="data?.items ?? []" border stripe>
        <el-table-column prop="occurredAt" label="发生时间" width="165" />
        <el-table-column prop="category" label="分类" width="120" />
        <el-table-column label="金额" width="110" align="right">
          <template #default="{ row }">
            <strong class="amount-out">-{{ formatMoney(row.amount) }}</strong>
          </template>
        </el-table-column>
        <el-table-column label="支付方式" width="100">
          <template #default="{ row }">{{ payMethodLabel(row.payMethod) }}</template>
        </el-table-column>
        <el-table-column prop="staffName" label="登记人" width="100" />
        <el-table-column prop="remark" label="备注说明" />
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="query.page"
          :page-size="query.pageSize"
          :total="data?.total ?? 0"
          layout="total, prev, pager, next"
          @current-change="loadList"
        />
      </div>
    </el-card>

    <!-- 登记支出弹窗 -->
    <el-dialog v-model="createVisible" title="登记门店支出" width="460px">
      <el-form label-width="95px">
        <el-form-item label="支出分类" required>
          <el-select v-model="form.category" filterable allow-create style="width: 100%">
            <el-option v-for="c in expenseCategories" :key="c" :label="c" :value="c" />
          </el-select>
        </el-form-item>
        <el-form-item label="支出金额(元)" required>
          <el-input-number v-model="form.amountYuan" :min="0.01" :precision="2" />
        </el-form-item>
        <el-form-item label="支付方式" required>
          <el-radio-group v-model="form.payMethod">
            <el-radio-button value="cash">现金(计入当班)</el-radio-button>
            <el-radio-button value="wechat">微信</el-radio-button>
            <el-radio-button value="alipay">支付宝</el-radio-button>
            <el-radio-button value="bank">银行卡</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="发生日期">
          <el-date-picker
            v-model="form.occurredAt"
            type="date"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" placeholder="如：购买洗衣液/衣架" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">确认登记</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import dayjs from 'dayjs';
import { ElMessage } from 'element-plus';
import { catalogApi, expenseApi } from '@renderer/api';
import { formatMoney, yuanToFen } from '@shared/money';
import type { ExpenseListResultVO, ExpenseQuery } from '@shared/finance';

const loading = ref(false);
const submitting = ref(false);
const data = ref<ExpenseListResultVO | null>(null);
const dateRange = ref<[string, string] | null>(null);
const expenseCategories = ref<string[]>([
  '洗涤耗材',
  '水电燃气',
  '房租物业',
  '设备维修',
  '包装袋衣架',
  '赔付支出',
  '员工餐费',
  '其他杂费'
]);

const query = reactive<ExpenseQuery>({
  category: undefined,
  payMethod: undefined,
  page: 1,
  pageSize: 20
});

const createVisible = ref(false);
const form = reactive({
  category: '洗涤耗材',
  amountYuan: 0,
  payMethod: 'cash' as 'cash' | 'wechat' | 'alipay' | 'bank',
  occurredAt: dayjs().format('YYYY-MM-DD'),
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

async function loadList(): Promise<void> {
  loading.value = true;
  try {
    data.value = await expenseApi.list({
      ...query,
      startDate: dateRange.value?.[0],
      endDate: dateRange.value?.[1]
    });
  } finally {
    loading.value = false;
  }
}

function handleSearch(): void {
  query.page = 1;
  void loadList();
}

function openCreateDialog(): void {
  form.category = expenseCategories.value[0] || '其他杂费';
  form.amountYuan = 0;
  form.payMethod = 'cash';
  form.occurredAt = dayjs().format('YYYY-MM-DD');
  form.remark = '';
  createVisible.value = true;
}

async function submitCreate(): Promise<void> {
  if (form.amountYuan <= 0) {
    ElMessage.warning('请输入大于 0 的支出金额');
    return;
  }
  submitting.value = true;
  try {
    const res = await expenseApi.create({
      category: form.category,
      amount: yuanToFen(form.amountYuan),
      payMethod: form.payMethod,
      occurredAt: form.occurredAt,
      remark: form.remark
    });
    if (res) {
      ElMessage.success('支出登记成功');
      createVisible.value = false;
      await loadList();
    }
  } finally {
    submitting.value = false;
  }
}

onMounted(async () => {
  const full = await catalogApi.getFull(false, { silent: true }).catch(() => null);
  if (full) {
    const dictCats = full.dicts.filter((d) => d.type === 'expense_category').map((d) => d.name);
    if (dictCats.length > 0) {
      expenseCategories.value = Array.from(new Set([...dictCats, '赔付支出']));
    }
  }
  await loadList();
});
</script>

<style scoped>
.expenses-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.summary-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.summary-card,
.table-card {
  border-radius: 12px;
}
.label {
  font-size: 13px;
  color: #64748b;
}
.val {
  margin-top: 6px;
  font-size: 24px;
  font-weight: 700;
  color: #dc2626;
}
.val.sub {
  font-size: 20px;
  color: #0f172a;
}
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.filters {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.amount-out {
  color: #dc2626;
}
.pager {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
}
</style>
