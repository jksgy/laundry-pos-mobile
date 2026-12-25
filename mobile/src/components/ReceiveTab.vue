<template>
  <div class="receive-page">
    <!-- 顾客 / 会员栏 -->
    <div class="card-box customer-card">
      <div class="customer-top">
        <div class="customer-info" @click="memberPopupVisible = true">
          <div class="customer-title">
            <van-icon name="contact-o" />
            <span>{{ selectedMember ? selectedMember.name : customerName || '散客（点击选会员或填写）' }}</span>
            <van-tag v-if="selectedMember" type="warning" size="medium">
              {{ selectedMember.levelName }}
            </van-tag>
          </div>
          <div class="customer-sub">
            <template v-if="selectedMember">
              {{ selectedMember.phone }} · 余额 ¥{{ fenToYuan(selectedMember.totalBalance) }} ·
              {{ selectedMember.discountRate < 1000 ? `${(selectedMember.discountRate / 100).toFixed(1)}折` : '原价' }}
              <span v-if="activeMemberCards.length > 0"> · 次卡 {{ activeMemberCards.length }}张</span>
            </template>
            <template v-else>
              {{ customerPhone ? `手机：${customerPhone}` : '点此搜索会员或录入顾客手机号' }}
            </template>
          </div>
        </div>
        <div class="customer-btns">
          <van-button size="small" type="warning" plain round @click="openHeldDrawer">
            挂单{{ heldOrders.length > 0 ? `(${heldOrders.length})` : '' }}
          </van-button>
          <van-button size="small" type="primary" plain round @click="memberPopupVisible = true">
            {{ selectedMember ? '更换' : '选会员' }}
          </van-button>
        </div>
      </div>
    </div>

    <!-- 分类筛选与品类网格 -->
    <div v-if="loadingCatalog" class="loading-box">
      <van-loading size="24px">正在同步门店价格表...</van-loading>
    </div>
    <template v-else-if="catalog">
      <van-tabs v-model:active="activeGroupKey" shrink sticky offset-top="46" color="#0f766e">
        <van-tab name="common" title="常用" />
        <van-tab
          v-for="g in catalog.groups"
          :key="g.id"
          :name="String(g.id)"
          :title="g.name"
        />
      </van-tabs>

      <div class="category-grid">
        <button
          v-for="cat in visibleCategories"
          :key="cat.id"
          type="button"
          class="cat-card"
          @click="openCategoryConfig(cat)"
        >
          <div class="cat-name">{{ cat.name }}</div>
          <div class="cat-price">{{ getCategoryMinPriceText(cat.id) }}</div>
        </button>
      </div>
    </template>

    <!-- 已选衣物列表 -->
    <div v-if="draftItems.length > 0" class="card-box cart-section">
      <div class="cart-header">
        <span>已选衣物（{{ draftItems.length }} 项）</span>
        <van-button size="mini" type="danger" plain @click="clearCart">清空</van-button>
      </div>
      <div v-for="(item, idx) in draftItems" :key="item.uid" class="cart-item">
        <div class="cart-item-main">
          <div class="cart-item-title">
            <span>{{ item.categoryName }} · {{ item.serviceTypeName }}</span>
            <van-tag v-if="item.isUrgent" type="danger" size="medium">加急</van-tag>
            <van-tag v-if="item.memberCardId" type="success" size="medium">次卡抵扣</van-tag>
          </div>
          <div class="cart-item-meta">
            <span>{{ formatQtyLabel(item.quantityX100, item.priceMode) }}</span>
            <span v-if="item.color"> · {{ item.color }}</span>
            <span v-if="item.defects.length > 0"> · 瑕疵:{{ item.defects.join('/') }}</span>
            <span v-if="item.photoPaths.length > 0"> · 📷{{ item.photoPaths.length }}张</span>
          </div>
        </div>
        <div class="cart-item-right">
          <div class="cart-price">¥{{ fenToYuan(pricing.items[idx]?.finalAmount ?? 0) }}</div>
          <van-icon name="delete-o" size="18" color="#ef4444" @click="removeDraftItem(idx)" />
        </div>
      </div>
    </div>

    <!-- 底部固定结算条 -->
    <div class="checkout-bar">
      <div class="checkout-left">
        <div class="checkout-amount">
          <span>应收</span>
          <strong>¥{{ fenToYuan(pricing.payableAmount) }}</strong>
        </div>
        <div class="checkout-sub">
          共 {{ draftItems.length }} 件
          <span v-if="pricing.memberDiscountAmount > 0">
            · 会员已省 ¥{{ fenToYuan(pricing.memberDiscountAmount) }}
          </span>
        </div>
      </div>
      <div class="checkout-actions">
        <van-button
          plain
          type="warning"
          round
          size="small"
          :disabled="draftItems.length === 0"
          :loading="savingHeld"
          @click="saveCurrentAsHeld"
        >
          挂单
        </van-button>
        <van-button
          type="primary"
          round
          class="checkout-btn"
          :disabled="draftItems.length === 0"
          @click="openCheckoutSheet"
        >
          去结算
        </van-button>
      </div>
    </div>

    <!-- 弹窗 1：选择会员 / 填写散客 -->
    <van-popup v-model:show="memberPopupVisible" position="bottom" round :style="{ height: '78%' }">
      <div class="sheet-wrap">
        <div class="sheet-header">
          <span>选择会员或填写散客</span>
          <van-icon name="cross" size="20" @click="memberPopupVisible = false" />
        </div>

        <van-search
          v-model="memberKeyword"
          placeholder="输入手机号、姓名或拼音搜索会员"
          @update:model-value="searchMembers"
        />

        <div class="sheet-scroll">
          <div v-if="selectedMember" class="selected-member-bar">
            <span>当前会员：{{ selectedMember.name }}（{{ selectedMember.phone }}）</span>
            <van-button size="mini" type="danger" plain @click="clearSelectedMember">改用散客</van-button>
          </div>

          <div v-if="memberResults.length > 0" class="member-list">
            <div
              v-for="m in memberResults"
              :key="m.id"
              class="member-row"
              @click="pickMember(m)"
            >
              <div>
                <div class="m-name">
                  {{ m.name }}
                  <van-tag type="warning" size="medium">{{ m.levelName }}</van-tag>
                </div>
                <div class="m-sub">{{ m.phone }} · 余额 ¥{{ fenToYuan(m.totalBalance) }}</div>
              </div>
              <van-icon name="arrow" color="#94a3b8" />
            </div>
          </div>

          <div class="guest-box">
            <div class="sub-title">或直接录入散客信息</div>
            <van-field v-model="customerName" label="顾客姓名" placeholder="选填，默认“散客”" />
            <van-field v-model="customerPhone" label="手机号" type="tel" placeholder="选填，方便取衣核对" />
            <van-button type="primary" block round class="mt-12" @click="confirmGuest">
              使用当前顾客信息
            </van-button>
          </div>
        </div>
      </div>
    </van-popup>

    <!-- 弹窗 2：配置单件衣物 + 手机拍照留痕 -->
    <van-popup v-model:show="itemConfigVisible" position="bottom" round :style="{ height: '86%' }">
      <div v-if="editingCategory" class="sheet-wrap">
        <div class="sheet-header">
          <span>{{ editingCategory.name }} · 洗护配置</span>
          <van-icon name="cross" size="20" @click="itemConfigVisible = false" />
        </div>

        <div class="sheet-scroll">
          <div class="form-label">1. 选择洗护服务</div>
          <div class="chip-grid">
            <button
              v-for="opt in editingServiceOptions"
              :key="opt.serviceTypeId"
              type="button"
              class="chip-btn"
              :class="{ active: itemForm.serviceTypeId === opt.serviceTypeId }"
              @click="selectServiceOption(opt)"
            >
              <div>{{ opt.serviceTypeName }}</div>
              <small>¥{{ fenToYuan(opt.price) }}</small>
            </button>
          </div>

          <div class="form-label">2. 数量 / 计价单位（{{ priceModeUnit(itemForm.priceMode) }}）</div>
          <div class="qty-row">
            <van-stepper
              v-if="itemForm.priceMode === 'piece' || itemForm.priceMode === 'pair'"
              v-model="itemForm.qtyNum"
              :min="1"
              :max="50"
              integer
            />
            <van-field
              v-else
              v-model="itemForm.qtyText"
              type="number"
              placeholder="输入面积/重量，如 2.5"
            />
            <span class="unit-price-hint">单价 ¥{{ fenToYuan(itemForm.unitPrice) }}</span>
          </div>

          <template v-if="catalog && catalog.addons.length > 0">
            <div class="form-label">3. 附加服务（可多选）</div>
            <div class="chip-wrap">
              <button
                v-for="addon in catalog.addons"
                :key="addon.id"
                type="button"
                class="tag-chip"
                :class="{ active: itemForm.selectedAddonIds.includes(addon.id) }"
                @click="toggleAddon(addon.id)"
              >
                {{ addon.name }}
                ({{ addon.priceType === 'fixed' ? `+¥${fenToYuan(addon.value)}` : `+${addon.value / 10}%` }})
              </button>
            </div>
          </template>

          <template v-if="colorDicts.length > 0">
            <div class="form-label">4. 衣物颜色</div>
            <div class="chip-wrap">
              <button
                v-for="c in colorDicts"
                :key="c.id"
                type="button"
                class="tag-chip"
                :class="{ active: itemForm.color === c.name }"
                @click="itemForm.color = itemForm.color === c.name ? '' : c.name"
              >
                {{ c.name }}
              </button>
            </div>
          </template>

          <template v-if="defectDicts.length > 0">
            <div class="form-label">5. 瑕疵登记（可多选）</div>
            <div class="chip-wrap">
              <button
                v-for="d in defectDicts"
                :key="d.id"
                type="button"
                class="tag-chip"
                :class="{ active: itemForm.defects.includes(d.name) }"
                @click="toggleDefect(d.name)"
              >
                {{ d.name }}
              </button>
            </div>
          </template>

          <div class="form-label">6. 手机拍照留痕（实时上传至电脑主机）</div>
          <div class="photo-row">
            <div v-for="(p, idx) in itemForm.photos" :key="p.relativePath" class="photo-thumb">
              <img :src="p.previewUrl" alt="衣物照片" />
              <span class="photo-del" @click="removeItemPhoto(idx)">×</span>
            </div>
            <label v-if="itemForm.photos.length < 4" class="photo-add-btn">
              <van-loading v-if="uploadingPhoto" size="20px" />
              <template v-else>
                <van-icon name="photograph" size="24" />
                <span>拍照/选图</span>
              </template>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                :disabled="uploadingPhoto"
                @change="handlePhotoCapture"
              />
            </label>
          </div>

          <van-field
            v-model="itemForm.remark"
            label="单件备注"
            placeholder="如：袖口油渍需重点处理"
            class="mt-12"
          />

          <template v-if="activeMemberCards.length > 0">
            <div class="form-label">7. 会员次卡抵扣（可选）</div>
            <div class="chip-wrap">
              <button
                type="button"
                class="tag-chip"
                :class="{ active: itemForm.memberCardId === null }"
                @click="itemForm.memberCardId = null"
              >
                不使用次卡
              </button>
              <button
                v-for="card in activeMemberCards"
                :key="card.id"
                type="button"
                class="tag-chip"
                :class="{ active: itemForm.memberCardId === card.id }"
                @click="itemForm.memberCardId = card.id"
              >
                {{ card.name }}（剩{{ card.remainingTimes }}次）
              </button>
            </div>
          </template>
        </div>

        <div class="sheet-footer">
          <van-button type="primary" block round size="large" @click="confirmAddItem">
            加入清单
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 弹窗 3：混合支付结算抽屉 -->
    <van-popup v-model:show="checkoutVisible" position="bottom" round :style="{ height: '82%' }">
      <div class="sheet-wrap">
        <div class="sheet-header">
          <span>订单结算</span>
          <van-icon name="cross" size="20" @click="checkoutVisible = false" />
        </div>

        <div class="sheet-scroll">
          <div class="pay-summary-box">
            <div class="pay-total-label">应收金额</div>
            <div class="pay-total-val">¥{{ fenToYuan(pricing.payableAmount) }}</div>
            <div class="pay-total-sub">
              原价 ¥{{ fenToYuan(pricing.originalAmount) }}
              <span v-if="pricing.cardDeductAmount > 0">
                · 次卡 -¥{{ fenToYuan(pricing.cardDeductAmount) }}
              </span>
              <span v-if="pricing.memberDiscountAmount > 0">
                · 会员 -¥{{ fenToYuan(pricing.memberDiscountAmount) }}
              </span>
              <span v-if="pricing.orderDiscountAmount > 0">
                · 整单优惠 -¥{{ fenToYuan(pricing.orderDiscountAmount) }}
              </span>
              <span v-if="pricing.roundOffAmount !== 0">
                · 抹零 ¥{{ fenToYuan(pricing.roundOffAmount) }}
              </span>
            </div>
          </div>

          <!-- 本次结算衣物清单总览 -->
          <div class="checkout-preview-card">
            <div class="preview-head">
              <span>本次衣物清单（共 {{ draftItems.length }} 项）</span>
              <span class="preview-customer">
                {{ selectedMember ? selectedMember.name : customerName || '散客' }}
              </span>
            </div>
            <div
              v-for="(item, idx) in draftItems"
              :key="`chk-${item.uid}`"
              class="preview-row"
            >
              <div class="preview-left">
                <div class="preview-name">
                  {{ idx + 1 }}. {{ item.categoryName }} · {{ item.serviceTypeName }}
                  <van-tag v-if="item.isUrgent" type="danger" size="medium">加急</van-tag>
                  <van-tag v-if="item.memberCardId" type="success" size="medium">次卡</van-tag>
                </div>
                <div class="preview-meta">
                  {{ formatQtyLabel(item.quantityX100, item.priceMode) }}
                  <span v-if="item.color"> · {{ item.color }}</span>
                  <span v-if="item.defects.length > 0"> · {{ item.defects.join('/') }}</span>
                  <span v-if="item.photoPaths.length > 0"> · 📷{{ item.photoPaths.length }}张</span>
                </div>
              </div>
              <div class="preview-price">¥{{ fenToYuan(pricing.items[idx]?.finalAmount ?? 0) }}</div>
            </div>
          </div>

          <van-field
            v-model="orderDiscountYuan"
            label="整单立减(元)"
            type="number"
            placeholder="可选，如 5（店员需店长授权）"
          />
          <van-field
            v-model="expectedPickupDate"
            label="预计取衣日"
            type="date"
          />
          <van-field
            v-model="orderRemark"
            label="整单备注"
            placeholder="选填"
          />

          <div class="form-label">选择付款方式</div>
          <van-radio-group v-model="payMode" direction="horizontal" class="pay-mode-radios">
            <van-radio name="single">单方式支付</van-radio>
            <van-radio name="mixed">混合支付</van-radio>
            <van-radio name="later">取衣时付</van-radio>
          </van-radio-group>

          <!-- 单方式 -->
          <div v-if="payMode === 'single'" class="pay-method-grid">
            <button
              v-for="pm in payMethodOptions"
              :key="pm.value"
              type="button"
              class="pay-chip"
              :class="{ active: singlePayMethod === pm.value, disabled: pm.disabled }"
              :disabled="pm.disabled"
              @click="singlePayMethod = pm.value"
            >
              <div>{{ pm.label }}</div>
              <small v-if="pm.sub">{{ pm.sub }}</small>
            </button>
          </div>

          <!-- 混合支付 -->
          <div v-else-if="payMode === 'mixed'" class="mixed-box">
            <div class="mixed-row">
              <select v-model="mixedPay1.method" class="native-select">
                <option
                  v-for="pm in payMethodOptions"
                  :key="pm.value"
                  :value="pm.value"
                  :disabled="pm.disabled"
                >
                  {{ pm.label }}{{ pm.sub ? ` (${pm.sub})` : '' }}
                </option>
              </select>
              <van-field
                v-model="mixedPay1.yuan"
                type="number"
                placeholder="金额(元)"
                class="mixed-input"
              />
            </div>

            <div class="mixed-row">
              <select v-model="mixedPay2.method" class="native-select">
                <option
                  v-for="pm in payMethodOptions"
                  :key="pm.value"
                  :value="pm.value"
                  :disabled="pm.disabled"
                >
                  {{ pm.label }}{{ pm.sub ? ` (${pm.sub})` : '' }}
                </option>
              </select>
              <van-field
                v-model="mixedPay2.yuan"
                type="number"
                placeholder="金额(元)"
                class="mixed-input"
              />
              <van-button size="small" type="primary" plain @click="fillRemainingToSecond">
                补尾款
              </van-button>
            </div>

            <div class="mixed-hint" :class="{ ok: mixedDiffFen === 0 }">
              <template v-if="mixedDiffFen === 0">混合金额已刚好匹配应收金额</template>
              <template v-else-if="mixedDiffFen > 0">
                还差 ¥{{ fenToYuan(mixedDiffFen) }} 未分配
              </template>
              <template v-else>
                超出应收 ¥{{ fenToYuan(Math.abs(mixedDiffFen)) }}
              </template>
            </div>
          </div>

          <div v-else class="later-hint">
            本次开单不收款（挂账），顾客取衣时再补收全款。
          </div>
        </div>

        <div class="sheet-footer">
          <van-button
            type="primary"
            block
            round
            size="large"
            :loading="submittingOrder"
            loading-text="正在创建订单..."
            @click="submitOrder()"
          >
            确认收银并开单
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 弹窗 4：跨端挂单列表 -->
    <van-popup v-model:show="heldDrawerVisible" position="bottom" round :style="{ height: '72%' }">
      <div class="sheet-wrap">
        <div class="sheet-header">
          <span>门店挂单列表（与电脑实时同步）</span>
          <van-icon name="cross" size="20" @click="heldDrawerVisible = false" />
        </div>
        <div class="sheet-scroll">
          <div v-for="h in heldOrders" :key="h.id" class="held-row">
            <div class="held-main" @click="restoreHeldOrder(h)">
              <div class="held-title">
                <strong>{{ h.customerName || '散客' }}</strong>
                <span v-if="h.customerPhone" class="m-sub"> {{ h.customerPhone }}</span>
                <van-tag type="primary" plain>{{ h.itemCount }} 件</van-tag>
              </div>
              <div class="m-sub">{{ h.createdAt }} · {{ h.staffName }} 挂单</div>
            </div>
            <div class="held-btns">
              <van-button size="mini" type="primary" @click="restoreHeldOrder(h)">恢复</van-button>
              <van-button size="mini" type="danger" plain @click="deleteHeldOrder(h.id)">删除</van-button>
            </div>
          </div>
          <van-empty v-if="heldOrders.length === 0" description="暂无挂单，收衣时可点右下角「挂单」暂存" />
        </div>
      </div>
    </van-popup>

    <!-- 弹窗 5：整单优惠店长 PIN 授权 -->
    <ManagerAuthDialog
      v-model:show="authDialogVisible"
      :permission="PERMISSIONS.ORDER_DISCOUNT"
      reason-text="整单立减优惠需要店长 PIN 临时授权"
      @authorized="onDiscountAuthorized"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant';
