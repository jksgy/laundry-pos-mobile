<template>
  <el-card shadow="never" class="logs-card">
    <template #header>
      <div class="filter-row">
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          style="width: 240px"
        />
        <el-select v-model="query.staffId" placeholder="全部员工" clearable style="width: 130px">
          <el-option v-for="s in staffList" :key="s.id" :label="s.name" :value="s.id" />
        </el-select>
        <el-input
          v-model="query.action"
          placeholder="操作类型（如 ORDER_VOID）"
          clearable
          style="width: 190px"
        />
        <el-input
          v-model="query.targetId"
          placeholder="目标单号 / ID"
          clearable
          style="width: 170px"
        />
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>
    </template>

    <el-table v-loading="loading" :data="rows" border stripe row-key="id">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="diff-grid">
            <div class="diff-box">
              <div class="diff-title">修改前快照 (Before)</div>
              <pre>{{ formatJson(row.beforeJson) }}</pre>
            </div>
            <div class="diff-box">
              <div class="diff-title">修改后快照 (After)</div>
              <pre>{{ formatJson(row.afterJson) }}</pre>
            </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column prop="createdAt" label="操作时间" width="165" />
      <el-table-column prop="action" label="操作类型" width="180" />
      <el-table-column prop="staffName" label="操作人" width="100" />
      <el-table-column label="授权人" width="100">
        <template #default="{ row }">{{ row.authorizerName || '-' }}</template>
      </el-table-column>
      <el-table-column prop="targetId" label="目标单号/ID" width="145" />
      <el-table-column prop="remark" label="说明" />
    </el-table>

    <div class="pager">
      <el-pagination
        v-model:current-page="query.page"
        :page-size="query.pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="loadLogs"
      />
    </div>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { logApi, staffApi } from '@renderer/api';
import type { OperationLogQuery, OperationLogVO, StaffVO } from '@shared/ipc';

const loading = ref(false);
const rows = ref<OperationLogVO[]>([]);
const total = ref(0);
const staffList = ref<StaffVO[]>([]);
const dateRange = ref<[string, string] | null>(null);

const query = reactive<OperationLogQuery>({
  staffId: undefined,
  action: '',
  targetId: '',
  page: 1,
  pageSize: 20
});

function formatJson(raw: string | null): string {
  if (!raw) return '（无）';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

async function loadLogs(): Promise<void> {
  loading.value = true;
  try {
    const res = await logApi.query({
      ...query,
      action: query.action?.trim() || undefined,
      targetId: query.targetId?.trim() || undefined,
      startDate: dateRange.value?.[0],
      endDate: dateRange.value?.[1]
    });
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
  void loadLogs();
}

function resetQuery(): void {
  query.staffId = undefined;
  query.action = '';
  query.targetId = '';
  dateRange.value = null;
  query.page = 1;
  void loadLogs();
}

onMounted(async () => {
  const list = await staffApi.list(true, { silent: true }).catch(() => []);
  if (list) staffList.value = list;
  await loadLogs();
});
</script>

<style scoped>
.logs-card {
  border-radius: 12px;
}
.filter-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.pager {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
}
.diff-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  padding: 10px 16px;
}
.diff-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px;
}
.diff-title {
  font-weight: 600;
  font-size: 13px;
  margin-bottom: 6px;
}
.diff-box pre {
  margin: 0;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
