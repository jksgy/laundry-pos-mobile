<template>
  <div class="receive-page">
    <!-- 左侧：顾客信息 + 品类网格 -->
    <div class="left-panel">
      <el-card shadow="never" class="customer-card">
        <div class="customer-row">
          <el-autocomplete
            v-model="customerPhone"
            :fetch-suggestions="queryMemberSuggestions"
            placeholder="输入手机号(4位起联想会员)或留空"
            :trigger-on-focus="false"
            clearable
            style="width: 245px"
            @select="onSelectMemberSuggestion"
          >
            <template #default="{ item }">
              <div class="member-opt">
                <span>{{ item.name }}（{{ item.phone }}）</span>
                <span class="member-opt-sub">{{ item.levelName }} · 余额 {{ formatMoney(item.totalBalance) }}</span>
              </div>
            </template>
          </el-autocomplete>
          <el-input
            v-model="customerName"
            placeholder="顾客姓名"
            clearable
            style="width: 135px"
          />
          <el-button
            v-if="!selectedMember && isFullPhone"
            type="success"
            plain
            @click="quickCreateMember"
          >
            转为会员
          </el-button>
          <el-button
            :type="mobileHeldCount > 0 ? 'warning' : heldList.length > 0 ? 'primary' : 'default'"
            :plain="heldList.length === 0"
            @click="openHeldDialog"
          >
            取挂单 ({{ heldList.length }}){{ mobileHeldCount > 0 ? ` · 手机 ${mobileHeldCount}` : '' }}
          </el-button>
          <el-button plain :disabled="draftItems.length === 0" @click="handleHoldOrder">
            暂存挂单
          </el-button>
        </div>

        <div v-if="selectedMember" class="member-banner">
          <div class="member-banner-info">
            <el-tag type="warning" effect="dark" size="small">{{ selectedMember.levelName }}</el-tag>
            <strong>{{ selectedMember.name }}</strong>
            <span>折扣：{{ selectedMember.discountRate === 1000 ? '无' : `${(selectedMember.discountRate / 100).toFixed(1)}折` }}</span>
            <span>余额：<strong>{{ formatMoney(selectedMember.totalBalance) }}</strong>（本金 {{ formatMoney(selectedMember.principalBalance) }} / 赠 {{ formatMoney(selectedMember.giftBalance) }}）</span>
            <span v-if="activeMemberCards.length > 0">
              可用次卡：<strong>{{ activeMemberCards.length }}</strong> 张
            </span>
            <span v-if="authStore.settings.pointsEnabled">积分：{{ selectedMember.points }}</span>
          </div>
          <div class="member-banner-actions">
            <el-button
              v-if="activeMemberCards.length > 0 && draftItems.length > 0"
              size="small"
              type="success"
              plain
              @click="autoMatchMemberCards"
            >
              智能匹配次卡
            </el-button>
            <el-button size="small" link type="danger" @click="clearSelectedMember">取消关联</el-button>
          </div>
        </div>
      </el-card>

      <el-card shadow="never" class="catalog-card">
        <div class="search-row">
          <el-input
            ref="searchInputRef"
            v-model="searchKeyword"
            placeholder="输入拼音首字母或品类名回车快速添加（如 cs -> 衬衫，yrf -> 羽绒服）"
            clearable
            size="large"
            @keyup.enter="handleQuickEnter"
          />
        </div>

        <div class="group-tabs">
          <button
            type="button"
            class="group-chip"
            :class="{ active: activeGroupId === 0 }"
            @click="activeGroupId = 0"
          >
            常用置顶
          </button>
          <button
            v-for="g in catalog?.groups ?? []"
            :key="g.id"
            type="button"
            class="group-chip"
            :class="{ active: activeGroupId === g.id }"
            @click="activeGroupId = g.id"
          >
            {{ g.name }}
          </button>
        </div>

        <div class="category-grid">
          <button
            v-for="cat in visibleCategories"
            :key="cat.id"
            type="button"
            class="cat-btn"
            @click="addItemByCategory(cat)"
          >
            <div class="cat-name">{{ cat.name }}</div>
            <div class="cat-price">{{ getDefaultPriceLabel(cat.id) }}</div>
          </button>
        </div>
      </el-card>
    </div>

    <!-- 右侧：已添加衣物列表 + 底部合计与结算 -->
    <div class="right-panel">
      <el-card shadow="never" class="cart-card">
        <template #header>
          <div class="cart-header">
            <span>已收衣物列表（共 {{ draftItems.length }} 件）</span>
            <div class="cart-actions">
              <el-button
                size="small"
                :disabled="draftItems.length === 0"
                @click="copyLastItem"
              >
                复制上一件
              </el-button>
              <el-button
                size="small"
                type="danger"
                plain
                :disabled="draftItems.length === 0"
                @click="clearDraft"
              >
                清空
              </el-button>
            </div>
          </div>
        </template>

        <div v-if="draftItems.length === 0" class="empty-cart">
          点击左侧品类或输入拼音回车即可快速添加衣物
        </div>

        <div v-else class="item-list">
          <div
            v-for="(item, idx) in draftItems"
            :key="item.uid"
            class="cart-item"
            :class="{ selected: selectedUid === item.uid }"
            @click="openItemDrawer(item)"
          >
            <div class="item-top">
              <span class="item-title">
                <strong>{{ idx + 1 }}.</strong>
                <el-tag v-if="item.isUrgent" type="danger" size="small" class="mr-4">急</el-tag>
                <el-tag v-if="item.memberCardId" type="success" size="small" class="mr-4">
                  次卡抵扣
                </el-tag>
                {{ item.categoryName }} · {{ item.serviceTypeName }}
              </span>
              <span class="item-price">
                {{ formatMoney(pricingResult.items[idx]?.finalAmount ?? 0) }}
              </span>
            </div>
            <div class="item-meta">
              <span v-if="item.priceMode === 'sqm'">面积 {{ (item.quantityX100 / 100).toFixed(2) }}㎡</span>
              <span v-else-if="item.priceMode === 'kg'">重量 {{ (item.quantityX100 / 100).toFixed(2) }}kg</span>
              <span v-if="item.color">颜色: {{ item.color }}</span>
              <span v-if="item.defects.length > 0">瑕疵: {{ item.defects.join('/') }}</span>
              <span v-if="item.addons.length > 0">
                附加: {{ item.addons.map((a) => a.name).join('/') }}
              </span>
              <span v-if="item.photoPaths.length > 0">照片 {{ item.photoPaths.length }} 张</span>
            </div>
            <button type="button" class="del-item-btn" @click.stop="removeItem(idx)">删除</button>
          </div>
        </div>
      </el-card>

      <!-- 底部合计区 -->
      <el-card shadow="never" class="summary-card">
        <div class="summary-meta">
          <div class="pickup-date-row">
            <span>预计取衣日期：</span>
            <el-date-picker
              v-model="expectedPickupDate"
              type="date"
              value-format="YYYY-MM-DD"
              style="width: 160px"
            />
          </div>
          <div class="discount-row">
            <span>整单优惠(元)：</span>
            <el-input
              v-model="orderDiscountYuan"
              placeholder="0"
              style="width: 82px"
              :disabled="!canDiscount && !discountAuthToken"
              @click="maybeRequestDiscountAuth"
            />
          </div>
          <div
            v-if="selectedMember && authStore.settings.pointsEnabled && maxPointsRedeemYuan > 0"
            class="discount-row"
          >
            <el-checkbox v-model="usePointsRedeem">
              积分抵现(最多¥{{ maxPointsRedeemYuan }})
            </el-checkbox>
          </div>
        </div>

        <div class="amount-row">
          <div>
            <div class="amount-sub">
              原价 {{ formatMoney(pricingResult.originalAmount) }}
              <span v-if="pricingResult.memberDiscountAmount > 0">
                ｜会员省 -{{ formatMoney(pricingResult.memberDiscountAmount) }}
              </span>
              <span v-if="pricingResult.cardDeductAmount > 0">
                ｜次卡 -{{ formatMoney(pricingResult.cardDeductAmount) }}
              </span>
              <span v-if="pricingResult.orderDiscountAmount > 0">
                ｜优惠 -{{ formatMoney(pricingResult.orderDiscountAmount) }}
              </span>
              <span v-if="pricingResult.pointsDeductAmount > 0">
                ｜积分 -{{ formatMoney(pricingResult.pointsDeductAmount) }}
              </span>
              <span v-if="pricingResult.roundOffAmount !== 0">
                ｜抹零 {{ formatMoney(pricingResult.roundOffAmount) }}
              </span>
            </div>
            <div class="amount-payable">
              应收：<strong>{{ formatMoney(pricingResult.payableAmount) }}</strong>
            </div>
          </div>

          <el-button
            type="primary"
            size="large"
            class="checkout-btn"
            :disabled="draftItems.length === 0"
            @click="openCheckoutDialog"
          >
            结算收款 (F5)
          </el-button>
        </div>
      </el-card>
    </div>

    <!-- 衣物编辑抽屉 -->
    <el-drawer v-model="drawerVisible" title="编辑衣物详情" size="520px">
      <div v-if="editingItem" class="drawer-form">
        <el-form label-position="top" size="large">
          <el-form-item label="服务类型">
            <div class="tag-group">
              <el-button
                v-for="srv in availableServicesForEditing"
                :key="srv.id"
                :type="editingItem.serviceTypeId === srv.id ? 'primary' : 'default'"
                @click="changeEditingService(srv.id)"
              >
                {{ srv.name }} ({{ formatMoney(srv.price) }})
              </el-button>
            </div>
          </el-form-item>

          <el-form-item label="单价（元）">
            <div class="price-edit-row">
              <el-input
                :model-value="editingPriceYuan"
                :readonly="!canEditPrice && !priceAuthToken"
                style="width: 150px"
                @update:model-value="onEditingPriceInput"
              />
              <el-button
                v-if="!canEditPrice && !priceAuthToken"
                type="warning"
                plain
                @click="requestPriceAuth"
              >
                店长授权改价
              </el-button>
            </div>
          </el-form-item>

          <el-form-item v-if="editingItem.priceMode === 'sqm'" label="窗帘/地毯面积（长 × 宽 自动计算平方米）">
            <div class="area-row">
              <el-input-number v-model="areaLength" :min="0.1" :precision="2" :step="0.5" @change="recalcArea" />
              <span>米 ×</span>
              <el-input-number v-model="areaWidth" :min="0.1" :precision="2" :step="0.5" @change="recalcArea" />
              <span>米 = <strong>{{ (editingItem.quantityX100 / 100).toFixed(2) }} ㎡</strong></span>
            </div>
          </el-form-item>

          <el-form-item v-if="editingItem.priceMode === 'kg'" label="重量（公斤）">
            <el-input-number
              :model-value="editingItem.quantityX100 / 100"
              :min="0.1"
              :precision="2"
              :step="0.5"
              @update:model-value="editingItem.quantityX100 = Math.round(($event || 1) * 100)"
            />
          </el-form-item>

          <el-form-item v-if="selectedMember && activeMemberCards.length > 0" label="次卡抵扣">
            <el-select
              v-model="editingItem.memberCardId"
              clearable
              placeholder="不使用次卡"
              style="width: 100%"
            >
              <el-option
                v-for="c in eligibleCardsForEditing"
                :key="c.id"
                :label="`${c.name}（剩余 ${c.remainingTimes} 次）`"
                :value="c.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="颜色">
            <div class="color-grid">
              <button
                v-for="c in colorDicts"
                :key="c.id"
                type="button"
                class="color-chip"
                :class="{ active: editingItem.color === c.name }"
                @click="editingItem.color = editingItem.color === c.name ? '' : c.name"
              >
                <span class="swatch" :style="{ backgroundColor: c.extra || '#ccc' }" />
                {{ c.name }}
              </button>
            </div>
          </el-form-item>

          <el-form-item label="附加服务">
            <div class="tag-group">
              <el-check-tag
                v-for="addon in catalog?.addons ?? []"
                :key="addon.id"
                :checked="editingItem.addons.some((a) => a.name === addon.name)"
                @change="toggleAddon(addon)"
              >
                {{ addon.name }}
                ({{ addon.priceType === 'percent' ? `+${addon.value / 10}%` : formatMoney(addon.value) }})
              </el-check-tag>
            </div>
          </el-form-item>

          <el-form-item label="瑕疵记录（多选）">
            <div class="tag-group">
              <el-check-tag
                v-for="d in defectDicts"
                :key="d.id"
                :checked="editingItem.defects.includes(d.name)"
                @change="toggleDefect(d.name)"
              >
                {{ d.name }}
              </el-check-tag>
            </div>
            <el-input
              v-model="editingItem.defectRemark"
              placeholder="补充瑕疵位置或说明"
              class="mt-8"
            />
          </el-form-item>

          <el-form-item label="随衣附件（取衣核对）">
            <div class="tag-group">
              <el-check-tag
                v-for="acc in accessoryDicts"
                :key="acc.id"
                :checked="editingItem.accessories.some((a) => a.name === acc.name)"
                @change="toggleAccessory(acc.name)"
              >
                {{ acc.name }}
              </el-check-tag>
            </div>
          </el-form-item>

          <el-form-item label="品牌">
            <el-input v-model="editingItem.brand" placeholder="例如：优衣库、波司登" />
          </el-form-item>

          <el-form-item label="拍照举证">
            <CameraCapture v-model="editingItem.photoPaths" :temp-key="editingItem.uid" />
          </el-form-item>

          <el-form-item label="备注">
            <el-input v-model="editingItem.remark" placeholder="如：领口重点洗、不要上浆" />
          </el-form-item>
        </el-form>
      </div>
    </el-drawer>

    <!-- 结算弹窗 -->
    <el-dialog v-model="checkoutVisible" title="订单结算收款" width="600px" :close-on-click-modal="false">
      <div class="checkout-box">
        <div class="checkout-payable">
          应收金额：<strong>{{ formatMoney(pricingResult.payableAmount) }}</strong>
        </div>

        <el-form label-position="top" size="large">
          <el-form-item label="付款方式">
            <el-radio-group v-model="payMethod">
              <el-radio-button v-if="selectedMember" value="balance">
                会员余额 ({{ formatMoney(selectedMember.totalBalance) }})
              </el-radio-button>
              <el-radio-button value="cash">现金</el-radio-button>
              <el-radio-button value="wechat">微信记账</el-radio-button>
              <el-radio-button value="alipay">支付宝记账</el-radio-button>
              <el-radio-button value="mixed">混合支付</el-radio-button>
              <el-radio-button v-if="authStore.settings.allowCreditOrder" value="credit">
                取衣时付
              </el-radio-button>
            </el-radio-group>
          </el-form-item>

          <!-- 显式多渠道自由组合：混合支付 -->
          <div v-if="payMethod === 'mixed'" class="mixed-manual-box">
            <div v-if="selectedMember" class="mixed-row">
              <span class="mixed-label">
                会员余额
                <small class="sub-muted">（可用 {{ formatMoney(selectedMember.totalBalance) }}）</small>
              </span>
              <el-input-number
                v-model="mixedForm.balanceYuan"
                :min="0"
                :max="Number((Math.min(selectedMember.totalBalance, pricingResult.payableAmount) / 100).toFixed(2))"
                :precision="2"
                :step="10"
              />
              <el-button size="small" plain @click="fillMixedBalanceAll">全扣余额</el-button>
            </div>

            <div class="mixed-row">
              <span class="mixed-label">现金（元）</span>
              <el-input-number v-model="mixedForm.cashYuan" :min="0" :precision="2" :step="10" />
              <el-button size="small" plain @click="fillMixedRemaining('cash')">余款全付</el-button>
            </div>

            <div class="mixed-row">
              <span class="mixed-label">微信记账（元）</span>
              <el-input-number v-model="mixedForm.wechatYuan" :min="0" :precision="2" :step="10" />
              <el-button size="small" plain @click="fillMixedRemaining('wechat')">余款全付</el-button>
            </div>

            <div class="mixed-row">
              <span class="mixed-label">支付宝记账（元）</span>
              <el-input-number v-model="mixedForm.alipayYuan" :min="0" :precision="2" :step="10" />
              <el-button size="small" plain @click="fillMixedRemaining('alipay')">余款全付</el-button>
            </div>

            <div class="mixed-summary" :class="mixedRemainingFen === 0 ? 'ok' : 'warn'">
              <span>已分配：<strong>{{ formatMoney(mixedAllocatedFen) }}</strong></span>
              <span v-if="mixedRemainingFen > 0">
                还差 <strong>{{ formatMoney(mixedRemainingFen) }}</strong>
              </span>
              <span v-else-if="mixedRemainingFen < 0">
                超出应收 <strong>{{ formatMoney(-mixedRemainingFen) }}</strong>
              </span>
              <span v-else>金额已齐平，可确认收款</span>
            </div>
          </div>

          <template v-if="payMethod === 'balance' && selectedMember">
            <el-alert
              v-if="selectedMember.totalBalance >= pricingResult.payableAmount"
              type="success"
              :closable="false"
              :title="`将从会员余额扣除 ${formatMoney(pricingResult.payableAmount)}，预计剩余 ${formatMoney(selectedMember.totalBalance - pricingResult.payableAmount)}`"
            />
            <div v-else class="mixed-pay-box">
              <el-alert
                type="warning"
                :closable="false"
                class="mb-12"
                :title="`会员余额不足，自动启用混合支付：余额扣 ${formatMoney(selectedMember.totalBalance)} + 补差 ${formatMoney(mixedSupplementFen)}`"
              />
              <el-form-item label="差额补付方式">
                <el-radio-group v-model="supplementPayMethod">
                  <el-radio-button value="cash">现金</el-radio-button>
                  <el-radio-button value="wechat">微信记账</el-radio-button>
                  <el-radio-button value="alipay">支付宝记账</el-radio-button>
                </el-radio-group>
              </el-form-item>
              <template v-if="supplementPayMethod === 'cash'">
                <el-form-item label="实收补差现金（元）">
                  <el-input v-model="cashReceivedYuan" size="large" @keyup.enter="confirmCheckout" />
                </el-form-item>
                <div class="change-display">
                  应找零：<strong>{{ formatMoney(cashChangeFen) }}</strong>
                </div>
              </template>
            </div>
          </template>

          <template v-if="payMethod === 'cash'">
            <el-form-item label="实收现金（元）">
              <el-input v-model="cashReceivedYuan" size="large" @keyup.enter="confirmCheckout" />
              <div class="quick-cash">
                <el-button size="small" @click="cashReceivedYuan = fenToYuan(pricingResult.payableAmount)">
                  正好应收
                </el-button>
                <el-button size="small" @click="cashReceivedYuan = '50.00'">¥50</el-button>
                <el-button size="small" @click="cashReceivedYuan = '100.00'">¥100</el-button>
                <el-button size="small" @click="cashReceivedYuan = '200.00'">¥200</el-button>
              </div>
            </el-form-item>
            <div class="change-display">
              应找零：<strong>{{ formatMoney(cashChangeFen) }}</strong>
            </div>
          </template>
        </el-form>
      </div>

      <template #footer>
        <el-button @click="checkoutVisible = false">取消</el-button>
        <el-button type="primary" :loading="submittingOrder" @click="confirmCheckout">
          确认收款并开单
        </el-button>
      </template>
    </el-dialog>

    <!-- 挂单列表弹窗 -->
    <el-dialog v-model="heldDialogVisible" title="暂存挂单列表" width="760px">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px">
        <span style="font-size: 13px; color: #64748b">
          绿色高亮行表示来自「手机端」的挂单，点「恢复」可直接调入电脑前台结账
        </span>
        <el-button size="small" @click="loadHeldList">刷新列表</el-button>
      </div>
      <el-table :data="heldList" border :row-class-name="heldRowClassName">
        <el-table-column label="来源" width="105" align="center">
          <template #default="scope">
            <el-tag v-if="isMobileHeld(scope.row as HeldOrderVO)" type="success" effect="dark">
              📱 手机端
            </el-tag>
            <el-tag v-else type="info">💻 电脑端</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="customerName" label="顾客" width="105" />
        <el-table-column prop="customerPhone" label="手机号" width="125" />
        <el-table-column prop="itemCount" label="件数" width="65" align="center" />
        <el-table-column prop="createdAt" label="挂单时间" width="165" />
        <el-table-column label="操作">
          <template #default="scope">
            <el-button size="small" type="primary" @click="restoreHeld(scope.row as HeldOrderVO)">
              恢复
            </el-button>
            <el-button size="small" type="danger" plain @click="deleteHeld(scope.row.id)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>

    <!-- 店长临时授权弹窗 -->
    <AuthorizeDialog
      v-model="authDialogVisible"
      :permission="authDialogPermission"
      @authorized="onAuthorized"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import dayjs from 'dayjs';
