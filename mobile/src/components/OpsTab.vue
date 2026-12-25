<template>
  <div class="ops-page">
    <!-- 顶部模式切换：洗护流转 / 扫码取衣 -->
    <div class="mode-bar">
      <button
        type="button"
        class="mode-btn"
        :class="{ active: mode === 'wash' }"
        @click="mode = 'wash'"
      >
        洗护上架 / 找衣
      </button>
      <button
        type="button"
        class="mode-btn"
        :class="{ active: mode === 'pickup' }"
        @click="mode = 'pickup'"
      >
        扫码 / 手机取衣
      </button>
    </div>

    <!-- ==================== 模式 1：洗护流转与挂架 ==================== -->
    <template v-if="mode === 'wash'">
      <div class="ops-quick-bar">
        <van-button
          type="primary"
          size="small"
          round
          icon="scan"
          class="ops-quick-btn"
          @click="batchScanVisible = true"
        >
          批量连扫上架/开工
        </van-button>
        <van-button
          type="primary"
          plain
          size="small"
          round
          icon="apps-o"
          class="ops-quick-btn"
          @click="rackBoardVisible = true"
        >
          格架全景视图
        </van-button>
      </div>

      <div class="search-row">
        <van-search
          v-model="itemKeyword"
          placeholder="搜衣物编号 / 订单号 / 顾客 / 架位"
          class="flex-1"
          @search="reloadItems"
          @clear="reloadItems"
        />
        <van-button type="primary" icon="scan" size="small" class="scan-btn" @click="openWashScan">
          扫码
        </van-button>
      </div>

      <van-tabs v-model:active="itemStatusTab" color="#0f766e" shrink @change="reloadItems">
        <van-tab name="RECEIVED" title="已收衣" />
        <van-tab name="WASHING" title="洗护中" />
        <van-tab name="DONE" title="待取/已上架" />
        <van-tab name="REWASH" title="返洗中" />
        <van-tab name="ALL" title="全部" />
      </van-tabs>

      <van-pull-refresh v-model="refreshingItems" @refresh="reloadItems">
        <div class="list-wrap">
          <div v-for="item in items" :key="item.id" class="card-box item-card">
            <div class="item-head" @click="openItemDetail(item.id)">
              <div class="item-title">
                <strong>{{ item.categoryName }} · {{ item.serviceTypeName }}</strong>
                <van-tag v-if="item.isUrgent" type="danger" size="medium">加急</van-tag>
              </div>
              <van-tag :type="statusTagType(item.status)" size="medium">
                {{ statusLabel(item.status) }}
              </van-tag>
            </div>

            <div class="item-info" @click="openItemDetail(item.id)">
              <div>
                <span class="mono">{{ item.itemNo }}</span>
                <span v-if="item.color"> · {{ item.color }}</span>
              </div>
              <div>
                {{ item.customerName }} {{ item.customerPhone }}
                <span v-if="item.rackNo" class="rack-badge">架位 {{ item.rackNo }}</span>
              </div>
            </div>

            <div class="item-actions">
              <van-button
                v-if="item.status === 'RECEIVED'"
                size="small"
                type="primary"
                plain
                @click="transitionItem(item, 'WASHING')"
              >
                开始洗护
              </van-button>
              <van-button
                v-if="item.status === 'RECEIVED' || item.status === 'WASHING' || item.status === 'REWASH'"
                size="small"
                type="primary"
                @click="transitionItem(item, 'DONE')"
              >
                完工上架
              </van-button>
              <van-button
                v-if="item.status === 'DONE'"
                size="small"
                type="primary"
                plain
                @click="openRackPicker(item)"
              >
                换架位
              </van-button>
              <van-button
                v-if="item.status === 'DONE'"
                size="small"
                type="warning"
                plain
                @click="openRewashDialog(item)"
              >
                返洗
              </van-button>
              <van-button
                v-if="item.status !== 'PICKED' && item.status !== 'VOIDED' && item.status !== 'EXCEPTION'"
                size="small"
                type="danger"
                plain
                @click="openExceptionPopup(item)"
              >
                登记异常
              </van-button>
              <van-button size="small" plain @click="openItemDetail(item.id)">详情</van-button>
            </div>
          </div>

          <van-empty v-if="!loadingItems && items.length === 0" description="当前分组暂无衣物" />
        </div>
      </van-pull-refresh>
    </template>

    <!-- ==================== 模式 2：扫码 / 手机号取衣核销 ==================== -->
    <template v-else>
      <div class="search-row">
        <van-search
          v-model="pickupKeyword"
          placeholder="输入手机号 / 尾号 / 姓名 / 衣物条码"
          class="flex-1"
          @search="doPickupSearch"
        />
        <van-button type="primary" icon="scan" size="small" class="scan-btn" @click="openPickupScan">
          扫码
        </van-button>
      </div>

      <div class="pickup-body">
        <div v-if="pickupLoading" class="center-box">
          <van-loading size="24px">正在查询待取衣物...</van-loading>
        </div>

        <!-- 多顾客候选 -->
        <div v-else-if="pickupResult && pickupResult.candidates.length > 0" class="card-box">
          <div class="block-head">找到多位匹配顾客，请选择：</div>
          <div
            v-for="c in pickupResult.candidates"
            :key="`${c.customerName}-${c.customerPhone}`"
            class="candidate-row"
            @click="selectCandidate(c.customerPhone || c.customerName)"
          >
            <div>
              <strong>{{ c.customerName }}</strong>
              <span class="muted"> {{ c.customerPhone }}</span>
            </div>
            <van-tag type="primary">未取 {{ c.unpickedCount }} 件</van-tag>
          </div>
        </div>

        <!-- 唯一定位顾客 -->
        <template v-else-if="pickupResult && pickupResult.customer">
          <div class="card-box customer-banner">
            <div>
              <div class="c-name">
                {{ pickupResult.customer.customerName }}
                <span class="c-phone">{{ pickupResult.customer.customerPhone }}</span>
              </div>
              <div v-if="pickupResult.customer.memberId" class="c-bal">
                会员余额：¥{{ fenToYuan(pickupResult.customer.memberBalanceFen) }}
              </div>
            </div>
            <van-button size="mini" type="primary" plain @click="selectAllReady">全选待取</van-button>
          </div>

          <van-empty
            v-if="pickupResult.orders.length === 0"
            description="该顾客名下暂无未取衣物"
          />

          <div
            v-for="ord in pickupResult.orders"
            :key="ord.orderId"
            class="card-box pickup-order-card"
          >
            <div class="po-head">
              <span class="mono">{{ ord.orderNo }}</span>
              <van-tag :type="ord.unpaidAmount > 0 ? 'danger' : 'success'" plain>
                {{ ord.unpaidAmount > 0 ? `欠款 ¥${fenToYuan(ord.unpaidAmount)}` : '已付清' }}
              </van-tag>
            </div>

            <div
              v-for="it in ord.items"
              :key="it.id"
              class="po-item"
              :class="{ selected: selectedPickupIds.includes(it.id) }"
              @click="togglePickupItem(it.id, it.status)"
            >
              <van-checkbox :model-value="selectedPickupIds.includes(it.id)" @click.stop="togglePickupItem(it.id, it.status)" />
              <div class="po-item-info">
                <div class="po-item-title">
                  <strong>{{ it.categoryName }} · {{ it.serviceTypeName }}</strong>
                  <span v-if="it.rackNo" class="rack-badge">架位 {{ it.rackNo }}</span>
                </div>
                <div class="po-item-meta">
                  {{ it.itemNo }} · {{ statusLabel(it.status) }}
                  <span v-if="it.storageFeeFen > 0" class="fee-warn">
                    · 保管费 ¥{{ fenToYuan(it.storageFeeFen) }}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- 取衣核销确认区 -->
          <div v-if="selectedPickupIds.length > 0" class="card-box pickup-settle">
            <div class="settle-line">
              <span>已选衣物</span>
              <strong>{{ selectedPickupIds.length }} 件</strong>
            </div>
            <div v-if="pickupDueSummary.debtFen > 0" class="settle-line">
              <span>需补订单欠款</span>
              <strong class="danger-txt">¥{{ fenToYuan(pickupDueSummary.debtFen) }}</strong>
            </div>
            <div v-if="pickupDueSummary.storageFen > 0" class="settle-line">
              <span>超期保管费</span>
              <strong class="danger-txt">¥{{ fenToYuan(pickupDueSummary.storageFen) }}</strong>
            </div>

            <template v-if="pickupDueSummary.totalNeedFen > 0">
              <div class="pay-label">选择补款方式（合计 ¥{{ fenToYuan(pickupDueSummary.totalNeedFen) }}）</div>
              <div class="pay-chips">
                <button
                  v-for="m in pickupPayMethods"
                  :key="m.value"
                  type="button"
                  class="pay-chip"
                  :class="{ active: pickupPayMethod === m.value }"
                  :disabled="m.disabled"
                  @click="pickupPayMethod = m.value"
                >
                  {{ m.label }}
                </button>
              </div>
            </template>

            <van-button
              type="primary"
              block
              round
              size="large"
              class="mt-12"
              :loading="executingPickup"
              @click="confirmPickup"
            >
              确认取衣核销（{{ selectedPickupIds.length }} 件）
            </van-button>
          </div>
        </template>

        <van-empty
          v-else
          description="输入顾客手机号/尾号，或点击右上角「扫码」扫描衣物条码取衣"
        />
      </div>
    </template>

    <!-- 弹窗：衣物详情 -->
    <van-popup v-model:show="detailVisible" position="bottom" round :style="{ height: '82%' }">
      <div v-if="itemDetail" class="sheet-wrap">
        <div class="sheet-head">
          <span>衣物详情 · {{ itemDetail.itemNo }}</span>
          <van-icon name="cross" size="20" @click="detailVisible = false" />
        </div>
        <div class="sheet-scroll">
          <van-cell-group inset>
            <van-cell title="品类与服务" :value="`${itemDetail.categoryName} · ${itemDetail.serviceTypeName}`" />
            <van-cell title="当前状态" :value="statusLabel(itemDetail.status)" />
            <van-cell title="挂衣架位" :value="itemDetail.rackNo || '未上架'" />
            <van-cell title="顾客信息" :value="`${itemDetail.customerName} ${itemDetail.customerPhone}`" />
            <van-cell title="所属订单" :value="itemDetail.orderNo" />
            <van-cell title="颜色 / 瑕疵" :value="`${itemDetail.color || '-'} / ${itemDetail.defects.join('、') || '无'}`" />
            <van-cell v-if="itemDetail.remark" title="备注" :value="itemDetail.remark" />
          </van-cell-group>

          <div v-if="itemDetail.photos.length > 0" class="block-head mt-12">留痕照片</div>
          <div v-if="itemDetail.photos.length > 0" class="photo-btns">
            <van-button
              v-for="(p, idx) in itemDetail.photos"
              :key="p"
              size="small"
              type="primary"
              plain
              @click="previewPhoto(p)"
            >
              查看照片 {{ idx + 1 }}
            </van-button>
          </div>

          <div class="block-head mt-12">流转日志</div>
          <van-cell-group inset>
            <van-cell
              v-for="log in itemDetail.logs"
              :key="log.id"
              :title="`${log.fromStatus ? statusLabel(log.fromStatus) : '收衣'} → ${statusLabel(log.toStatus)}`"
              :label="`${log.createdAt} · ${log.staffName}${log.remark ? ` · ${log.remark}` : ''}`"
            />
          </van-cell-group>
        </div>
      </div>
    </van-popup>

    <!-- 弹窗：更换架位 -->
    <van-popup v-model:show="rackPopupVisible" position="bottom" round :style="{ height: '72%' }">
      <div class="sheet-wrap">
        <div class="sheet-head">
          <span>选择空闲挂衣架位</span>
          <van-icon name="cross" size="20" @click="rackPopupVisible = false" />
        </div>
        <div class="sheet-scroll">
          <div class="rack-grid">
            <button
              v-for="r in freeRacks"
              :key="r.id"
              type="button"
              class="rack-btn"
              @click="assignRack(r.rackNo)"
            >
              {{ r.rackNo }}
            </button>
          </div>
          <van-empty v-if="freeRacks.length === 0" description="暂无空闲架位" />
        </div>
      </div>
    </van-popup>

    <!-- 弹窗：登记返洗 -->
    <van-dialog
      v-model:show="rewashVisible"
      title="登记返洗"
      show-cancel-button
      @confirm="submitRewash"
    >
      <div class="dialog-pad">
        <van-field
          v-model="rewashReason"
          label="返洗原因"
          placeholder="例如：领口仍有轻微污渍"
          type="textarea"
          rows="2"
        />
      </div>
    </van-dialog>

    <!-- 弹窗：登记异常件 -->
    <van-popup v-model:show="exceptionVisible" position="bottom" round :style="{ height: '68%' }">
      <div class="sheet-wrap">
        <div class="sheet-head">
          <span>登记异常件 · {{ exceptionTarget?.categoryName }}</span>
          <van-icon name="cross" size="20" @click="exceptionVisible = false" />
        </div>
        <div class="sheet-scroll pad-h">
          <div class="pay-label">异常类型</div>
          <div class="pay-chips">
            <button
              v-for="t in exceptionTypes"
              :key="t.value"
              type="button"
              class="pay-chip"
              :class="{ active: exceptionForm.exceptionType === t.value }"
              @click="exceptionForm.exceptionType = t.value"
            >
              {{ t.label }}
            </button>
          </div>

          <van-cell-group inset class="mt-12">
            <van-field
              v-model="exceptionForm.description"
              label="异常说明"
              required
              placeholder="如：洗后发现扣子脱落/破损"
            />
            <van-field
              v-model="exceptionForm.compensationYuan"
              label="赔付金额(元)"
              type="number"
              placeholder="无赔付填 0"
            />
          </van-cell-group>

          <div class="pay-label">赔付方式</div>
          <div class="pay-chips">
            <button
              v-for="pm in exceptionPayMethods"
              :key="pm.value"
              type="button"
              class="pay-chip"
              :class="{ active: exceptionForm.payMethod === pm.value }"
              @click="exceptionForm.payMethod = pm.value"
            >
              {{ pm.label }}
            </button>
          </div>

          <van-button
            type="danger"
            block
            round
            size="large"
            class="mt-12"
            :loading="savingException"
            @click="submitException()"
          >
            确认登记异常
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 店长临时授权弹窗 -->
    <ManagerAuthDialog
      v-model:show="opsAuthVisible"
      :permission="PERMISSIONS.ORDER_VOID"
      reason-text="登记异常件及赔付需要店长 PIN 临时授权"
      @authorized="onExceptionAuthorized"
    />

    <!-- 通用摄像头扫码弹窗 -->
    <QrScannerPopup
      v-model:show="scannerVisible"
      :title="scannerTarget === 'wash' ? '扫码找衣 / 上架' : '扫码核销取衣'"
      @scanned="onScannedCode"
    />

    <!-- 后场批量连扫弹窗 -->
    <BatchScanPopup v-model:show="batchScanVisible" @changed="onBatchChanged" />

    <!-- 格架全景视图弹窗 -->
    <RackBoardPopup v-model:show="rackBoardVisible" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { showFailToast, showImagePreview, showSuccessToast } from 'vant';
