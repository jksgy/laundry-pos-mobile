<template>
  <div class="members-page">
    <div class="top-bar">
      <van-search
        v-model="keyword"
        placeholder="搜会员手机号 / 姓名 / 拼音"
        class="flex-1"
        @search="reloadMembers"
        @clear="reloadMembers"
      />
      <van-button type="primary" size="small" icon="plus" class="add-btn" @click="openCreateDialog">
        新会员
      </van-button>
    </div>

    <van-pull-refresh v-model="refreshing" @refresh="reloadMembers">
      <div class="member-list">
        <div
          v-for="m in members"
          :key="m.id"
          class="card-box member-card"
          @click="openDetail(m.id)"
        >
          <div class="m-top">
            <div class="m-name-row">
              <strong>{{ m.name }}</strong>
              <van-tag type="warning" size="medium">{{ m.levelName }}</van-tag>
            </div>
            <div class="m-balance">¥{{ fenToYuan(m.totalBalance) }}</div>
          </div>
          <div class="m-bottom">
            <span>{{ m.phone }} · 消费 {{ m.visitCount }} 次</span>
            <span class="m-sub">积分 {{ m.points }}</span>
          </div>
        </div>

        <van-empty v-if="!loading && members.length === 0" description="暂无匹配会员，点右上角可快速新建" />
      </div>
    </van-pull-refresh>

    <!-- 弹窗 1：新建会员 -->
    <van-popup v-model:show="createVisible" position="bottom" round :style="{ height: '66%' }">
      <div class="sheet-wrap">
        <div class="sheet-head">
          <span>新建会员</span>
          <van-icon name="cross" size="20" @click="createVisible = false" />
        </div>
        <div class="sheet-scroll">
          <van-cell-group inset>
            <van-field v-model="createForm.name" label="姓名" required placeholder="输入顾客姓名" />
            <van-field
              v-model="createForm.phone"
              label="手机号"
              type="tel"
              required
              placeholder="输入 11 位手机号"
            />
            <van-field label="性别">
              <template #input>
                <van-radio-group v-model="createForm.gender" direction="horizontal">
                  <van-radio name="female">女</van-radio>
                  <van-radio name="male">男</van-radio>
                  <van-radio name="unknown">保密</van-radio>
                </van-radio-group>
              </template>
            </van-field>
            <van-field v-model="createForm.remark" label="备注" placeholder="选填，如衣物偏好" />
          </van-cell-group>
        </div>
        <div class="sheet-foot">
          <van-button
            type="primary"
            block
            round
            size="large"
            :loading="creating"
            @click="submitCreateMember"
          >
            保存并建档
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 弹窗 2：会员详情 & 一键充值 -->
    <van-popup v-model:show="detailVisible" position="bottom" round :style="{ height: '86%' }">
      <div v-if="detail" class="sheet-wrap">
        <div class="sheet-head">
          <span>{{ detail.name }} · 会员详情</span>
          <van-icon name="cross" size="20" @click="detailVisible = false" />
        </div>

        <div class="sheet-scroll">
          <div class="balance-banner">
            <div class="bal-main">
              <div class="bal-label">账户总余额（元）</div>
              <div class="bal-val">¥{{ fenToYuan(detail.totalBalance) }}</div>
            </div>
            <div class="bal-grid">
              <div>本金 ¥{{ fenToYuan(detail.principalBalance) }}</div>
              <div>赠送 ¥{{ fenToYuan(detail.giftBalance) }}</div>
              <div>积分 {{ detail.points }}</div>
            </div>
          </div>

          <van-cell-group inset class="mt-10">
            <van-cell title="手机号" :value="detail.phone" />
            <van-cell
              title="会员等级"
              :value="`${detail.levelName}（${detail.discountRate < 1000 ? `${(detail.discountRate / 100).toFixed(1)}折` : '原价'}）`"
            />
            <van-cell title="累计充值" :value="`¥${fenToYuan(detail.totalRecharge)}`" />
            <van-cell title="累计消费" :value="`¥${fenToYuan(detail.totalConsume)}`" />
          </van-cell-group>

          <div v-if="detail.cards.length > 0" class="block-title">持有次卡</div>
          <van-cell-group v-if="detail.cards.length > 0" inset>
            <van-cell
              v-for="c in detail.cards"
              :key="c.id"
              :title="c.name"
              :label="c.expiresAt ? `有效期至 ${c.expiresAt}` : '长期有效'"
              :value="`剩 ${c.remainingTimes}/${c.totalTimes} 次`"
            />
          </van-cell-group>

          <div v-if="detail.recentBalanceLogs.length > 0" class="block-title">近期余额变动</div>
          <van-cell-group v-if="detail.recentBalanceLogs.length > 0" inset>
            <van-cell
              v-for="log in detail.recentBalanceLogs.slice(0, 8)"
              :key="log.id"
              :title="log.remark || log.type"
              :label="`${log.createdAt} · ${log.staffName}`"
              :value="`${log.principalChange + log.giftChange >= 0 ? '+' : ''}¥${fenToYuan(log.principalChange + log.giftChange)}`"
            />
          </van-cell-group>
        </div>

        <div class="sheet-foot">
          <van-button type="primary" block round size="large" @click="openRechargeSheet">
            立即储值充值
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 弹窗 3：会员充值 -->
    <van-popup v-model:show="rechargeVisible" position="bottom" round :style="{ height: '76%' }">
      <div v-if="detail" class="sheet-wrap">
        <div class="sheet-head">
          <span>为 {{ detail.name }} 充值</span>
          <van-icon name="cross" size="20" @click="rechargeVisible = false" />
        </div>

        <div class="sheet-scroll pad-h">
          <template v-if="rechargeRules.length > 0">
            <div class="sub-label">快捷充值方案（点选自动填入）</div>
            <div class="rule-grid">
              <button
                v-for="r in rechargeRules"
                :key="r.id"
                type="button"
                class="rule-btn"
                :class="{ active: rechargeForm.ruleId === r.id }"
                @click="pickRule(r)"
              >
                <div class="rule-pay">充 ¥{{ fenToYuan(r.payAmount) }}</div>
                <div class="rule-gift">送 ¥{{ fenToYuan(r.giftAmount) }}</div>
              </button>
            </div>
          </template>

          <div class="sub-label">充值与赠送金额</div>
          <van-cell-group inset>
            <van-field
              v-model="rechargeForm.payYuan"
              label="实收金额(元)"
              type="number"
              placeholder="如 500"
              @update:model-value="rechargeForm.ruleId = null"
            />
            <van-field
              v-model="rechargeForm.giftYuan"
              label="赠送金额(元)"
              type="number"
              placeholder="如 100，无赠送填 0"
              @update:model-value="rechargeForm.ruleId = null"
            />
          </van-cell-group>

          <div class="sub-label">收款方式</div>
          <div class="pay-grid">
            <button
              v-for="pm in rechargePayMethods"
              :key="pm.value"
              type="button"
              class="pay-btn"
              :class="{ active: rechargeForm.payMethod === pm.value }"
              @click="rechargeForm.payMethod = pm.value"
            >
              {{ pm.label }}
            </button>
          </div>
        </div>

        <div class="sheet-foot">
          <van-button
            type="primary"
            block
            round
            size="large"
            :loading="recharging"
            @click="submitRecharge"
          >
            确认收款并充值
          </van-button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { showFailToast, showSuccessToast } from 'vant';