import { ElMessage } from 'element-plus';
import { catalogApi, heldApi, memberApi, orderApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { useHotkeys } from '@renderer/composables/useHotkeys';
import { playTone } from '@renderer/composables/useSound';
import CameraCapture from '@renderer/components/CameraCapture.vue';
import AuthorizeDialog from '@renderer/components/AuthorizeDialog.vue';
import { fenToYuan, formatMoney, yuanToFen } from '@shared/money';
import { calculateOrderPricing, type PriceMode, type PricingAddonInput } from '@shared/pricing';
import { matchCardsForItems, type MemberDetailVO, type MemberVO } from '@shared/member';
import { PERMISSIONS, type Permission } from '@shared/permissions';
import type { AddonServiceVO, CategoryVO, FullCatalogVO } from '@shared/catalog';
import type { AuthorizeResultVO } from '@shared/ipc';
import type { HeldOrderVO, ItemAccessoryInput, PayMethod } from '@shared/order';

interface DraftItem {
  uid: string;
  categoryId: number;
  categoryName: string;
  serviceTypeId: number;
  serviceTypeName: string;
  priceMode: PriceMode;
  unitPrice: number;
  priceEdited: boolean;
  quantityX100: number;
  addons: PricingAddonInput[];
  allowDiscount: boolean;
  color: string;
  brand: string;
  defects: string[];
  defectRemark: string;
  accessories: ItemAccessoryInput[];
  photoPaths: string[];
  isUrgent: boolean;
  memberCardId: number | null;
  remark: string;
}

const authStore = useAuthStore();
const canEditPrice = computed(() => authStore.can(PERMISSIONS.ORDER_EDIT_PRICE));
const canDiscount = computed(() => authStore.can(PERMISSIONS.ORDER_DISCOUNT));

const catalog = ref<FullCatalogVO | null>(null);
const activeGroupId = ref<number>(0); // 0=常用置顶
const searchKeyword = ref('');
const customerPhone = ref('');
const customerName = ref('');
const selectedMember = ref<MemberDetailVO | null>(null);
const usePointsRedeem = ref(false);
const draftItems = ref<DraftItem[]>([]);
const selectedUid = ref<string | null>(null);
const orderDiscountYuan = ref('');
const expectedPickupDate = ref(dayjs().add(3, 'day').format('YYYY-MM-DD'));
const currentHeldId = ref<number | null>(null);
const heldList = ref<HeldOrderVO[]>([]);
const heldDialogVisible = ref(false);

const drawerVisible = ref(false);
const editingItem = ref<DraftItem | null>(null);
const editingPriceYuan = ref('0.00');
const areaLength = ref(2);
const areaWidth = ref(2);

const checkoutVisible = ref(false);
const payMethod = ref<'balance' | 'cash' | 'wechat' | 'alipay' | 'mixed' | 'credit'>('cash');
const supplementPayMethod = ref<'cash' | 'wechat' | 'alipay'>('cash');
const cashReceivedYuan = ref('0.00');
const mixedForm = ref({
  balanceYuan: 0,
  cashYuan: 0,
  wechatYuan: 0,
  alipayYuan: 0
});
const submittingOrder = ref(false);

const authDialogVisible = ref(false);
const authDialogPermission = ref<Permission>(PERMISSIONS.ORDER_EDIT_PRICE);
const priceAuthToken = ref<string | undefined>(undefined);
const discountAuthToken = ref<string | undefined>(undefined);

const colorDicts = computed(() => catalog.value?.dicts.filter((d) => d.type === 'color') ?? []);
const defectDicts = computed(() => catalog.value?.dicts.filter((d) => d.type === 'defect') ?? []);
const accessoryDicts = computed(
  () => catalog.value?.dicts.filter((d) => d.type === 'accessory') ?? []
);

const visibleCategories = computed(() => {
  if (!catalog.value) return [];
  const kw = searchKeyword.value.trim().toLowerCase();
  if (kw) {
    return catalog.value.categories.filter(
      (c) => c.name.toLowerCase().includes(kw) || c.pinyin.toLowerCase().includes(kw)
    );
  }
  if (activeGroupId.value === 0) {
    return catalog.value.categories.filter((c) => c.isCommon);
  }
  return catalog.value.categories.filter((c) => c.groupId === activeGroupId.value);
});

const isFullPhone = computed(() => /^1\d{10}$/.test(customerPhone.value.trim()));

const activeMemberCards = computed(() => {
  if (!selectedMember.value) return [];
  const today = dayjs().format('YYYY-MM-DD');
  return selectedMember.value.cards.filter(
    (c) => c.status === 'active' && c.remainingTimes > 0 && (!c.expiresAt || c.expiresAt >= today)
  );
});

const eligibleCardsForEditing = computed(() => {
  if (!editingItem.value) return [];
  const it = editingItem.value;
  return activeMemberCards.value.filter(
    (c) =>
      c.applicableRules.length === 0 ||
      c.applicableRules.some(
        (r) => r.categoryId === it.categoryId && (!r.serviceTypeId || r.serviceTypeId === it.serviceTypeId)
      )
  );
});

const maxPointsRedeemYuan = computed(() => {
  if (!selectedMember.value || !authStore.settings.pointsEnabled) return 0;
  const rate = authStore.settings.pointsPerYuanRedeem || 100;
  return Math.floor(selectedMember.value.points / rate);
});

const pointsDeductFen = computed(() => {
  if (!usePointsRedeem.value || !selectedMember.value || maxPointsRedeemYuan.value <= 0) return 0;
  return maxPointsRedeemYuan.value * 100;
});

const orderDiscountFen = computed(() => {
  const raw = orderDiscountYuan.value.trim();
  if (!raw) return 0;
  try {
    return Math.max(0, yuanToFen(raw));
  } catch {
    return 0;
  }
});

const pricingResult = computed(() =>
  calculateOrderPricing({
    items: draftItems.value.map((i) => {
      const priceRow = catalog.value?.prices.find(
        (p) => p.categoryId === i.categoryId && p.serviceTypeId === i.serviceTypeId
      );
      return {
        unitPrice: i.unitPrice,
        priceMode: i.priceMode,
        quantityX100: i.quantityX100,
        addons: i.addons,
        allowDiscount: i.allowDiscount,
        memberPrice: priceRow?.memberPrice ?? null,
        useMemberCard: Boolean(i.memberCardId)
      };
    }),
    isMember: Boolean(selectedMember.value),
    memberDiscountPermille: selectedMember.value?.discountRate ?? 1000,
    orderDiscountFen: orderDiscountFen.value,
    pointsDeductFen: pointsDeductFen.value,
    roundOffRule: authStore.settings.roundOffRule
  })
);

const mixedSupplementFen = computed(() => {
  if (!selectedMember.value) return pricingResult.value.payableAmount;
  return Math.max(0, pricingResult.value.payableAmount - selectedMember.value.totalBalance);
});

const mixedAllocatedFen = computed(() => {
  const b = selectedMember.value ? yuanToFen(mixedForm.value.balanceYuan || 0) : 0;
  const c = yuanToFen(mixedForm.value.cashYuan || 0);
  const w = yuanToFen(mixedForm.value.wechatYuan || 0);
  const a = yuanToFen(mixedForm.value.alipayYuan || 0);
  return b + c + w + a;
});

const mixedRemainingFen = computed(
  () => pricingResult.value.payableAmount - mixedAllocatedFen.value
);

function resetMixedForm(): void {
  const payable = pricingResult.value.payableAmount;
  if (selectedMember.value && selectedMember.value.totalBalance > 0) {
    const balUse = Math.min(selectedMember.value.totalBalance, payable);
    const rest = Math.max(0, payable - balUse);
    mixedForm.value = {
      balanceYuan: Number((balUse / 100).toFixed(2)),
      cashYuan: Number((rest / 100).toFixed(2)),
      wechatYuan: 0,
      alipayYuan: 0
    };
  } else {
    mixedForm.value = {
      balanceYuan: 0,
      cashYuan: Number((payable / 100).toFixed(2)),
      wechatYuan: 0,
      alipayYuan: 0
    };
  }
}

function fillMixedBalanceAll(): void {
  if (!selectedMember.value) return;
  const maxBal = Math.min(selectedMember.value.totalBalance, pricingResult.value.payableAmount);
  mixedForm.value.balanceYuan = Number((maxBal / 100).toFixed(2));
}

function fillMixedRemaining(channel: 'cash' | 'wechat' | 'alipay'): void {
  const currentFieldFen =
    channel === 'cash'
      ? yuanToFen(mixedForm.value.cashYuan || 0)
      : channel === 'wechat'
        ? yuanToFen(mixedForm.value.wechatYuan || 0)
        : yuanToFen(mixedForm.value.alipayYuan || 0);
  const target = Math.max(0, mixedRemainingFen.value + currentFieldFen);
  const targetYuan = Number((target / 100).toFixed(2));
  if (channel === 'cash') mixedForm.value.cashYuan = targetYuan;
  else if (channel === 'wechat') mixedForm.value.wechatYuan = targetYuan;
  else mixedForm.value.alipayYuan = targetYuan;
}

const cashTargetFen = computed(() => {
  if (payMethod.value === 'balance' && supplementPayMethod.value === 'cash') {
    return mixedSupplementFen.value;
  }
  return pricingResult.value.payableAmount;
});

const cashChangeFen = computed(() => {
  try {
    const received = yuanToFen(cashReceivedYuan.value || '0');
    return Math.max(0, received - cashTargetFen.value);
  } catch {
    return 0;
  }
});

const availableServicesForEditing = computed(() => {
  if (!catalog.value || !editingItem.value) return [];
  const catId = editingItem.value.categoryId;
  return catalog.value.prices
    .filter((p) => p.categoryId === catId)
    .map((p) => {
      const srv = catalog.value!.serviceTypes.find((s) => s.id === p.serviceTypeId);
      return {
        id: p.serviceTypeId,
        name: srv?.name ?? '服务',
        price: p.price,
        priceMode: p.priceMode,
        defaultDays: srv?.defaultDays ?? 3
      };
    });
});

function getDefaultPriceForCat(catId: number) {
  if (!catalog.value) return null;
  return catalog.value.prices.find((p) => p.categoryId === catId) ?? null;
}

function getDefaultPriceLabel(catId: number): string {
  const p = getDefaultPriceForCat(catId);
  if (!p) return '未定价';
  const unitMap: Record<PriceMode, string> = { piece: '', sqm: '/㎡', kg: '/kg', pair: '/双' };
  return `${formatMoney(p.price)}${unitMap[p.priceMode]}`;
}

function recalculateExpectedPickupDate(): void {
  if (!catalog.value || draftItems.value.length === 0) {
    expectedPickupDate.value = dayjs()
      .add(authStore.settings.defaultPickupDays || 3, 'day')
      .format('YYYY-MM-DD');
    return;
  }
  let maxDays = 1;
  for (const item of draftItems.value) {
    const srv = catalog.value.serviceTypes.find((s) => s.id === item.serviceTypeId);
    const days = item.isUrgent ? 1 : (srv?.defaultDays ?? 3);
    if (days > maxDays) maxDays = days;
  }
  expectedPickupDate.value = dayjs().add(maxDays, 'day').format('YYYY-MM-DD');
}

watch(draftItems, () => recalculateExpectedPickupDate(), { deep: true });

function addItemByCategory(cat: CategoryVO): void {
  if (!catalog.value) return;
  const defaultPrice = getDefaultPriceForCat(cat.id);
  const srv = defaultPrice
    ? catalog.value.serviceTypes.find((s) => s.id === defaultPrice.serviceTypeId)
    : catalog.value.serviceTypes[0];

  if (!srv) {
    ElMessage.warning('该品类尚未配置服务价格');
    return;
  }

  const item: DraftItem = {
    uid: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    categoryId: cat.id,
    categoryName: cat.name,
    serviceTypeId: srv.id,
    serviceTypeName: srv.name,
    priceMode: defaultPrice?.priceMode ?? 'piece',
    unitPrice: defaultPrice?.price ?? 0,
    priceEdited: false,
    quantityX100: 100,
    addons: [],
    allowDiscount: cat.allowDiscount && srv.allowDiscount,
    color: '',
    brand: '',
    defects: [],
    defectRemark: '',
    accessories: [],
    photoPaths: [],
    isUrgent: false,
    memberCardId: null,
    remark: ''
  };
  draftItems.value.push(item);
  selectedUid.value = item.uid;
  playTone('scan');
}

function handleQuickEnter(): void {
  if (visibleCategories.value.length > 0) {
    addItemByCategory(visibleCategories.value[0]);
    searchKeyword.value = '';
  }
}

function copyLastItem(): void {
  const last = draftItems.value[draftItems.value.length - 1];
  if (!last) return;
  draftItems.value.push({
    ...last,
    uid: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    addons: [...last.addons],
    defects: [...last.defects],
    accessories: last.accessories.map((a) => ({ ...a })),
    photoPaths: []
  });
}

function removeItem(idx: number): void {
  draftItems.value.splice(idx, 1);
}

function clearDraft(): void {
  draftItems.value = [];
  customerName.value = '';
  customerPhone.value = '';
  selectedMember.value = null;
  usePointsRedeem.value = false;
  orderDiscountYuan.value = '';
  currentHeldId.value = null;
  priceAuthToken.value = undefined;
  discountAuthToken.value = undefined;
}

async function queryMemberSuggestions(
  queryString: string,
  cb: (list: MemberVO[]) => void
): Promise<void> {
  const kw = queryString.trim();
  if (kw.length < 4) {
    cb([]);
    return;
  }
  const rows = await memberApi.searchQuick(kw, 8, { silent: true });
  cb(rows ?? []);
}

async function onSelectMemberSuggestion(item: Record<string, unknown>): Promise<void> {
  const m = item as unknown as MemberVO;
  const detail = await memberApi.detail(m.id);
  if (detail) {
    selectedMember.value = detail;
    customerPhone.value = detail.phone;
    customerName.value = detail.name;
    usePointsRedeem.value = false;
  }
}

function clearSelectedMember(): void {
  selectedMember.value = null;
  usePointsRedeem.value = false;
  for (const it of draftItems.value) {
    it.memberCardId = null;
  }
}

async function quickCreateMember(): Promise<void> {
  const phone = customerPhone.value.trim();
  const name = customerName.value.trim() || `会员${phone.slice(-4)}`;
  const created = await memberApi.create({ phone, name });
  if (created) {
    const detail = await memberApi.detail(created.id);
    if (detail) {
      selectedMember.value = detail;
      customerName.value = detail.name;
      ElMessage.success(`已为 ${detail.name} 创建会员档案`);
    }
  }
}

function autoMatchMemberCards(): void {
  if (!selectedMember.value) return;
  const matched = matchCardsForItems(
    draftItems.value.map((i) => ({
      uid: i.uid,
      categoryId: i.categoryId,
      serviceTypeId: i.serviceTypeId
    })),
    activeMemberCards.value,
    dayjs().format('YYYY-MM-DD')
  );
  let hitCount = 0;
  for (const it of draftItems.value) {
    if (matched[it.uid]) {
      it.memberCardId = matched[it.uid].cardId;
      hitCount += 1;
    } else {
      it.memberCardId = null;
    }
  }
  if (hitCount > 0) {
    ElMessage.success(`已智能匹配 ${hitCount} 件衣物使用次卡抵扣`);
  } else {
    ElMessage.info('当前衣物暂无可匹配的次卡');
  }
}

function openItemDrawer(item: DraftItem): void {
  selectedUid.value = item.uid;
  editingItem.value = item;
  editingPriceYuan.value = fenToYuan(item.unitPrice);
  if (item.priceMode === 'sqm') {
    const area = item.quantityX100 / 100;
    areaLength.value = Math.max(1, Number(Math.sqrt(area).toFixed(2)));
    areaWidth.value = Math.max(0.5, Number((area / areaLength.value).toFixed(2)));
  }
  drawerVisible.value = true;
}

function changeEditingService(srvId: number): void {
  if (!editingItem.value || !catalog.value) return;
  const p = catalog.value.prices.find(
    (x) => x.categoryId === editingItem.value!.categoryId && x.serviceTypeId === srvId
  );
  const srv = catalog.value.serviceTypes.find((s) => s.id === srvId);
  if (!p || !srv) return;
  editingItem.value.serviceTypeId = srvId;
  editingItem.value.serviceTypeName = srv.name;
  editingItem.value.priceMode = p.priceMode;
  editingItem.value.unitPrice = p.price;
  editingItem.value.priceEdited = false;
  editingPriceYuan.value = fenToYuan(p.price);
}

function onEditingPriceInput(val: string): void {
  editingPriceYuan.value = val;
  if (!editingItem.value) return;
  try {
    const fen = yuanToFen(val);
    if (fen >= 0) {
      editingItem.value.unitPrice = fen;
      editingItem.value.priceEdited = true;
    }
  } catch {
    // 输入过程中忽略临时不完整字符
  }
}

function recalcArea(): void {
  if (!editingItem.value) return;
  const area = areaLength.value * areaWidth.value;
  editingItem.value.quantityX100 = Math.max(10, Math.round(area * 100));
}

function toggleAddon(addon: AddonServiceVO): void {
  if (!editingItem.value) return;
  const idx = editingItem.value.addons.findIndex((a) => a.name === addon.name);
  if (idx >= 0) {
    editingItem.value.addons.splice(idx, 1);
  } else {
    editingItem.value.addons.push({
      id: addon.id,
      name: addon.name,
      priceType: addon.priceType,
      value: addon.value
    });
  }
  editingItem.value.isUrgent = editingItem.value.addons.some((a) => a.name.includes('加急'));
}

function toggleDefect(name: string): void {
  if (!editingItem.value) return;
  const idx = editingItem.value.defects.indexOf(name);
  if (idx >= 0) editingItem.value.defects.splice(idx, 1);
  else editingItem.value.defects.push(name);
}

function toggleAccessory(name: string): void {
  if (!editingItem.value) return;
  const idx = editingItem.value.accessories.findIndex((a) => a.name === name);
  if (idx >= 0) editingItem.value.accessories.splice(idx, 1);
  else editingItem.value.accessories.push({ name, qty: 1 });
}

function requestPriceAuth(): void {
  authDialogPermission.value = PERMISSIONS.ORDER_EDIT_PRICE;
  authDialogVisible.value = true;
}

function maybeRequestDiscountAuth(): void {
  if (!canDiscount.value && !discountAuthToken.value) {
    authDialogPermission.value = PERMISSIONS.ORDER_DISCOUNT;
    authDialogVisible.value = true;
  }
}

function onAuthorized(res: AuthorizeResultVO): void {
  if (authDialogPermission.value === PERMISSIONS.ORDER_EDIT_PRICE) {
    priceAuthToken.value = res.authToken;
  } else if (authDialogPermission.value === PERMISSIONS.ORDER_DISCOUNT) {
    discountAuthToken.value = res.authToken;
  }
}

function openCheckoutDialog(): void {
  if (draftItems.value.length === 0) return;
  resetMixedForm();
  if (selectedMember.value && selectedMember.value.totalBalance > 0) {
    payMethod.value = 'balance';
    supplementPayMethod.value = 'cash';
    cashReceivedYuan.value = fenToYuan(mixedSupplementFen.value);
  } else {
    payMethod.value = 'cash';
    cashReceivedYuan.value = fenToYuan(pricingResult.value.payableAmount);
  }
  checkoutVisible.value = true;
}

async function confirmCheckout(): Promise<void> {
  const payable = pricingResult.value.payableAmount;
  let payments: Array<{ payMethod: PayMethod; amount: number }> = [];

  if (payMethod.value === 'mixed') {
    const balFen = selectedMember.value ? yuanToFen(mixedForm.value.balanceYuan || 0) : 0;
    const cashFen = yuanToFen(mixedForm.value.cashYuan || 0);
    const wechatFen = yuanToFen(mixedForm.value.wechatYuan || 0);
    const alipayFen = yuanToFen(mixedForm.value.alipayYuan || 0);

    if (selectedMember.value && balFen > selectedMember.value.totalBalance) {
      ElMessage.warning('会员余额扣除金额不能超过当前可用余额');
      return;
    }
    const sum = balFen + cashFen + wechatFen + alipayFen;
    if (sum !== payable) {
      ElMessage.warning(
        `混合支付各渠道合计（${formatMoney(sum)}）必须等于应收金额（${formatMoney(payable)}）`
      );
      return;
    }
    if (balFen > 0) payments.push({ payMethod: 'balance', amount: balFen });
    if (cashFen > 0) payments.push({ payMethod: 'cash', amount: cashFen });
    if (wechatFen > 0) payments.push({ payMethod: 'wechat', amount: wechatFen });
    if (alipayFen > 0) payments.push({ payMethod: 'alipay', amount: alipayFen });
  } else if (payMethod.value === 'balance') {
    if (!selectedMember.value) {
      ElMessage.warning('请先关联会员');
      return;
    }
    if (payable > 0) {
      const bal = selectedMember.value.totalBalance;
      if (bal <= 0) {
        ElMessage.warning('会员余额为 0，请改用其他支付方式');
        return;
      }
      if (bal >= payable) {
        payments = [{ payMethod: 'balance', amount: payable }];
      } else {
        const supplement = payable - bal;
        if (supplementPayMethod.value === 'cash') {
          let receivedFen = 0;
          try {
            receivedFen = yuanToFen(cashReceivedYuan.value || '0');
          } catch {
            ElMessage.warning('请输入正确的实收补差现金金额');
            return;
          }
          if (receivedFen < supplement) {
            ElMessage.warning('实收现金不足补差金额');
            return;
          }
        }
        payments = [
          { payMethod: 'balance', amount: bal },
          { payMethod: supplementPayMethod.value, amount: supplement }
        ];
      }
    }
  } else if (payMethod.value === 'cash') {
    let receivedFen = 0;
    try {
      receivedFen = yuanToFen(cashReceivedYuan.value || '0');
    } catch {
      ElMessage.warning('请输入正确的实收现金金额');
      return;
    }
    if (receivedFen < payable) {
      ElMessage.warning('实收现金不足应收金额');
      return;
    }
    if (payable > 0) {
      payments = [{ payMethod: 'cash', amount: payable }];
    }
  } else if (payMethod.value === 'wechat' || payMethod.value === 'alipay') {
    if (payable > 0) {
      payments = [{ payMethod: payMethod.value, amount: payable }];
    }
  } else {
    // 取衣时付（挂账）
    payments = [];
  }

  submittingOrder.value = true;
  try {
    const res = await orderApi.create({
      memberId: selectedMember.value?.id ?? null,
      customerName: customerName.value || '散客',
      customerPhone: customerPhone.value,
      expectedPickupDate: expectedPickupDate.value,
      orderDiscountFen: orderDiscountFen.value,
      pointsDeductFen: pointsDeductFen.value,
      roundOffRule: authStore.settings.roundOffRule,
      expectedPayableAmount: payable,
      heldOrderId: currentHeldId.value,
      authToken: priceAuthToken.value ?? discountAuthToken.value,
      items: draftItems.value.map((i) => ({
        categoryId: i.categoryId,
        serviceTypeId: i.serviceTypeId,
        priceMode: i.priceMode,
        unitPrice: i.unitPrice,
        priceEdited: i.priceEdited,
        quantityX100: i.quantityX100,
        addons: i.addons,
        color: i.color || null,
        brand: i.brand || null,
        defects: i.defects,
        defectRemark: i.defectRemark,
        accessories: i.accessories,
        photoPaths: i.photoPaths,
        isUrgent: i.isUrgent,
        memberCardId: i.memberCardId,
        remark: i.remark || null
      })),
      payments
    });

    playTone('success');
    if (res.printQueued) {
      ElMessage.warning(`开单成功（单号 ${res.order.orderNo}），但打印失败已转入顶部待打印队列`);
    } else {
      ElMessage.success(`开单成功！订单号：${res.order.orderNo}`);
    }
    checkoutVisible.value = false;
    clearDraft();
    await loadHeldList();
  } catch {
    playTone('error');
  } finally {
    submittingOrder.value = false;
  }
}

function isMobileHeld(row: HeldOrderVO): boolean {
  try {
    const parsed = JSON.parse(row.dataJson) as { source?: string };
    return parsed.source === 'mobile';
  } catch {
    return false;
  }
}

const mobileHeldCount = computed(() => heldList.value.filter((row) => isMobileHeld(row)).length);

function heldRowClassName({ row }: { row: HeldOrderVO }): string {
  return isMobileHeld(row) ? 'mobile-held-row' : '';
}

async function loadHeldList(): Promise<void> {
  heldList.value = await heldApi.list();
}

async function handleHoldOrder(): Promise<void> {
  if (draftItems.value.length === 0) return;
  await heldApi.save({
    id: currentHeldId.value ?? undefined,
    customerName: customerName.value || '散客',
    customerPhone: customerPhone.value,
    itemCount: draftItems.value.length,
    dataJson: JSON.stringify({
      source: 'desktop',
      customerName: customerName.value,
      customerPhone: customerPhone.value,
      expectedPickupDate: expectedPickupDate.value,
      orderDiscountYuan: orderDiscountYuan.value,
      draftItems: draftItems.value
    })
  });
  ElMessage.success('已暂存挂单');
  clearDraft();
  await loadHeldList();
}

async function openHeldDialog(): Promise<void> {
  await loadHeldList();
  heldDialogVisible.value = true;
}

function restoreHeld(row: HeldOrderVO): void {
  try {
    const parsed = JSON.parse(row.dataJson);
    customerName.value = parsed.customerName ?? row.customerName;
    customerPhone.value = parsed.customerPhone ?? row.customerPhone;
    expectedPickupDate.value = parsed.expectedPickupDate ?? expectedPickupDate.value;
    orderDiscountYuan.value = parsed.orderDiscountYuan ?? '';
    const rawItems = Array.isArray(parsed.draftItems)
      ? parsed.draftItems
      : Array.isArray(parsed.items)
        ? parsed.items
        : [];
    draftItems.value = rawItems.map((it: Record<string, unknown>, idx: number) => ({
      ...it,
      uid: (it.uid as string) || `held-${Date.now()}-${idx}`,
      addons: Array.isArray(it.addons) ? it.addons : [],
      defects: Array.isArray(it.defects) ? it.defects : [],
      accessories: Array.isArray(it.accessories) ? it.accessories : [],
      photoPaths: Array.isArray(it.photoPaths) ? it.photoPaths : []
    }));
    currentHeldId.value = row.id;
    heldDialogVisible.value = false;
    ElMessage.success(isMobileHeld(row) ? '已恢复手机端挂单' : '已恢复挂单');
  } catch {
    ElMessage.error('挂单数据解析失败');
  }
}

async function deleteHeld(id: number): Promise<void> {
  await heldApi.delete(id);
  await loadHeldList();
}

useHotkeys({
  F5: () => openCheckoutDialog()
});

onMounted(async () => {
  const [catData] = await Promise.all([catalogApi.getFull(false), loadHeldList()]);
  catalog.value = catData;
});
</script>

<style scoped>
.receive-page {
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 16px;
  height: calc(100vh - 110px);
}
.left-panel,
.right-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}
.customer-card,
.catalog-card,
.cart-card,
.summary-card {
  border-radius: 12px;
}
.customer-row {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.catalog-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.search-row {
  margin-bottom: 12px;
}
.group-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.group-chip {
  height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  font-size: 14px;
  cursor: pointer;
}
.group-chip.active {
  background: var(--color-primary);
  color: #fff;
  border-color: var(--color-primary);
}
.category-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
  gap: 10px;
  max-height: calc(100vh - 350px);
  overflow-y: auto;
  padding-right: 4px;
}
.cat-btn {
  min-height: 68px;
  padding: 10px 8px;
  border-radius: 10px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  cursor: pointer;
  text-align: center;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}