import dayjs from 'dayjs';
import { IPC_CHANNELS } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';
import type { CategoryVO, FullCatalogVO } from '@shared/catalog';
import type { MemberCardVO, MemberDetailVO, MemberVO } from '@shared/member';
import type { CreateOrderDTO, HeldOrderVO, OrderDetailVO, PayMethod, PaymentEntryDTO } from '@shared/order';
import { calculateOrderPricing, type PriceMode, type PricingAddonInput } from '@shared/pricing';
import { fenToYuan, yuanToFen } from '@shared/money';
import type { AppSettings } from '@shared/settings';
import { ApiClientError, mobileApi } from '@/api/client';
import { compressImageFileToDataUrl } from '@/utils/image';
import ManagerAuthDialog from './ManagerAuthDialog.vue';

const emit = defineEmits<{
  (e: 'order-created', order: OrderDetailVO): void;
}>();

interface DraftPhoto {
  relativePath: string;
  previewUrl: string;
}

interface DraftItem {
  uid: string;
  categoryId: number;
  categoryName: string;
  serviceTypeId: number;
  serviceTypeName: string;
  defaultDays: number;
  priceMode: PriceMode;
  unitPrice: number;
  memberPrice: number | null;
  allowDiscount: boolean;
  quantityX100: number;
  addons: PricingAddonInput[];
  color: string;
  defects: string[];
  photoPaths: string[];
  isUrgent: boolean;
  memberCardId: number | null;
  remark: string;
}