import { IPC_CHANNELS, type PageResult } from '@shared/ipc';
import type { MemberDetailVO, MemberVO, RechargeRuleVO } from '@shared/member';
import { fenToYuan, yuanToFen } from '@shared/money';
import { mobileApi } from '@/api/client';

const emit = defineEmits<{
  (e: 'member-updated'): void;
}>();

const keyword = ref('');
const refreshing = ref(false);
const loading = ref(false);
const members = ref<MemberVO[]>([]);

const createVisible = ref(false);
const creating = ref(false);
const createForm = reactive({
  name: '',
  phone: '',
  gender: 'unknown' as 'male' | 'female' | 'unknown',
  remark: ''
});

const detailVisible = ref(false);
const detail = ref<MemberDetailVO | null>(null);

const rechargeVisible = ref(false);
const recharging = ref(false);
const rechargeRules = ref<RechargeRuleVO[]>([]);
const rechargeForm = reactive({
  ruleId: null as number | null,
  payYuan: '',
  giftYuan: '0',
  payMethod: 'wechat' as 'wechat' | 'alipay' | 'cash'
});

const rechargePayMethods = [
  { value: 'wechat' as const, label: '微信' },
  { value: 'alipay' as const, label: '支付宝' },
  { value: 'cash' as const, label: '现金' }
];