.cat-btn:hover {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}
.cat-name {
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
}
.cat-price {
  font-size: 13px;
  color: var(--color-primary-hover);
}
.cart-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.cart-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}
.cart-actions {
  display: flex;
  gap: 8px;
}
.empty-cart {
  text-align: center;
  color: #94a3b8;
  padding: 60px 20px;
}
.item-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: calc(100vh - 390px);
  overflow-y: auto;
}
.cart-item {
  position: relative;
  padding: 12px 70px 12px 14px;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  cursor: pointer;
}
.cart-item.selected {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}
.item-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.item-price {
  font-weight: 700;
  color: var(--color-primary-hover);
}
.item-meta {
  margin-top: 6px;
  font-size: 13px;
  color: #64748b;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.del-item-btn {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  border: none;
  background: transparent;
  color: #dc2626;
  cursor: pointer;
  font-size: 14px;
}
.summary-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  flex-wrap: wrap;
  gap: 8px;
}
.amount-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.amount-sub {
  font-size: 14px;
  color: #64748b;
}
.amount-payable {
  font-size: 18px;
  margin-top: 4px;
}
.amount-payable strong {
  font-size: 28px;
  color: #dc2626;
}
.checkout-btn {
  min-width: 170px;
  height: 54px;
  font-size: 18px;
}
.tag-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.price-edit-row,
.area-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.color-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.color-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  background: #fff;
  cursor: pointer;
}
.color-chip.active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
}
.swatch {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1px solid #94a3b8;
}
.mt-8 {
  margin-top: 8px;
}
.mr-4 {
  margin-right: 4px;
}
.checkout-payable {
  font-size: 18px;
  margin-bottom: 16px;
}
.checkout-payable strong {
  font-size: 28px;
  color: #dc2626;
}
.quick-cash {
  margin-top: 10px;
  display: flex;
  gap: 8px;
}
.change-display {
  font-size: 18px;
  color: #16a34a;
}
.member-opt {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.member-opt-sub {
  font-size: 12px;
  color: #64748b;
}
.member-banner {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.member-banner-info {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 13px;
}
.member-banner-actions {
  display: flex;
  gap: 6px;
}
.mixed-pay-box {
  margin-top: 8px;
}
.mixed-manual-box {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  margin-bottom: 8px;
}
.mixed-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.mixed-label {
  min-width: 175px;
  font-size: 14px;
  font-weight: 500;
}
.sub-muted {
  color: #64748b;
  font-weight: 400;
}
.mixed-summary {
  margin-top: 4px;
  padding-top: 8px;
  border-top: 1px dashed #cbd5e1;
  display: flex;
  justify-content: space-between;
  font-size: 14px;
}
.mixed-summary.ok {
  color: #16a34a;
}
.mixed-summary.warn {
  color: #dc2626;
}
.mb-12 {
  margin-bottom: 12px;
}
:deep(.mobile-held-row) {
  background-color: #ecfdf5 !important;
}
:deep(.mobile-held-row:hover > td) {
  background-color: #d1fae5 !important;
}
</style>