import { IPC_CHANNELS, type PageResult } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';
import type { ItemStatus, PayMethod, PaymentEntryDTO } from '@shared/order';
import type {
  ExceptionType,
  ExecutePickupResultVO,
  ItemDetailVO,
  ItemListVO,
  PickupSearchResultVO,
  RackVO,
  TransitionResultItem
} from '@shared/ops';
import { fenToYuan, yuanToFen } from '@shared/money';
import { ApiClientError, mobileApi } from '@/api/client';
import QrScannerPopup from './QrScannerPopup.vue';
import ManagerAuthDialog from './ManagerAuthDialog.vue';
import BatchScanPopup from './BatchScanPopup.vue';
import RackBoardPopup from './RackBoardPopup.vue';

const emit = defineEmits<{
  (e: 'ops-updated'): void;
}>();

const mode = ref<'wash' | 'pickup'>('wash');

// 洗护流转
const itemKeyword = ref('');
const itemStatusTab = ref<'RECEIVED' | 'WASHING' | 'DONE' | 'REWASH' | 'ALL'>('RECEIVED');
const refreshingItems = ref(false);
const loadingItems = ref(false);
const items = ref<ItemListVO[]>([]);

// 衣物详情
const detailVisible = ref(false);
const itemDetail = ref<ItemDetailVO | null>(null);

