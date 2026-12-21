<template>
  <div class="items-page">
    <el-tabs v-model="activeTab" type="border-card" @tab-change="onTabChange">
      <!-- Tab 1: 衣物列表 -->
      <el-tab-pane label="衣物列表" name="list">
        <div class="filter-bar">
          <el-input
            v-model="query.keyword"
            placeholder="衣物号 / 订单号 / 顾客 / 手机号 / 格架号"
            clearable
            style="width: 260px"
            @keyup.enter="handleSearch"
          />
          <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 130px">
            <el-option
              v-for="(label, key) in ITEM_STATUS_LABELS"
              :key="key"
              :label="label"
              :value="key"
            />
          </el-select>
          <el-select v-model="query.overdueDays" placeholder="超期未取" clearable style="width: 150px">
            <el-option label="超期 ≥ 7 天" :value="7" />
            <el-option label="超期 ≥ 30 天" :value="30" />
            <el-option label="超期 ≥ 90 天" :value="90" />
          </el-select>
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="resetQuery">重置</el-button>
        </div>

        <el-table v-loading="loading" :data="itemList" border stripe @row-click="openDetailByRow">
          <el-table-column prop="itemNo" label="衣物编号" width="150" />
          <el-table-column label="顾客" width="160">
            <template #default="{ row }">
              {{ row.customerName }}
              <div class="sub-text">{{ row.customerPhone }}</div>
            </template>
          </el-table-column>
          <el-table-column label="品类 / 服务" min-width="150">
            <template #default="{ row }">
              <el-tag v-if="row.isUrgent" type="danger" size="small" class="mr-4">急</el-tag>
              {{ row.categoryName }} · {{ row.serviceTypeName }}
              <span v-if="row.color" class="sub-text">（{{ row.color }}）</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="statusTagType(row.status)" size="small">
                {{ ITEM_STATUS_LABELS[row.status as ItemStatus] }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="格架号" width="100">
            <template #default="{ row }">
              <strong v-if="row.rackNo" class="rack-badge">{{ row.rackNo }}</strong>
              <span v-else class="sub-text">-</span>
            </template>
          </el-table-column>
          <el-table-column label="在店/待取天数" width="125">
            <template #default="{ row }">
              在店 {{ row.daysInShop }} 天
              <div v-if="row.status === 'DONE'" class="sub-text">
                洗完 {{ row.daysSinceDone }} 天
              </div>
            </template>
          </el-table-column>
          <el-table-column label="快捷流转" width="180" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="row.status === 'RECEIVED'"
                size="small"
                type="primary"
                plain
                @click.stop="quickTransition(row.id, 'WASHING')"
              >
                设为清洗中
              </el-button>
              <el-button
                v-if="row.status === 'WASHING' || row.status === 'REWASH'"
                size="small"
                type="success"
                plain
                @click.stop="quickTransition(row.id, 'DONE')"
              >
                完成上架
              </el-button>
              <el-button size="small" @click.stop="openDetail(row.id)">详情</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination-row">
          <el-pagination
            v-model:current-page="query.page"
            v-model:page-size="query.pageSize"
            :total="total"
            layout="total, prev, pager, next"
            @current-change="loadItems"
          />
        </div>
      </el-tab-pane>

      <!-- Tab 2: 批量扫码流转 -->
      <el-tab-pane label="批量扫码流转" name="scan">
        <div class="scan-panel">
          <div class="scan-controls">
            <span>目标状态：</span>
            <el-radio-group v-model="scanTargetStatus" size="large">
              <el-radio-button value="WASHING">清洗中</el-radio-button>
              <el-radio-button value="DONE">已完成（自动分配格架）</el-radio-button>
            </el-radio-group>

            <el-input
              v-model="manualScanNo"
              placeholder="扫描衣物条码或手动输入衣物号回车（如 2612210001-01）"
              size="large"
              style="width: 380px"
              clearable
              @keyup.enter="handleManualScan"
            >
              <template #append>
                <el-button type="primary" @click="handleManualScan">确认</el-button>
              </template>
            </el-input>
          </div>

          <!-- 大字格架播报卡片 -->
          <div
            v-if="lastScanResult"
            class="scan-hero"
            :class="lastScanResult.ok ? 'hero-ok' : 'hero-err'"
          >
            <div class="hero-main">
              <div class="hero-status">
                {{ lastScanResult.ok ? '处理成功' : '状态拦截' }} · {{ lastScanResult.itemNo }}
              </div>
              <div class="hero-msg">{{ lastScanResult.message }}</div>
              <div v-if="lastScanResult.categoryName" class="hero-sub">
                {{ lastScanResult.categoryName }} ｜ 顾客：{{ lastScanResult.customerName }}
              </div>
            </div>
            <div v-if="lastScanResult.ok && lastScanResult.rackNo" class="hero-rack-box">
              <div class="hero-rack-label">分配格架</div>
              <div class="hero-rack-no">{{ lastScanResult.rackNo }}</div>
              <el-button size="small" plain @click="openChangeRackDialog(lastScanResult.itemId, lastScanResult.rackNo)">
                手动换格
              </el-button>
            </div>
          </div>

          <el-table :data="scanLogs" border size="small" class="mt-16" max-height="360">
            <el-table-column prop="itemNo" label="衣物编号" width="160" />
            <el-table-column prop="categoryName" label="品类" width="120" />
            <el-table-column prop="customerName" label="顾客" width="110" />
            <el-table-column label="结果" width="90">
              <template #default="{ row }">
                <el-tag :type="row.ok ? 'success' : 'danger'" size="small">
                  {{ row.ok ? '成功' : '失败' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="rackNo" label="格架" width="100" />
            <el-table-column prop="message" label="说明" />
          </el-table>
        </div>
      </el-tab-pane>

      <!-- Tab 3: 格架总览 -->
      <el-tab-pane label="格架总览" name="racks">
        <div class="rack-summary">
          <span>总格架：<strong>{{ racks.length }}</strong></span>
          <span>空闲：<strong class="text-green">{{ freeRackCount }}</strong></span>
          <span>已占用：<strong class="text-blue">{{ occupiedRackCount }}</strong></span>
          <el-button size="small" @click="loadRacks">刷新</el-button>
        </div>

        <div v-for="(group, rowCode) in groupedRacks" :key="rowCode" class="rack-row-section">
          <div class="rack-row-title">{{ rowCode }} 排</div>
          <div class="rack-grid">
            <button
              v-for="r in group"
              :key="r.id"
              type="button"
              class="rack-cell"
              :class="`rack-${r.status}`"
              @click="onRackClick(r)"
            >
              <div class="rack-no">{{ r.rackNo }}</div>
              <div v-if="r.status === 'occupied'" class="rack-info">
                <div>{{ r.customerName }}</div>
                <div class="rack-cat">{{ r.categoryName }}</div>
              </div>
              <div v-else class="rack-free-text">空闲</div>
            </button>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 衣物详情抽屉 -->
    <el-drawer v-model="detailVisible" title="衣物全生命周期详情" size="560px">
      <div v-if="currentDetail" class="detail-body">
        <div class="detail-top">
          <div>
            <h3>
              {{ currentDetail.itemNo }}
              <el-tag :type="statusTagType(currentDetail.status)">
                {{ ITEM_STATUS_LABELS[currentDetail.status] }}
              </el-tag>
            </h3>
            <div class="sub-text">
              订单号：{{ currentDetail.orderNo }} ｜ 顾客：{{ currentDetail.customerName }}（{{ currentDetail.customerPhone }}）
            </div>
          </div>
          <div v-if="currentDetail.rackNo" class="rack-big">{{ currentDetail.rackNo }}</div>
        </div>

        <el-descriptions :column="2" border size="small" class="mt-12">
          <el-descriptions-item label="品类服务">
            {{ currentDetail.categoryName }} · {{ currentDetail.serviceTypeName }}
          </el-descriptions-item>
          <el-descriptions-item label="颜色 / 品牌">
            {{ currentDetail.color || '-' }} / {{ currentDetail.brand || '-' }}
          </el-descriptions-item>
          <el-descriptions-item label="预计取衣">{{ currentDetail.expectedPickupDate }}</el-descriptions-item>
          <el-descriptions-item label="洗完时间">{{ currentDetail.doneAt || '-' }}</el-descriptions-item>
          <el-descriptions-item label="瑕疵记录" :span="2">
            {{ currentDetail.defects.length > 0 ? currentDetail.defects.join('、') : '无' }}
          </el-descriptions-item>
          <el-descriptions-item label="随衣附件" :span="2">
            {{
              currentDetail.accessories.length > 0
                ? currentDetail.accessories.map((a) => `${a.name}×${a.qty}`).join('、')
                : '无'
            }}
          </el-descriptions-item>
        </el-descriptions>

        <div class="detail-actions mt-12">
          <el-button
            v-if="currentDetail.status === 'DONE' || currentDetail.status === 'PICKED'"
            type="warning"
            plain
            @click="openRewashDialog"
          >
            免费返洗登记
          </el-button>
          <el-button
            v-if="currentDetail.status !== 'VOIDED'"
            type="danger"
            plain
            @click="openExceptionDialog"
          >
            登记异常 / 赔付
          </el-button>
          <el-button
            v-if="currentDetail.status === 'DONE'"
            plain
            @click="openChangeRackDialog(currentDetail.id, currentDetail.rackNo || '')"
          >
            更换格架
          </el-button>
        </div>

        <div v-if="detailPhotoUrls.length > 0" class="mt-16">
          <div class="section-label">衣物拍照举证</div>
          <div class="photo-grid">
            <el-image
              v-for="(src, idx) in detailPhotoUrls"
              :key="idx"
              :src="src"
              :preview-src-list="detailPhotoUrls"
              fit="cover"
              class="photo-thumb"
            />
          </div>
        </div>

        <div class="mt-16">
          <div class="section-label">状态流转时间线</div>
          <el-timeline class="mt-8">
            <el-timeline-item
              v-for="log in currentDetail.logs"
              :key="log.id"
              :timestamp="`${log.createdAt} · ${log.staffName}`"
            >
              <strong>{{ ITEM_STATUS_LABELS[log.toStatus] }}</strong>
              <div class="sub-text">{{ log.remark }}</div>
            </el-timeline-item>
          </el-timeline>
        </div>
      </div>
    </el-drawer>

    <!-- 返洗登记弹窗 -->
    <el-dialog v-model="rewashVisible" title="免费返洗登记" width="440px">
      <el-form label-width="90px">
        <el-form-item label="返洗原因" required>
          <el-input v-model="rewashReason" placeholder="如：袖口污渍未洗净、有折痕" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rewashVisible = false">取消</el-button>
        <el-button type="primary" @click="submitRewash">确认返洗</el-button>
      </template>
    </el-dialog>

    <!-- 异常登记与赔付弹窗 -->
    <el-dialog v-model="exceptionVisible" title="异常衣物登记与赔付" width="500px">
      <el-form label-width="100px">
        <el-form-item label="异常类型" required>
          <el-radio-group v-model="exceptionForm.exceptionType">
            <el-radio value="damaged">衣物损坏</el-radio>
            <el-radio value="lost">衣物丢失</el-radio>
            <el-radio value="unwashable">无法清洗</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="异常说明" required>
          <el-input v-model="exceptionForm.description" type="textarea" :rows="2" placeholder="请详细描述原因" />
        </el-form-item>
        <el-form-item label="赔付金额(元)">
          <el-input-number v-model="exceptionForm.compensationYuan" :min="0" :precision="2" />
          <span class="sub-text ml-8">大于 0 将自动记入支出表</span>
        </el-form-item>
        <el-form-item v-if="exceptionForm.compensationYuan > 0" label="赔付方式">
          <el-radio-group v-model="exceptionForm.payMethod">
            <el-radio-button value="cash">现金</el-radio-button>
            <el-radio-button value="wechat">微信</el-radio-button>
            <el-radio-button value="alipay">支付宝</el-radio-button>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="exceptionVisible = false">取消</el-button>
        <el-button type="danger" @click="submitException()">确认登记</el-button>
      </template>
    </el-dialog>

    <!-- 手动更换格架弹窗 -->
    <el-dialog v-model="rackDialogVisible" title="更换格架" width="380px">
      <el-input v-model="newRackNo" placeholder="输入空闲格架号，如 A-005" />
      <template #footer>
        <el-button @click="rackDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmChangeRack">确认更换</el-button>
      </template>
    </el-dialog>

    <AuthorizeDialog
      v-model="authDialogVisible"
      :permission="PERMISSIONS.ORDER_VOID"
      @authorized="onExceptionAuthorized"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage } from 'element-plus';
import { itemApi, photoApi, rackApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { playTone } from '@renderer/composables/useSound';
import AuthorizeDialog from '@renderer/components/AuthorizeDialog.vue';
import { ITEM_STATUS_LABELS } from '@shared/itemStateMachine';
import { yuanToFen } from '@shared/money';
import { PERMISSIONS } from '@shared/permissions';
import type { AuthorizeResultVO } from '@shared/ipc';
import type { ItemStatus } from '@shared/order';
import type {
  ExceptionType,
  ItemDetailVO,
  ItemListQuery,
  ItemListVO,
  RackVO,
  TransitionResultItem
} from '@shared/ops';

const route = useRoute();
const authStore = useAuthStore();
const canVoid = computed(() => authStore.can(PERMISSIONS.ORDER_VOID));

const activeTab = ref<'list' | 'scan' | 'racks'>('list');
const loading = ref(false);
const itemList = ref<ItemListVO[]>([]);
const total = ref(0);
const query = reactive<ItemListQuery>({
  page: 1,
  pageSize: 20,
  keyword: '',
  status: undefined,
  overdueDays: undefined
});

// 批量扫码流转
const scanTargetStatus = ref<'WASHING' | 'DONE'>('WASHING');
const manualScanNo = ref('');
const lastScanResult = ref<TransitionResultItem | null>(null);
const scanLogs = ref<TransitionResultItem[]>([]);

// 格架总览
const racks = ref<RackVO[]>([]);
const freeRackCount = computed(() => racks.value.filter((r) => r.status === 'free').length);
const occupiedRackCount = computed(() => racks.value.filter((r) => r.status === 'occupied').length);
const groupedRacks = computed(() => {
  const map: Record<string, RackVO[]> = {};
  for (const r of racks.value) {
    if (!map[r.rowCode]) map[r.rowCode] = [];
    map[r.rowCode].push(r);
  }
  return map;
});

// 详情抽屉
const detailVisible = ref(false);
const currentDetail = ref<ItemDetailVO | null>(null);
const detailPhotoUrls = ref<string[]>([]);

// 返洗 & 异常 & 换格
const rewashVisible = ref(false);
const rewashReason = ref('');
const exceptionVisible = ref(false);
const exceptionForm = reactive({
  exceptionType: 'damaged' as ExceptionType,
  description: '',
  compensationYuan: 0,
  payMethod: 'cash' as 'cash' | 'wechat' | 'alipay' | 'bank'
});
const authDialogVisible = ref(false);

const rackDialogVisible = ref(false);
const rackTargetItemId = ref<number | null>(null);
const newRackNo = ref('');

function statusTagType(status: string): 'primary' | 'success' | 'warning' | 'danger' | 'info' {
  const map: Record<string, 'primary' | 'success' | 'warning' | 'danger' | 'info'> = {
    RECEIVED: 'info',
    WASHING: 'primary',
    DONE: 'success',
    PICKED: 'info',
    REWASH: 'warning',
    EXCEPTION: 'danger',
    VOIDED: 'info'
  };
  return map[status] ?? 'info';
}

async function loadItems(): Promise<void> {
  loading.value = true;
  try {
    const res = await itemApi.list(query);
    if (res) {
      itemList.value = res.items;
      total.value = res.total;
    }
  } finally {
    loading.value = false;
  }
}

async function loadRacks(): Promise<void> {
  const list = await rackApi.list();
  if (list) racks.value = list;
}

function handleSearch(): void {
  query.page = 1;
  void loadItems();
}

function resetQuery(): void {
  query.keyword = '';
  query.status = undefined;
  query.overdueDays = undefined;
  query.page = 1;
  void loadItems();
}

function onTabChange(name: string | number): void {
  if (name === 'racks') void loadRacks();
  if (name === 'list') void loadItems();
}

async function quickTransition(itemId: number, toStatus: ItemStatus): Promise<void> {
  const res = await itemApi.transition({ itemIds: [itemId], toStatus });
  const first = res?.[0];
  if (first?.ok) {
    playTone('success');
    ElMessage.success(first.message);
    await loadItems();
  } else if (first) {
    playTone('error');
    ElMessage.error(first.message);
  }
}

async function processScanCode(code: string): Promise<void> {
  const clean = code.trim();
  if (!clean) return;
  const res = await itemApi.transition({
    itemNos: [clean],
    toStatus: scanTargetStatus.value
  });
  const first = res?.[0];
  if (!first) return;
  lastScanResult.value = first;
  scanLogs.value.unshift(first);
  if (first.ok) {
    playTone('success');
  } else {
    playTone('error');
  }
}

function handleManualScan(): void {
  const code = manualScanNo.value.trim();
  if (!code) return;
  manualScanNo.value = '';
  void processScanCode(code);
}

async function openDetail(id?: number, itemNo?: string): Promise<void> {
  const detail = await itemApi.detail({ id, itemNo });
  if (!detail) return;
  currentDetail.value = detail;
  detailPhotoUrls.value = [];
  detailVisible.value = true;

  for (const rel of detail.photos) {
    const p = await photoApi.readBase64(rel, { silent: true });
    if (p?.dataUrl) detailPhotoUrls.value.push(p.dataUrl);
  }
}

function openDetailByRow(row: ItemListVO): void {
  void openDetail(row.id);
}

function onRackClick(r: RackVO): void {
  if (r.status === 'occupied' && r.orderItemId) {
    void openDetail(r.orderItemId);
  }
}

function openChangeRackDialog(itemId: number, currentRack: string): void {
  rackTargetItemId.value = itemId;
  newRackNo.value = currentRack;
  rackDialogVisible.value = true;
}

async function confirmChangeRack(): Promise<void> {
  if (!rackTargetItemId.value || !newRackNo.value.trim()) return;
  const updated = await itemApi.assignRack(rackTargetItemId.value, newRackNo.value);
  if (updated) {
    ElMessage.success(`已更换格架为 ${updated.rackNo}`);
    rackDialogVisible.value = false;
    if (currentDetail.value?.id === updated.id) currentDetail.value = updated;
    if (lastScanResult.value?.itemId === updated.id) {
      lastScanResult.value = { ...lastScanResult.value, rackNo: updated.rackNo };
    }
    await loadItems();
    await loadRacks();
  }
}

function openRewashDialog(): void {
  rewashReason.value = '';
  rewashVisible.value = true;
}

async function submitRewash(): Promise<void> {
  if (!currentDetail.value || !rewashReason.value.trim()) {
    ElMessage.warning('请填写返洗原因');
    return;
  }
  const updated = await itemApi.rewash({
    itemId: currentDetail.value.id,
    reason: rewashReason.value
  });
  if (updated) {
    ElMessage.success('已登记免费返洗');
    rewashVisible.value = false;
    currentDetail.value = updated;
    await loadItems();
  }
}

function openExceptionDialog(): void {
  exceptionForm.exceptionType = 'damaged';
  exceptionForm.description = '';
  exceptionForm.compensationYuan = 0;
  exceptionForm.payMethod = 'cash';
  exceptionVisible.value = true;
}

async function submitException(authToken?: string): Promise<void> {
  if (!currentDetail.value) return;
  if (!exceptionForm.description.trim()) {
    ElMessage.warning('请填写异常说明');
    return;
  }
  if (!canVoid.value && !authToken) {
    authDialogVisible.value = true;
    return;
  }
  const updated = await itemApi.registerException({
    itemId: currentDetail.value.id,
    exceptionType: exceptionForm.exceptionType,
    description: exceptionForm.description,
    compensationFen: yuanToFen(exceptionForm.compensationYuan),
    payMethod: exceptionForm.payMethod,
    authToken
  });
  if (updated) {
    ElMessage.success('异常已登记');
    exceptionVisible.value = false;
    currentDetail.value = updated;
    await loadItems();
  }
}

function onExceptionAuthorized(res: AuthorizeResultVO): void {
  void submitException(res.authToken);
}

// 监听路由 query（全局扫码跳入或首页超期卡片跳入）
watch(
  () => route.query,
  (q) => {
    if (typeof q.scanCode === 'string' && q.scanCode) {
      if (activeTab.value === 'scan') {
        void processScanCode(q.scanCode);
      } else {
        void openDetail(undefined, q.scanCode);
      }
    } else if (typeof q.itemNo === 'string' && q.itemNo) {
      void openDetail(undefined, q.itemNo);
    } else if (q.overdueDays) {
      activeTab.value = 'list';
      query.overdueDays = Number(q.overdueDays);
      query.status = 'DONE';
      void loadItems();
    }
  },
  { immediate: true }
);

onMounted(() => {
  void loadItems();
  void loadRacks();
});
</script>

<style scoped>
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}
.sub-text {
  font-size: 12px;
  color: #64748b;
}
.mr-4 {
  margin-right: 4px;
}
.ml-8 {
  margin-left: 8px;
}
.mt-8 {
  margin-top: 8px;
}
.mt-12 {
  margin-top: 12px;
}
.mt-16 {
  margin-top: 16px;
}
.rack-badge {
  color: var(--color-primary);
  font-family: monospace;
}
.pagination-row {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
}
.scan-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.scan-hero {
  margin-top: 16px;
  padding: 18px 22px;
  border-radius: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.hero-ok {
  background: #f0fdf4;
  border: 2px solid #22c55e;
}
.hero-err {
  background: #fef2f2;
  border: 2px solid #ef4444;
}
.hero-status {
  font-size: 18px;
  font-weight: 700;
}
.hero-msg {
  font-size: 16px;
  margin-top: 6px;
}
.hero-sub {
  font-size: 13px;
  color: #475569;
  margin-top: 4px;
}
.hero-rack-box {
  text-align: center;
  background: #ffffff;
  border-radius: 10px;
  padding: 10px 22px;
  border: 1px solid #bbf7d0;
}
.hero-rack-label {
  font-size: 12px;
  color: #64748b;
}
.hero-rack-no {
  font-size: 34px;
  font-weight: 800;
  color: #15803d;
  font-family: monospace;
  margin: 2px 0 6px;
}
.rack-summary {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-bottom: 14px;
  font-size: 15px;
}
.text-green {
  color: #16a34a;
}
.text-blue {
  color: #0284c7;
}
.rack-row-section {
  margin-bottom: 18px;
}
.rack-row-title {
  font-weight: 700;
  margin-bottom: 8px;
  font-size: 16px;
}
.rack-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
  gap: 8px;
}
.rack-cell {
  min-height: 68px;
  border-radius: 8px;
  padding: 8px;
  text-align: left;
  cursor: pointer;
  border: 1px solid #cbd5e1;
  background: #ffffff;
}
.rack-free {
  background: #f0fdf4;
  border-color: #86efac;
}
.rack-occupied {
  background: #eff6ff;
  border-color: #3b82f6;
}
.rack-no {
  font-family: monospace;
  font-weight: 700;
  font-size: 14px;
}
.rack-info {
  margin-top: 4px;
  font-size: 12px;
  color: #1e3a8a;
}
.rack-cat {
  color: #64748b;
}
.rack-free-text {
  margin-top: 6px;
  font-size: 12px;
  color: #16a34a;
}
.detail-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.detail-top h3 {
  margin: 0 0 4px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.rack-big {
  font-size: 26px;
  font-weight: 800;
  font-family: monospace;
  color: var(--color-primary);
  background: var(--color-primary-soft);
  padding: 6px 14px;
  border-radius: 8px;
}
.detail-actions {
  display: flex;
  gap: 10px;
}
.section-label {
  font-weight: 600;
  font-size: 15px;
}
.photo-grid {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.photo-thumb {
  width: 96px;
  height: 96px;
  border-radius: 8px;
}
</style>