const loadingCatalog = ref(false);
const catalog = ref<FullCatalogVO | null>(null);
const settings = ref<AppSettings | null>(null);
const activeGroupKey = ref('common');

// 顾客 / 会员
const memberPopupVisible = ref(false);
const memberKeyword = ref('');
const memberResults = ref<MemberVO[]>([]);
const selectedMember = ref<MemberVO | null>(null);
const memberCards = ref<MemberCardVO[]>([]);
const customerName = ref('');
const customerPhone = ref('');

// 跨端挂单
const heldOrders = ref<HeldOrderVO[]>([]);
const heldDrawerVisible = ref(false);
const savingHeld = ref(false);
const activeHeldOrderId = ref<number | null>(null);

// 购物车
const draftItems = ref<DraftItem[]>([]);

// 单件配置抽屉
const itemConfigVisible = ref(false);
const editingCategory = ref<CategoryVO | null>(null);
const uploadingPhoto = ref(false);
const itemForm = reactive({
  serviceTypeId: 0,
  serviceTypeName: '',
  defaultDays: 3,
  priceMode: 'piece' as PriceMode,
  unitPrice: 0,
  memberPrice: null as number | null,
  allowDiscount: true,
  qtyNum: 1,
  qtyText: '1',
  selectedAddonIds: [] as number[],
  color: '',
  defects: [] as string[],
  photos: [] as DraftPhoto[],
  memberCardId: null as number | null,
  remark: ''
});