// 换架位
const rackPopupVisible = ref(false);
const rackTargetItem = ref<ItemListVO | null>(null);
const allRacks = ref<RackVO[]>([]);
const freeRacks = computed(() => allRacks.value.filter((r) => r.status === 'free'));

// 返洗
const rewashVisible = ref(false);
const rewashTargetItem = ref<ItemListVO | null>(null);
const rewashReason = ref('');

// 异常件登记
const exceptionVisible = ref(false);
const exceptionTarget = ref<ItemListVO | null>(null);
const savingException = ref(false);
const opsAuthVisible = ref(false);
const exceptionTypes: Array<{ value: ExceptionType; label: string }> = [
  { value: 'damaged', label: '衣物破损' },
  { value: 'lost', label: '衣物丢失' },
  { value: 'unwashable', label: '不可清洗' }
];
const exceptionPayMethods = [
  { value: 'wechat' as const, label: '微信' },
  { value: 'alipay' as const, label: '支付宝' },
  { value: 'cash' as const, label: '现金' },
  { value: 'bank' as const, label: '银行卡' }
];
const exceptionForm = reactive({
  exceptionType: 'damaged' as ExceptionType,
  description: '',
  compensationYuan: '0',
  payMethod: 'wechat' as 'cash' | 'wechat' | 'alipay' | 'bank'
});