async function reloadMembers(): Promise<void> {
  loading.value = true;
  try {
    const res = await mobileApi.rpc<PageResult<MemberVO>>(IPC_CHANNELS.MEMBER_LIST, {
      page: 1,
      pageSize: 30,
      keyword: keyword.value.trim() || undefined
    });
    members.value = res.items;
  } catch (err) {
    showFailToast((err as Error).message || '加载会员失败');
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

function openCreateDialog(): void {
  createForm.name = '';
  createForm.phone = '';
  createForm.gender = 'unknown';
  createForm.remark = '';
  createVisible.value = true;
}

async function submitCreateMember(): Promise<void> {
  const name = createForm.name.trim();
  const phone = createForm.phone.trim();
  if (!name || !phone) {
    showFailToast('请填写姓名和手机号');
    return;
  }
  creating.value = true;
  try {
    const created = await mobileApi.rpc<MemberVO>(IPC_CHANNELS.MEMBER_CREATE, {
      name,
      phone,
      gender: createForm.gender,
      remark: createForm.remark.trim() || null
    });
    createVisible.value = false;
    showSuccessToast(`会员 ${created.name} 建档成功`);
    emit('member-updated');
    await reloadMembers();
    await openDetail(created.id);
  } catch (err) {
    showFailToast((err as Error).message || '新建会员失败');
  } finally {
    creating.value = false;
  }
}

async function openDetail(id: number): Promise<void> {
  try {
    detail.value = await mobileApi.rpc<MemberDetailVO>(IPC_CHANNELS.MEMBER_DETAIL, { id });
    detailVisible.value = true;
  } catch (err) {
    showFailToast((err as Error).message || '获取会员详情失败');
  }
}

async function openRechargeSheet(): Promise<void> {
  try {
    rechargeRules.value = await mobileApi.rpc<RechargeRuleVO[]>(
      IPC_CHANNELS.MEMBER_RECHARGE_RULE_LIST,
      { includeDisabled: false }
    );
  } catch {
    rechargeRules.value = [];
  }
  rechargeForm.ruleId = null;
  rechargeForm.payYuan = '';
  rechargeForm.giftYuan = '0';
  rechargeForm.payMethod = 'wechat';
  rechargeVisible.value = true;
}

function pickRule(rule: RechargeRuleVO): void {
  rechargeForm.ruleId = rule.id;
  rechargeForm.payYuan = fenToYuan(rule.payAmount);
  rechargeForm.giftYuan = fenToYuan(rule.giftAmount);
}

async function submitRecharge(): Promise<void> {
  if (!detail.value) return;
  let payAmount = 0;
  let giftAmount = 0;
  try {
    payAmount = yuanToFen(rechargeForm.payYuan.trim());
    giftAmount = rechargeForm.giftYuan.trim() ? yuanToFen(rechargeForm.giftYuan.trim()) : 0;
  } catch {
    showFailToast('请输入正确的金额数字');
    return;
  }
  if (payAmount <= 0) {
    showFailToast('充值实收金额必须大于 0');
    return;
  }

  recharging.value = true;
  try {
    detail.value = await mobileApi.rpc<MemberDetailVO>(IPC_CHANNELS.MEMBER_RECHARGE, {
      memberId: detail.value.id,
      ruleId: rechargeForm.ruleId,
      payAmount,
      giftAmount,
      payMethod: rechargeForm.payMethod
    });
    rechargeVisible.value = false;
    showSuccessToast(`充值成功，当前余额 ¥${fenToYuan(detail.value.totalBalance)}`);
    emit('member-updated');
    await reloadMembers();
  } catch (err) {
    showFailToast((err as Error).message || '充值失败');
  } finally {
    recharging.value = false;
  }
}

onMounted(() => {
  void reloadMembers();
});
</script>

<style scoped>
.members-page {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.top-bar {
  display: flex;
  align-items: center;
  background: #ffffff;
  padding-right: 12px;
}

.flex-1 {
  flex: 1;
}

.add-btn {
  flex-shrink: 0;
}

.member-list {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.member-card {
  padding: 14px;
}

.m-top,
.m-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.m-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
}

.m-balance {
  font-size: 18px;
  font-weight: 700;
  color: #0f766e;
}

.m-bottom {
  margin-top: 6px;
  font-size: 12px;
  color: #64748b;
}

.sheet-wrap {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 14px 0 12px;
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
  padding-bottom: 12px;
}

.pad-h {
  padding: 0 16px 12px;
}

.sheet-foot {
  padding: 10px 16px 0;
  background: #ffffff;
  border-top: 1px solid #e2e8f0;
}

.balance-banner {
  margin: 0 16px;
  background: linear-gradient(135deg, #0f766e, #0d9488);
  color: #ffffff;
  border-radius: 14px;
  padding: 16px;
}

.bal-label {
  font-size: 12px;
  opacity: 0.9;
}

.bal-val {
  font-size: 28px;
  font-weight: 700;
  margin: 4px 0 10px;
}

.bal-grid {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  opacity: 0.92;
}

.mt-10 {
  margin-top: 10px;
}

.block-title {
  font-size: 13px;
  font-weight: 600;
  color: #475569;
  margin: 14px 16px 8px;
}

.sub-label {
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin: 12px 0 8px;
}

.rule-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.rule-btn {
  border: 1.5px solid #cbd5e1;
  border-radius: 10px;
  padding: 10px;
  background: #ffffff;
  text-align: center;
}

.rule-btn.active {
  border-color: #0f766e;
  background: #f0fdfa;
}

.rule-pay {
  font-size: 15px;
  font-weight: 700;
  color: #0f172a;
}

.rule-gift {
  font-size: 12px;
  color: #0f766e;
  margin-top: 2px;
}

.pay-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.pay-btn {
  height: 40px;
  border: 1.5px solid #cbd5e1;
  border-radius: 10px;
  background: #ffffff;
  font-size: 14px;
  font-weight: 600;
}

.pay-btn.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
}
</style>