// 结算抽屉
const checkoutVisible = ref(false);
const submittingOrder = ref(false);
const expectedPickupDate = ref(dayjs().add(3, 'day').format('YYYY-MM-DD'));
const orderRemark = ref('');
const orderDiscountYuan = ref('');
const authDialogVisible = ref(false);
const payMode = ref<'single' | 'mixed' | 'later'>('single');
const singlePayMethod = ref<PayMethod>('wechat');
const mixedPay1 = reactive<{ method: PayMethod; yuan: string }>({ method: 'balance', yuan: '' });
const mixedPay2 = reactive<{ method: PayMethod; yuan: string }>({ method: 'wechat', yuan: '' });

const colorDicts = computed(() => catalog.value?.dicts.filter((d) => d.type === 'color') ?? []);
const defectDicts = computed(() => catalog.value?.dicts.filter((d) => d.type === 'defect') ?? []);
const activeMemberCards = computed(() =>
  memberCards.value.filter((c) => c.status === 'active' && c.remainingTimes > 0)
);

const visibleCategories = computed(() => {
  if (!catalog.value) return [];
  if (activeGroupKey.value === 'common') {
    const commons = catalog.value.categories.filter((c) => c.isCommon);
    return commons.length > 0 ? commons : catalog.value.categories.slice(0, 12);
  }
  const gid = Number(activeGroupKey.value);
  return catalog.value.categories.filter((c) => c.groupId === gid);
});

const editingServiceOptions = computed(() => {
  if (!catalog.value || !editingCategory.value) return [];
  const prices = catalog.value.prices.filter((p) => p.categoryId === editingCategory.value!.id);
  return prices.map((p) => {
    const st = catalog.value!.serviceTypes.find((s) => s.id === p.serviceTypeId);
    return {
      serviceTypeId: p.serviceTypeId,
      serviceTypeName: st?.name ?? `服务#${p.serviceTypeId}`,
      defaultDays: st?.defaultDays ?? 3,
      allowDiscount: (editingCategory.value?.allowDiscount ?? true) && (st?.allowDiscount ?? true),
      priceMode: p.priceMode,
      price: p.price,
      memberPrice: p.memberPrice
    };
  });
});