// 取衣核销
const pickupKeyword = ref('');
const pickupLoading = ref(false);
const pickupResult = ref<PickupSearchResultVO | null>(null);
const selectedPickupIds = ref<number[]>([]);
const pickupPayMethod = ref<PayMethod>('wechat');
const executingPickup = ref(false);

// 扫码器
const scannerVisible = ref(false);
const scannerTarget = ref<'wash' | 'pickup'>('wash');
const batchScanVisible = ref(false);
const rackBoardVisible = ref(false);

function statusLabel(s: ItemStatus): string {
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

function statusTagType(s: ItemStatus): 'primary' | 'warning' | 'success' | 'danger' | 'default' {
  if (s === 'DONE') return 'success';
  if (s === 'WASHING') return 'primary';
  if (s === 'REWASH') return 'warning';
  if (s === 'EXCEPTION' || s === 'VOIDED') return 'danger';
  return 'default';
}

async function reloadItems(): Promise<void> {
  loadingItems.value = true;
  try {
    const res = await mobileApi.rpc<PageResult<ItemListVO>>(IPC_CHANNELS.ITEM_LIST, {
      page: 1,
      pageSize: 40,
      status: itemStatusTab.value === 'ALL' ? undefined : itemStatusTab.value,
      keyword: itemKeyword.value.trim() || undefined
    });
    items.value = res.items;
  } catch (err) {
    showFailToast((err as Error).message || '加载衣物列表失败');
  } finally {
    loadingItems.value = false;
    refreshingItems.value = false;
  }
}

async function transitionItem(item: ItemListVO, toStatus: ItemStatus): Promise<void> {
  try {
    const results = await mobileApi.rpc<TransitionResultItem[]>(IPC_CHANNELS.ITEM_TRANSITION, {
      itemIds: [item.id],
      toStatus
    });
    const first = results[0];
    if (first && !first.ok) {
      showFailToast(first.message || '状态流转失败');
      return;
    }
    if (toStatus === 'DONE') {
      showSuccessToast(first?.rackNo ? `已完工上架：架位 ${first.rackNo}` : '已完工待取');
    } else {
      showSuccessToast(`已更新为${statusLabel(toStatus)}`);
    }
    emit('ops-updated');
    await reloadItems();
  } catch (err) {
    showFailToast((err as Error).message || '操作失败');
  }
}

async function openItemDetail(id: number): Promise<void> {
  try {
    itemDetail.value = await mobileApi.rpc<ItemDetailVO>(IPC_CHANNELS.ITEM_DETAIL, { id });
    detailVisible.value = true;
  } catch (err) {
    showFailToast((err as Error).message || '获取详情失败');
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

async function openRackPicker(item: ItemListVO): Promise<void> {
  rackTargetItem.value = item;
  try {
    allRacks.value = await mobileApi.rpc<RackVO[]>(IPC_CHANNELS.RACK_LIST);
    rackPopupVisible.value = true;
  } catch (err) {
    showFailToast((err as Error).message || '获取架位失败');
  }
}

async function assignRack(rackNo: string): Promise<void> {
  if (!rackTargetItem.value) return;
  try {
    await mobileApi.rpc(IPC_CHANNELS.ITEM_ASSIGN_RACK, {
      itemId: rackTargetItem.value.id,
      rackNo
    });
    rackPopupVisible.value = false;
    showSuccessToast(`已移至架位 ${rackNo}`);
    await reloadItems();
  } catch (err) {
    showFailToast((err as Error).message || '更换架位失败');
  }
}

function openRewashDialog(item: ItemListVO): void {
  rewashTargetItem.value = item;
  rewashReason.value = '';
  rewashVisible.value = true;
}

async function submitRewash(): Promise<void> {
  if (!rewashTargetItem.value) return;
  const reason = rewashReason.value.trim() || '返工重洗';
  try {
    await mobileApi.rpc(IPC_CHANNELS.ITEM_REWASH, {
      itemId: rewashTargetItem.value.id,
      reason
    });
    showSuccessToast('已登记返洗');
    emit('ops-updated');
    await reloadItems();
  } catch (err) {
    showFailToast((err as Error).message || '登记返洗失败');
  }
}

function openExceptionPopup(item: ItemListVO): void {
  exceptionTarget.value = item;
  exceptionForm.exceptionType = 'damaged';
  exceptionForm.description = '';
  exceptionForm.compensationYuan = '0';
  exceptionForm.payMethod = 'wechat';
  exceptionVisible.value = true;
}

async function submitException(authToken?: string): Promise<void> {
  if (!exceptionTarget.value) return;
  const desc = exceptionForm.description.trim();
  if (!desc) {
    showFailToast('请填写异常说明');
    return;
  }
  let compFen = 0;
  try {
    compFen = exceptionForm.compensationYuan.trim()
      ? yuanToFen(exceptionForm.compensationYuan.trim())
      : 0;
  } catch {
    showFailToast('请输入正确的赔付金额');
    return;
  }
  savingException.value = true;
  try {
    await mobileApi.rpc(IPC_CHANNELS.ITEM_EXCEPTION, {
      itemId: exceptionTarget.value.id,
      exceptionType: exceptionForm.exceptionType,
      description: desc,
      compensationFen: compFen,
      payMethod: exceptionForm.payMethod,
      authToken
    });
    exceptionVisible.value = false;
    showSuccessToast('异常件已登记');
    emit('ops-updated');
    await reloadItems();
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'AUTH_004') {
      opsAuthVisible.value = true;
      return;
    }
    showFailToast((err as Error).message || '登记异常失败');
  } finally {
    savingException.value = false;
  }
}

function onExceptionAuthorized(token: string): void {
  void submitException(token);
}

// ==================== 取衣逻辑 ====================

const pickupDueSummary = computed(() => {
  if (!pickupResult.value) return { debtFen: 0, storageFen: 0, totalNeedFen: 0 };
  const idSet = new Set(selectedPickupIds.value);
  let debtFen = 0;
  let storageFen = 0;

  for (const ord of pickupResult.value.orders) {
    const selectedInOrd = ord.items.filter((it) => idSet.has(it.id));
    if (selectedInOrd.length > 0) {
      debtFen += ord.unpaidAmount;
      for (const it of selectedInOrd) {
        storageFen += it.storageFeeFen;
      }
    }
  }
  return { debtFen, storageFen, totalNeedFen: debtFen + storageFen };
});

const pickupPayMethods = computed(() => {
  const bal = pickupResult.value?.customer?.memberBalanceFen ?? 0;
  const hasMember = Boolean(pickupResult.value?.customer?.memberId);
  return [
    { value: 'wechat' as PayMethod, label: '微信', disabled: false },
    { value: 'alipay' as PayMethod, label: '支付宝', disabled: false },
    { value: 'cash' as PayMethod, label: '现金', disabled: false },
    {
      value: 'balance' as PayMethod,
      label: hasMember ? `余额(¥${fenToYuan(bal)})` : '会员余额',
      disabled: !hasMember || bal < pickupDueSummary.value.totalNeedFen
    }
  ];
});

async function doPickupSearch(): Promise<void> {
  const kw = pickupKeyword.value.trim();
  if (!kw) {
    showFailToast('请输入手机号、尾号或扫描衣物条码');
    return;
  }
  pickupLoading.value = true;
  selectedPickupIds.value = [];
  try {
    const res = await mobileApi.rpc<PickupSearchResultVO>(IPC_CHANNELS.PICKUP_SEARCH, {
      keyword: kw
    });
    pickupResult.value = res;
    if (res.customer) {
      selectAllReady();
    }
  } catch (err) {
    showFailToast((err as Error).message || '查询失败');
  } finally {
    pickupLoading.value = false;
  }
}

function selectCandidate(kw: string): void {
  pickupKeyword.value = kw;
  void doPickupSearch();
}

function selectAllReady(): void {
  if (!pickupResult.value) return;
  const readyIds: number[] = [];
  for (const ord of pickupResult.value.orders) {
    for (const it of ord.items) {
      if (it.status === 'DONE') {
        readyIds.push(it.id);
      }
    }
  }
  selectedPickupIds.value = readyIds;
}

function togglePickupItem(id: number, status: ItemStatus): void {
  if (status !== 'DONE') {
    showFailToast(`当前状态为「${statusLabel(status)}」，需先完工上架后取衣`);
    return;
  }
  const idx = selectedPickupIds.value.indexOf(id);
  if (idx >= 0) selectedPickupIds.value.splice(idx, 1);
  else selectedPickupIds.value.push(id);
}

async function confirmPickup(): Promise<void> {
  if (selectedPickupIds.value.length === 0) return;
  const totalNeed = pickupDueSummary.value.totalNeedFen;
  const payments: PaymentEntryDTO[] =
    totalNeed > 0 ? [{ payMethod: pickupPayMethod.value, amount: totalNeed }] : [];

  executingPickup.value = true;
  try {
    const res = await mobileApi.rpc<ExecutePickupResultVO>(IPC_CHANNELS.PICKUP_EXECUTE, {
      itemIds: selectedPickupIds.value,
      payments,
      printVoucher: false
    });
    showSuccessToast(`取衣核销成功，共取走 ${res.pickedCount} 件`);
    emit('ops-updated');
    await doPickupSearch();
  } catch (err) {
    showFailToast((err as Error).message || '取衣核销失败');
  } finally {
    executingPickup.value = false;
  }
}

// ==================== 扫码分发 ====================

function openWashScan(): void {
  scannerTarget.value = 'wash';
  scannerVisible.value = true;
}

function openPickupScan(): void {
  scannerTarget.value = 'pickup';
  scannerVisible.value = true;
}

function onScannedCode(code: string): void {
  if (scannerTarget.value === 'wash') {
    itemKeyword.value = code;
    itemStatusTab.value = 'ALL';
    void reloadItems();
  } else {
    pickupKeyword.value = code;
    void doPickupSearch();
  }
}

function onBatchChanged(): void {
  emit('ops-updated');
  void reloadItems();
}

onMounted(() => {
  void reloadItems();
});
</script>

<style scoped>
.ops-page {
  padding-bottom: 24px;
}

.mode-bar {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 10px 12px 4px;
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

.search-row {
  display: flex;
  align-items: center;
  background: #ffffff;
  padding-right: 12px;
}

.flex-1 {
  flex: 1;
}

.scan-btn {
  flex-shrink: 0;
}

.list-wrap,
.pickup-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.item-card {
  padding: 12px 14px;
}

.item-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.item-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
}

.item-info {
  margin: 8px 0;
  font-size: 13px;
  color: #475569;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mono {
  font-family: Consolas, monospace;
}

.rack-badge {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 8px;
  border-radius: 6px;
  background: #ccfbf1;
  color: #0f766e;
  font-weight: 700;
  font-size: 12px;
}

.item-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid #f1f5f9;
}

.center-box {
  padding: 36px 0;
  text-align: center;
}

.block-head {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin: 0 16px 8px;
}

.candidate-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 0;
  border-top: 1px solid #f1f5f9;
}