const pricing = computed(() =>
  calculateOrderPricing({
    items: draftItems.value.map((it) => ({
      unitPrice: it.unitPrice,
      priceMode: it.priceMode,
      quantityX100: it.quantityX100,
      addons: it.addons,
      allowDiscount: it.allowDiscount,
      memberPrice: it.memberPrice,
      useMemberCard: Boolean(it.memberCardId)
    })),
    isMember: Boolean(selectedMember.value),
    memberDiscountPermille: selectedMember.value?.discountRate ?? 1000,
    orderDiscountFen: safeYuanToFen(orderDiscountYuan.value),
    roundOffRule: settings.value?.roundOffRule ?? 'none'
  })
);

const payMethodOptions = computed(() => {
  const balance = selectedMember.value?.totalBalance ?? 0;
  return [
    { value: 'wechat' as PayMethod, label: '微信', sub: '', disabled: false },
    { value: 'alipay' as PayMethod, label: '支付宝', sub: '', disabled: false },
    { value: 'cash' as PayMethod, label: '现金', sub: '', disabled: false },
    {
      value: 'balance' as PayMethod,
      label: '会员余额',
      sub: selectedMember.value ? `余 ¥${fenToYuan(balance)}` : '未选会员',
      disabled: !selectedMember.value || balance <= 0
    }
  ];
});

function safeYuanToFen(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  try {
    return Math.max(0, yuanToFen(trimmed));
  } catch {
    return 0;
  }
}

const mixedDiffFen = computed(() => {
  const sum = safeYuanToFen(mixedPay1.yuan) + safeYuanToFen(mixedPay2.yuan);
  return pricing.value.payableAmount - sum;
});

function getCategoryMinPriceText(categoryId: number): string {
  if (!catalog.value) return '';
  const list = catalog.value.prices.filter((p) => p.categoryId === categoryId);
  if (list.length === 0) return '未定价';
  const min = Math.min(...list.map((p) => p.price));
  return `¥${fenToYuan(min)} 起`;
}

function priceModeUnit(mode: PriceMode): string {
  if (mode === 'sqm') return '平方米';
  if (mode === 'kg') return '公斤';
  if (mode === 'pair') return '双';
  return '件';
}

function formatQtyLabel(qtyX100: number, mode: PriceMode): string {
  const val = qtyX100 % 100 === 0 ? String(qtyX100 / 100) : (qtyX100 / 100).toFixed(2);
  return `${val}${priceModeUnit(mode)}`;
}

async function loadCatalog(): Promise<void> {
  loadingCatalog.value = true;
  try {
    const [catData, settingData] = await Promise.all([
      mobileApi.rpc<FullCatalogVO>(IPC_CHANNELS.CATALOG_GET_FULL, { includeDisabled: false }),
      mobileApi.rpc<AppSettings>(IPC_CHANNELS.SETTING_GET_ALL)
    ]);
    catalog.value = catData;
    settings.value = settingData;
  } catch (err) {
    showFailToast((err as Error).message || '加载价格表失败');
  } finally {
    loadingCatalog.value = false;
  }
}

let searchTimer: number | undefined;
function searchMembers(val: string): void {
  window.clearTimeout(searchTimer);
  const kw = val.trim();
  if (!kw) {
    memberResults.value = [];
    return;
  }
  searchTimer = window.setTimeout(async () => {
    try {
      memberResults.value = await mobileApi.rpc<MemberVO[]>(IPC_CHANNELS.MEMBER_SEARCH_QUICK, {
        keyword: kw,
        limit: 10
      });
    } catch {
      memberResults.value = [];
    }
  }, 220);
}

async function pickMember(m: MemberVO): Promise<void> {
  selectedMember.value = m;
  customerName.value = m.name;
  customerPhone.value = m.phone;
  memberPopupVisible.value = false;
  try {
    const detail = await mobileApi.rpc<MemberDetailVO>(IPC_CHANNELS.MEMBER_DETAIL, { id: m.id });
    memberCards.value = detail.cards ?? [];
  } catch {
    memberCards.value = [];
  }
}

function clearSelectedMember(): void {
  selectedMember.value = null;
  memberCards.value = [];
  customerName.value = '';
  customerPhone.value = '';
  for (const it of draftItems.value) {
    it.memberCardId = null;
  }
}

async function loadHeldOrders(): Promise<void> {
  try {
    heldOrders.value = await mobileApi.rpc<HeldOrderVO[]>(IPC_CHANNELS.HELD_LIST);
  } catch {
    heldOrders.value = [];
  }
}

async function openHeldDrawer(): Promise<void> {
  await loadHeldOrders();
  heldDrawerVisible.value = true;
}

async function saveCurrentAsHeld(): Promise<void> {
  if (draftItems.value.length === 0) return;
  savingHeld.value = true;
  try {
    const payload = {
      id: activeHeldOrderId.value ?? undefined,
      customerName: selectedMember.value?.name || customerName.value.trim() || '散客',
      customerPhone: selectedMember.value?.phone || customerPhone.value.trim(),
      itemCount: draftItems.value.length,
      dataJson: JSON.stringify({
        source: 'mobile',
        memberId: selectedMember.value?.id ?? null,
        customerName: selectedMember.value?.name || customerName.value.trim(),
        customerPhone: selectedMember.value?.phone || customerPhone.value.trim(),
        draftItems: draftItems.value,
        items: draftItems.value,
        orderRemark: orderRemark.value
      })
    };
    await mobileApi.rpc(IPC_CHANNELS.HELD_SAVE, payload);
    draftItems.value = [];
    activeHeldOrderId.value = null;
    selectedMember.value = null;
    memberCards.value = [];
    customerName.value = '';
    customerPhone.value = '';
    orderRemark.value = '';
    showSuccessToast('已挂单暂存（电脑与手机均可调出）');
    await loadHeldOrders();
  } catch (err) {
    showFailToast((err as Error).message || '挂单失败');
  } finally {
    savingHeld.value = false;
  }
}

async function restoreHeldOrder(h: HeldOrderVO): Promise<void> {
  try {
    const parsed = JSON.parse(h.dataJson) as {
      memberId?: number | null;
      customerName?: string;
      customerPhone?: string;
      items?: DraftItem[];
      draftItems?: DraftItem[];
      orderRemark?: string;
    };
    const rawItems = Array.isArray(parsed.draftItems)
      ? parsed.draftItems
      : Array.isArray(parsed.items)
        ? parsed.items
        : [];
    draftItems.value = rawItems.map((it, idx) => ({
          ...it,
          uid: it.uid || `${Date.now()}-${idx}`,
          memberCardId: it.memberCardId ?? null,
          photoPaths: it.photoPaths ?? [],
          defects: it.defects ?? [],
          addons: it.addons ?? []
        }));
    customerName.value = parsed.customerName || h.customerName || '';
    customerPhone.value = parsed.customerPhone || h.customerPhone || '';
    orderRemark.value = parsed.orderRemark || '';
    activeHeldOrderId.value = h.id;

    if (parsed.memberId) {
      try {
        const mDetail = await mobileApi.rpc<MemberDetailVO>(IPC_CHANNELS.MEMBER_DETAIL, {
          id: parsed.memberId
        });
        selectedMember.value = mDetail;
        memberCards.value = mDetail.cards ?? [];
      } catch {
        selectedMember.value = null;
        memberCards.value = [];
      }
    } else {
      selectedMember.value = null;
      memberCards.value = [];
    }

    heldDrawerVisible.value = false;
    showSuccessToast(`已恢复 ${h.customerName || '散客'} 的挂单`);
  } catch {
    showFailToast('该挂单数据格式无法解析');
  }
}

async function deleteHeldOrder(id: number): Promise<void> {
  try {
    await mobileApi.rpc(IPC_CHANNELS.HELD_DELETE, { id });
    if (activeHeldOrderId.value === id) {
      activeHeldOrderId.value = null;
    }
    showSuccessToast('已删除挂单');
    await loadHeldOrders();
  } catch (err) {
    showFailToast((err as Error).message || '删除挂单失败');
  }
}

function confirmGuest(): void {
  memberPopupVisible.value = false;
}

function openCategoryConfig(cat: CategoryVO): void {
  editingCategory.value = cat;
  const opts = catalog.value?.prices.filter((p) => p.categoryId === cat.id) ?? [];
  if (opts.length === 0) {
    showFailToast('该品类暂未配置价格，请在电脑端价格表设置');
    return;
  }
  const first = editingServiceOptions.value[0];
  itemForm.serviceTypeId = first.serviceTypeId;
  itemForm.serviceTypeName = first.serviceTypeName;
  itemForm.defaultDays = first.defaultDays;
  itemForm.priceMode = first.priceMode;
  itemForm.unitPrice = first.price;
  itemForm.memberPrice = first.memberPrice;
  itemForm.allowDiscount = first.allowDiscount;
  itemForm.qtyNum = 1;
  itemForm.qtyText = '1';
  itemForm.selectedAddonIds = [];
  itemForm.color = '';
  itemForm.defects = [];
  itemForm.photos = [];
  itemForm.memberCardId = null;
  itemForm.remark = '';
  itemConfigVisible.value = true;
}

function selectServiceOption(opt: (typeof editingServiceOptions.value)[number]): void {
  itemForm.serviceTypeId = opt.serviceTypeId;
  itemForm.serviceTypeName = opt.serviceTypeName;
  itemForm.defaultDays = opt.defaultDays;
  itemForm.priceMode = opt.priceMode;
  itemForm.unitPrice = opt.price;
  itemForm.memberPrice = opt.memberPrice;
  itemForm.allowDiscount = opt.allowDiscount;
}

function toggleAddon(id: number): void {
  const idx = itemForm.selectedAddonIds.indexOf(id);
  if (idx >= 0) itemForm.selectedAddonIds.splice(idx, 1);
  else itemForm.selectedAddonIds.push(id);
}

function toggleDefect(name: string): void {
  const idx = itemForm.defects.indexOf(name);
  if (idx >= 0) itemForm.defects.splice(idx, 1);
  else itemForm.defects.push(name);
}

async function handlePhotoCapture(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  uploadingPhoto.value = true;
  try {
    const dataUrl = await compressImageFileToDataUrl(file);
    const tempKey = `m${Date.now()}`;
    const seq = itemForm.photos.length + 1;
    const saved = await mobileApi.rpc<{ relativePath: string }>(IPC_CHANNELS.PHOTO_SAVE, {
      dataUrl,
      tempKey,
      seq
    });
    itemForm.photos.push({
      relativePath: saved.relativePath,
      previewUrl: dataUrl
    });
    showSuccessToast('照片已同步保存到电脑');
  } catch (err) {
    showFailToast((err as Error).message || '拍照上传失败');
  } finally {
    uploadingPhoto.value = false;
  }
}

function removeItemPhoto(idx: number): void {
  itemForm.photos.splice(idx, 1);
}

function confirmAddItem(): void {
  if (!editingCategory.value || !catalog.value) return;
  let qtyX100 = 100;
  if (itemForm.priceMode === 'piece' || itemForm.priceMode === 'pair') {
    qtyX100 = Math.max(1, Math.round(itemForm.qtyNum)) * 100;
  } else {
    const parsed = Number(itemForm.qtyText);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      showFailToast('请输入有效的面积或重量');
      return;
    }
    qtyX100 = Math.round(parsed * 100);
  }

  const chosenAddons = catalog.value.addons.filter((a) => itemForm.selectedAddonIds.includes(a.id));
  const isUrgent = chosenAddons.some((a) => a.isUrgent);

  draftItems.value.push({
    uid: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    categoryId: editingCategory.value.id,
    categoryName: editingCategory.value.name,
    serviceTypeId: itemForm.serviceTypeId,
    serviceTypeName: itemForm.serviceTypeName,
    defaultDays: itemForm.defaultDays,
    priceMode: itemForm.priceMode,
    unitPrice: itemForm.unitPrice,
    memberPrice: itemForm.memberPrice,
    allowDiscount: itemForm.allowDiscount,
    quantityX100: qtyX100,
    addons: chosenAddons.map((a) => ({
      id: a.id,
      name: a.name,
      priceType: a.priceType,
      value: a.value
    })),
    color: itemForm.color,
    defects: [...itemForm.defects],
    photoPaths: itemForm.photos.map((p) => p.relativePath),
    isUrgent,
    memberCardId: itemForm.memberCardId,
    remark: itemForm.remark.trim()
  });

  itemConfigVisible.value = false;
  showSuccessToast(`已加入 ${editingCategory.value.name}`);
}