.muted {
  color: #64748b;
  font-size: 13px;
}

.customer-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #f0fdfa;
  border: 1px solid #99f6e4;
}

.c-name {
  font-size: 16px;
  font-weight: 700;
  color: #0f172a;
}

.c-phone {
  font-size: 13px;
  font-weight: 400;
  color: #475569;
  margin-left: 6px;
}

.c-bal {
  margin-top: 4px;
  font-size: 13px;
  color: #0f766e;
  font-weight: 600;
}

.pickup-order-card {
  padding: 12px 14px;
}

.po-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 8px;
  border-bottom: 1px solid #f1f5f9;
  font-size: 13px;
}

.po-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 6px;
  border-radius: 8px;
  margin-top: 6px;
}

.po-item.selected {
  background: #f0fdfa;
}

.po-item-info {
  flex: 1;
}

.po-item-title {
  font-size: 14px;
}

.po-item-meta {
  font-size: 12px;
  color: #64748b;
  margin-top: 3px;
}

.fee-warn {
  color: #dc2626;
  font-weight: 600;
}

.pickup-settle {
  padding: 14px;
}

.settle-line {
  display: flex;
  justify-content: space-between;
  font-size: 14px;
  margin-bottom: 6px;
}

.danger-txt {
  color: #dc2626;
}

.pay-label {
  font-size: 13px;
  font-weight: 600;
  margin: 10px 0 8px;
}

.pay-chips {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.pay-chip {
  height: 38px;
  border: 1.5px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  font-size: 13px;
  font-weight: 600;
}

.pay-chip.active {
  border-color: #0f766e;
  background: #f0fdfa;
  color: #0f766e;
}

.pay-chip:disabled {
  opacity: 0.45;
}

.mt-12 {
  margin-top: 12px;
}

.sheet-wrap {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 14px 0;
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

.photo-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 16px;
}

.rack-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  padding: 0 16px;
}

.rack-btn {
  height: 44px;
  border: 1.5px solid #0f766e;
  border-radius: 10px;
  background: #ffffff;
  color: #0f766e;
  font-weight: 700;
  font-size: 14px;
}

.dialog-pad {
  padding: 12px 16px;
}

.pad-h {
  padding: 0 16px 16px;
}

.ops-quick-bar {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 6px 12px 2px;
  background: #ffffff;
}

.ops-quick-btn {
  width: 100%;
}
</style>