function removeDraftItem(idx: number): void {
  draftItems.value.splice(idx, 1);
}

function clearCart(): void {
  draftItems.value = [];
}

function openCheckoutSheet(): void {
  if (draftItems.value.length === 0) return;
  orderDiscountYuan.value = '';
  const maxDays = Math.max(...draftItems.value.map((i) => (i.isUrgent ? 1 : i.defaultDays)), 1);
  expectedPickupDate.value = dayjs().add(maxDays, 'day').format('YYYY-MM-DD');

  if (selectedMember.value && selectedMember.value.totalBalance >= pricing.value.payableAmount) {
    payMode.value = 'single';
    singlePayMethod.value = 'balance';
  } else {
    payMode.value = 'single';
    singlePayMethod.value = 'wechat';
  }

  // 预设混合支付默认值
  if (selectedMember.value && selectedMember.value.totalBalance > 0) {
    mixedPay1.method = 'balance';
    const firstPart = Math.min(selectedMember.value.totalBalance, pricing.value.payableAmount);
    mixedPay1.yuan = fenToYuan(firstPart);
    mixedPay2.method = 'wechat';
    mixedPay2.yuan = fenToYuan(Math.max(0, pricing.value.payableAmount - firstPart));
  } else {
    mixedPay1.method = 'wechat';
    mixedPay1.yuan = '';
    mixedPay2.method = 'cash';
    mixedPay2.yuan = '';
  }

  checkoutVisible.value = true;
}

function fillRemainingToSecond(): void {
  const firstFen = safeYuanToFen(mixedPay1.yuan);
  const remain = Math.max(0, pricing.value.payableAmount - firstFen);
  mixedPay2.yuan = fenToYuan(remain);
}

async function submitOrder(authToken?: string): Promise<void> {
  if (draftItems.value.length === 0) return;

  const payable = pricing.value.payableAmount;
  const payments: PaymentEntryDTO[] = [];

  if (payMode.value === 'single') {
    if (singlePayMethod.value === 'balance') {
      if (!selectedMember.value || selectedMember.value.totalBalance < payable) {
        showFailToast('会员余额不足，请切换混合支付或其他方式');
        return;
      }
    }
    if (payable > 0) {
      payments.push({ payMethod: singlePayMethod.value, amount: payable });
    }
  } else if (payMode.value === 'mixed') {
    const a1 = safeYuanToFen(mixedPay1.yuan);
    const a2 = safeYuanToFen(mixedPay2.yuan);
    if (a1 <= 0 || a2 <= 0) {
      showFailToast('混合支付需填写两项大于 0 的金额');
      return;
    }
    if (mixedPay1.method === mixedPay2.method) {
      showFailToast('混合支付请选择两种不同的支付方式');
      return;
    }
    if (a1 + a2 !== payable) {
      showFailToast('混合支付金额合计必须等于应收金额');
      return;
    }
    const balanceNeed =
      (mixedPay1.method === 'balance' ? a1 : 0) + (mixedPay2.method === 'balance' ? a2 : 0);
    if (balanceNeed > 0 && (!selectedMember.value || selectedMember.value.totalBalance < balanceNeed)) {
      showFailToast('会员余额不足以支付所填余额部分');
      return;
    }
    payments.push({ payMethod: mixedPay1.method, amount: a1 });
    payments.push({ payMethod: mixedPay2.method, amount: a2 });
  }

  const dto: CreateOrderDTO = {
    memberId: selectedMember.value?.id ?? null,
    customerName: selectedMember.value?.name || customerName.value.trim() || '散客',
    customerPhone: selectedMember.value?.phone || customerPhone.value.trim(),
    items: draftItems.value.map((it) => ({
      categoryId: it.categoryId,
      serviceTypeId: it.serviceTypeId,
      priceMode: it.priceMode,
      unitPrice: it.unitPrice,
      quantityX100: it.quantityX100,
      addons: it.addons,
      color: it.color || null,
      defects: it.defects,
      accessories: [],
      photoPaths: it.photoPaths,
      isUrgent: it.isUrgent,
      memberCardId: it.memberCardId,
      remark: it.remark || null
    })),
    orderDiscountFen: safeYuanToFen(orderDiscountYuan.value) || undefined,
    roundOffRule: settings.value?.roundOffRule ?? 'none',
    expectedPayableAmount: payable,
    payments,
    expectedPickupDate: expectedPickupDate.value,
    remark: orderRemark.value.trim() || null,
    heldOrderId: activeHeldOrderId.value,
    authToken
  };

  submittingOrder.value = true;
  try {
    const res = await mobileApi.rpc<{ order: OrderDetailVO; printQueued: boolean }>(
      IPC_CHANNELS.ORDER_CREATE,
      dto
    );
    checkoutVisible.value = false;
    draftItems.value = [];
    orderRemark.value = '';
    orderDiscountYuan.value = '';
    activeHeldOrderId.value = null;
    selectedMember.value = null;
    memberCards.value = [];
    customerName.value = '';
    customerPhone.value = '';
    void loadHeldOrders();

    emit('order-created', res.order);
    await showConfirmDialog({
      title: '开单成功',
      message: `订单号：${res.order.orderNo}\n应收：¥${fenToYuan(res.order.payableAmount)}，实收：¥${fenToYuan(res.order.paidAmount)}`,
      confirmButtonText: '电脑打小票',
      cancelButtonText: '继续开单'
    })
      .then(async () => {
        try {
          await mobileApi.rpc(IPC_CHANNELS.PRINTER_PRINT_RECEIPT, {
            orderId: res.order.id,
            isReprint: false
          });
          showSuccessToast('已发送小票到电脑打印机');
        } catch (printErr) {
          showFailToast((printErr as Error).message || '电脑端打印失败');
        }
      })
      .catch(() => undefined);
  } catch (err) {
    if (err instanceof ApiClientError && err.code === 'AUTH_004') {
      authDialogVisible.value = true;
      return;
    }
    showFailToast((err as Error).message || '开单失败');
  } finally {
    submittingOrder.value = false;
  }
}

function onDiscountAuthorized(token: string): void {
  void submitOrder(token);
}

onMounted(() => {
  void Promise.all([loadCatalog(), loadHeldOrders()]);
});
</script>

<style scoped>
.receive-page {
  padding: 12px 12px 92px;
}

.customer-card {
  margin-bottom: 12px;
  padding: 12px 14px;
}

.customer-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.customer-info {
  flex: 1;
  min-width: 0;
}

.customer-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
}

.customer-sub {
  margin-top: 4px;
  font-size: 12px;
  color: #64748b;
}

.loading-box {
  padding: 36px 0;
  text-align: center;
}

.category-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 10px;
}

.cat-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px 8px;
  text-align: center;
}

.cat-card:active {
  background: #f0fdfa;
  border-color: #0f766e;
}

.cat-name {
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
  margin-bottom: 4px;
}

.cat-price {
  font-size: 12px;
  color: #0f766e;
}

.cart-section {
  margin-top: 14px;
  padding: 12px 14px;
}

.cart-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 8px;
}

.cart-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-top: 1px solid #f1f5f9;
  gap: 8px;
}

.cart-item-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
}

.cart-item-meta {
  font-size: 12px;
  color: #64748b;
  margin-top: 3px;
}

.cart-item-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cart-price {
  font-size: 15px;
  font-weight: 700;
  color: #0f766e;
}

.checkout-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: calc(50px + env(safe-area-inset-bottom));
  background: #ffffff;
  border-top: 1px solid #e2e8f0;
  padding: 8px 14px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  z-index: 20;
}

.checkout-amount {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 13px;
}

.checkout-amount strong {
  font-size: 20px;
  color: #0f766e;
}

.checkout-sub {
  font-size: 11px;
  color: #64748b;
}

.checkout-btn {
  min-width: 110px;
}

.sheet-wrap {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 14px 16px;
}

.sheet-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 16px;
  font-weight: 600;
  padding-bottom: 10px;
  border-bottom: 1px solid #f1f5f9;
}

.sheet-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 10px 0;
}

.sheet-footer {
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
}

.selected-member-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #f0fdfa;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 13px;
  margin-bottom: 10px;
}

.member-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.member-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #f8fafc;
  padding: 10px 12px;
  border-radius: 10px;
}

.m-name {
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 6px;
}

.m-sub {
  font-size: 12px;
  color: #64748b;
  margin-top: 3px;
}

.guest-box {
  background: #f8fafc;
  border-radius: 12px;
  padding: 12px;
}

.sub-title {
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  margin-bottom: 8px;
}

.mt-12 {
  margin-top: 12px;
}

.form-label {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin: 12px 0 8px;
}

.chip-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.chip-btn {
  border: 1.5px solid #cbd5e1;
  border-radius: 10px;
  padding: 8px 6px;
  background: #ffffff;
  font-size: 13px;
  color: #0f172a;
}

.chip-btn.active {
  border-color: #0f766e;
  background: #f0fdfa;
  color: #0f766e;
  font-weight: 600;
}

.chip-btn small {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: #64748b;
}

.qty-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.unit-price-hint {
  font-size: 13px;
  color: #0f766e;
  font-weight: 600;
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
  padding: 5px 12px;
  font-size: 12px;
  color: #334155;
}

.tag-chip.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
}

.photo-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.photo-thumb {
  position: relative;
  width: 76px;
  height: 76px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid #e2e8f0;
}

.photo-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.photo-del {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.72);
  color: #ffffff;
  font-size: 14px;
  line-height: 20px;
  text-align: center;
}

.photo-add-btn {
  width: 76px;
  height: 76px;
  border: 1.5px dashed #94a3b8;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: #475569;
  font-size: 11px;
  background: #f8fafc;
}

.pay-summary-box {
  background: #f0fdfa;
  border: 1px solid #99f6e4;
  border-radius: 12px;
  padding: 14px;
  text-align: center;
  margin-bottom: 10px;
}

.pay-total-label {
  font-size: 12px;
  color: #0f766e;
}

.pay-total-val {
  font-size: 28px;
  font-weight: 700;
  color: #0f766e;
  margin: 4px 0;
}

.pay-total-sub {
  font-size: 12px;
  color: #475569;
}

.pay-mode-radios {
  margin-bottom: 12px;
}

.pay-method-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.pay-chip {
  border: 1.5px solid #cbd5e1;
  border-radius: 10px;
  padding: 12px 8px;
  background: #ffffff;
  font-size: 14px;
  font-weight: 600;
}

.pay-chip.active {
  border-color: #0f766e;
  background: #f0fdfa;
  color: #0f766e;
}

.pay-chip.disabled {
  opacity: 0.45;
}

.pay-chip small {
  display: block;
  font-weight: 400;
  font-size: 11px;
  color: #64748b;
  margin-top: 3px;
}

.mixed-box {
  background: #f8fafc;
  border-radius: 12px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mixed-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.native-select {
  height: 40px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 0 8px;
  background: #ffffff;
  font-size: 13px;
  min-width: 110px;
}

.mixed-input {
  flex: 1;
  padding: 6px 10px;
  border-radius: 8px;
}

.mixed-hint {
  font-size: 12px;
  color: #dc2626;
  text-align: center;
}

.mixed-hint.ok {
  color: #0f766e;
  font-weight: 600;
}

.later-hint {
  background: #fffbeb;
  color: #b45309;
  padding: 12px;
  border-radius: 10px;
  font-size: 13px;
}

.customer-btns {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.checkout-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.held-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 12px;
  background: #f8fafc;
  border-radius: 10px;
  margin-bottom: 8px;
}

.held-main {
  flex: 1;
}

.held-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
}

.held-btns {
  display: flex;
  gap: 6px;
}

.checkout-preview-card {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 10px 12px;
  margin-bottom: 10px;
}

.preview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  padding-bottom: 6px;
  border-bottom: 1px dashed #cbd5e1;
}

.preview-customer {
  color: #0f766e;
  font-weight: 600;
}

.preview-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 7px 0;
  border-bottom: 1px solid #f1f5f9;
}

.preview-row:last-child {
  border-bottom: none;
  padding-bottom: 2px;
}

.preview-name {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.preview-meta {
  font-size: 11px;
  color: #64748b;
  margin-top: 2px;
}

.preview-price {
  font-size: 14px;
  font-weight: 700;
  color: #0f766e;
  flex-shrink: 0;
}
</style>
