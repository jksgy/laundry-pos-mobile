<template>
  <div class="member-rules-tab">
    <!-- 余额扣款、退卡与积分规则 -->
    <el-card shadow="never" class="section-card">
      <template #header>
        <div class="card-header">
          <span>储值扣款、退卡与积分规则</span>
          <el-button type="primary" :loading="savingSettings" @click="saveRuleSettings">
            保存规则
          </el-button>
        </div>
      </template>

      <el-form label-width="180px" size="large">
        <el-form-item label="余额扣款顺序">
          <el-radio-group v-model="ruleForm.balanceDeductOrder">
            <el-radio value="principal_first">先扣本金</el-radio>
            <el-radio value="gift_first">先扣赠送</el-radio>
            <el-radio value="proportional">按比例扣款（尾差归本金）</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="会员退卡规则">
          <el-radio-group v-model="ruleForm.cardRefundRule">
            <el-radio value="principal_only">仅退还剩余本金（赠送余额清零）</el-radio>
            <el-radio value="all">退还全部余额（本金 + 赠送）</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="启用会员积分">
          <el-switch v-model="ruleForm.pointsEnabled" />
        </el-form-item>

        <template v-if="ruleForm.pointsEnabled">
          <el-form-item label="消费赠送积分">
            <span>每消费 1 元赠送</span>
            <el-input-number
              v-model="ruleForm.pointsPerYuan"
              :min="0"
              :max="100"
              style="margin: 0 8px; width: 120px"
            />
            <span>积分</span>
          </el-form-item>
          <el-form-item label="积分抵现比例">
            <el-input-number
              v-model="ruleForm.pointsPerYuanRedeem"
              :min="1"
              :max="10000"
              style="margin-right: 8px; width: 140px"
            />
            <span>积分 = 1 元</span>
          </el-form-item>
        </template>
      </el-form>
    </el-card>

    <!-- 会员等级管理 -->
    <el-card shadow="never" class="section-card">
      <template #header>
        <div class="card-header">
          <span>会员等级与折扣</span>
          <el-button type="primary" size="small" @click="openLevelDialog()">新增等级</el-button>
        </div>
      </template>

      <el-table :data="levels" border stripe>
        <el-table-column prop="name" label="等级名称" width="150" />
        <el-table-column label="折扣率" width="120">
          <template #default="{ row }">
            {{ row.discountRate === 1000 ? '不打折' : `${(row.discountRate / 100).toFixed(1)} 折` }}
          </template>
        </el-table-column>
        <el-table-column label="累计充值门槛" width="150">
          <template #default="{ row }">{{ formatMoney(row.minRecharge) }}</template>
        </el-table-column>
        <el-table-column label="累计消费门槛" width="150">
          <template #default="{ row }">{{ formatMoney(row.minConsume) }}</template>
        </el-table-column>
        <el-table-column prop="sort" label="排序" width="80" />
        <el-table-column label="操作">
          <template #default="{ row }">
            <el-button size="small" @click="openLevelDialog(row as MemberLevelVO)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 充值赠送规则 -->
    <el-card shadow="never" class="section-card">
      <template #header>
        <div class="card-header">
          <span>储值充值规则（充送活动）</span>
          <el-button type="primary" size="small" @click="openRechargeRuleDialog()">
            新增充值规则
          </el-button>
        </div>
      </template>

      <el-table :data="rechargeRules" border stripe>
        <el-table-column prop="name" label="活动名称" min-width="180" />
        <el-table-column label="实充金额" width="120">
          <template #default="{ row }">{{ formatMoney(row.payAmount) }}</template>
        </el-table-column>
        <el-table-column label="赠送金额" width="120">
          <template #default="{ row }">{{ formatMoney(row.giftAmount) }}</template>
        </el-table-column>
        <el-table-column label="赠送次卡" width="140">
          <template #default="{ row }">
            {{ getCardTplName(row.giftCardTemplateId) }}
          </template>
        </el-table-column>
        <el-table-column label="自动升级" width="120">
          <template #default="{ row }">
            {{ getLevelName(row.upgradeLevelId) }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
              {{ row.status === 'active' ? '启用' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100">
          <template #default="{ row }">
            <el-button size="small" @click="openRechargeRuleDialog(row as RechargeRuleVO)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 次卡模板管理 -->
    <el-card shadow="never" class="section-card">
      <template #header>
        <div class="card-header">
          <span>次卡 / 套餐卡模板</span>
          <el-button type="primary" size="small" @click="openCardTplDialog()">新增次卡模板</el-button>
        </div>
      </template>

      <el-table :data="cardTemplates" border stripe>
        <el-table-column prop="name" label="次卡名称" min-width="160" />
        <el-table-column label="售价" width="110">
          <template #default="{ row }">{{ formatMoney(row.price) }}</template>
        </el-table-column>
        <el-table-column prop="totalTimes" label="总次数" width="90" />
        <el-table-column label="有效期" width="110">
          <template #default="{ row }">
            {{ row.validDays === 0 ? '永久有效' : `${row.validDays} 天` }}
          </template>
        </el-table-column>
        <el-table-column label="适用范围" min-width="180">
          <template #default="{ row }">
            {{ formatApplicableRules(row.applicableRules) }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
              {{ row.status === 'active' ? '在售' : '停售' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100">
          <template #default="{ row }">
            <el-button size="small" @click="openCardTplDialog(row as CardTemplateVO)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 会员等级弹窗 -->
    <el-dialog v-model="levelDialogVisible" :title="levelForm.id ? '编辑会员等级' : '新增会员等级'" width="460px">
      <el-form label-width="120px">
        <el-form-item label="等级名称">
          <el-input v-model="levelForm.name" placeholder="如：金卡会员" />
        </el-form-item>
        <el-form-item label="折扣（千分比）">
          <el-input-number v-model="levelForm.discountRate" :min="100" :max="1000" :step="10" />
          <span class="hint">（900 = 9折，1000 = 不打折）</span>
        </el-form-item>
        <el-form-item label="累计充值门槛(元)">
          <el-input-number v-model="levelForm.minRechargeYuan" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="累计消费门槛(元)">
          <el-input-number v-model="levelForm.minConsumeYuan" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="levelForm.sort" :min="0" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="levelDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveLevel">保存</el-button>
      </template>
    </el-dialog>

    <!-- 充值规则弹窗 -->
    <el-dialog v-model="rechargeRuleDialogVisible" :title="rechargeRuleForm.id ? '编辑充值规则' : '新增充值规则'" width="480px">
      <el-form label-width="110px">
        <el-form-item label="活动名称">
          <el-input v-model="rechargeRuleForm.name" placeholder="如：充 1000 送 150" />
        </el-form-item>
        <el-form-item label="实充金额(元)">
          <el-input-number v-model="rechargeRuleForm.payYuan" :min="1" :precision="2" />
        </el-form-item>
        <el-form-item label="赠送金额(元)">
          <el-input-number v-model="rechargeRuleForm.giftYuan" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="赠送次卡">
          <el-select v-model="rechargeRuleForm.giftCardTemplateId" clearable placeholder="不赠送" style="width: 100%">
            <el-option v-for="t in cardTemplates" :key="t.id" :label="t.name" :value="t.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="自动升级等级">
          <el-select v-model="rechargeRuleForm.upgradeLevelId" clearable placeholder="不自动指定" style="width: 100%">
            <el-option v-for="l in levels" :key="l.id" :label="l.name" :value="l.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="rechargeRuleForm.status">
            <el-radio value="active">启用</el-radio>
            <el-radio value="disabled">停用</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rechargeRuleDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveRechargeRule">保存</el-button>
      </template>
    </el-dialog>

    <!-- 次卡模板弹窗 -->
    <el-dialog v-model="cardTplDialogVisible" :title="cardTplForm.id ? '编辑次卡模板' : '新增次卡模板'" width="540px">
      <el-form label-width="110px">
        <el-form-item label="次卡名称">
          <el-input v-model="cardTplForm.name" placeholder="如：衬衫干洗10次卡" />
        </el-form-item>
        <el-form-item label="售价(元)">
          <el-input-number v-model="cardTplForm.priceYuan" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="总次数">
          <el-input-number v-model="cardTplForm.totalTimes" :min="1" :max="999" />
        </el-form-item>
        <el-form-item label="有效期(天)">
          <el-input-number v-model="cardTplForm.validDays" :min="0" :max="3650" />
          <span class="hint">（0 表示永久有效）</span>
        </el-form-item>
        <el-form-item label="适用衣物范围">
          <el-select
            v-model="cardTplForm.categoryIds"
            multiple
            filterable
            clearable
            placeholder="留空表示全场通用，或选择限定的品类"
            style="width: 100%"
          >
            <el-option
              v-for="cat in categories"
              :key="cat.id"
              :label="cat.name"
              :value="cat.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="cardTplForm.status">
            <el-radio value="active">在售</el-radio>
            <el-radio value="disabled">停售</el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="cardTplDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveCardTpl">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { catalogApi, memberApi, settingApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { formatMoney, yuanToFen } from '@shared/money';
import type { CategoryVO } from '@shared/catalog';
import type {
  CardApplicableRule,
  CardTemplateVO,
  MemberLevelVO,
  RechargeRuleVO
} from '@shared/member';
import type { BalanceDeductOrder, CardRefundRule } from '@shared/settings';

const authStore = useAuthStore();
const savingSettings = ref(false);

const ruleForm = reactive<{
  balanceDeductOrder: BalanceDeductOrder;
  cardRefundRule: CardRefundRule;
  pointsEnabled: boolean;
  pointsPerYuan: number;
  pointsPerYuanRedeem: number;
}>({
  balanceDeductOrder: authStore.settings.balanceDeductOrder,
  cardRefundRule: authStore.settings.cardRefundRule,
  pointsEnabled: authStore.settings.pointsEnabled,
  pointsPerYuan: authStore.settings.pointsPerYuan,
  pointsPerYuanRedeem: authStore.settings.pointsPerYuanRedeem
});

const levels = ref<MemberLevelVO[]>([]);
const rechargeRules = ref<RechargeRuleVO[]>([]);
const cardTemplates = ref<CardTemplateVO[]>([]);
const categories = ref<CategoryVO[]>([]);

const levelDialogVisible = ref(false);
const levelForm = reactive({
  id: undefined as number | undefined,
  name: '',
  discountRate: 950,
  minRechargeYuan: 0,
  minConsumeYuan: 0,
  sort: 0
});

const rechargeRuleDialogVisible = ref(false);
const rechargeRuleForm = reactive({
  id: undefined as number | undefined,
  name: '',
  payYuan: 500,
  giftYuan: 50,
  giftCardTemplateId: null as number | null,
  upgradeLevelId: null as number | null,
  status: 'active' as 'active' | 'disabled'
});

const cardTplDialogVisible = ref(false);
const cardTplForm = reactive({
  id: undefined as number | undefined,
  name: '',
  priceYuan: 100,
  totalTimes: 10,
  validDays: 365,
  categoryIds: [] as number[],
  status: 'active' as 'active' | 'disabled'
});

function getLevelName(id: number | null): string {
  if (!id) return '-';
  return levels.value.find((l) => l.id === id)?.name ?? '-';
}

function getCardTplName(id: number | null): string {
  if (!id) return '-';
  return cardTemplates.value.find((t) => t.id === id)?.name ?? '-';
}

function formatApplicableRules(rules: CardApplicableRule[]): string {
  if (!rules || rules.length === 0) return '全场通用';
  return rules
    .map((r) => categories.value.find((c) => c.id === r.categoryId)?.name ?? `品类#${r.categoryId}`)
    .join('、');
}

async function loadAll(): Promise<void> {
  const [lvls, rules, tpls, fullCat, settings] = await Promise.all([
    memberApi.listLevels(),
    memberApi.listRechargeRules(true),
    memberApi.listCardTemplates(true),
    catalogApi.getFull(false),
    settingApi.getAll()
  ]);
  if (lvls) levels.value = lvls;
  if (rules) rechargeRules.value = rules;
  if (tpls) cardTemplates.value = tpls;
  if (fullCat) categories.value = fullCat.categories;
  if (settings) {
    authStore.settings = settings;
    ruleForm.balanceDeductOrder = settings.balanceDeductOrder;
    ruleForm.cardRefundRule = settings.cardRefundRule;
    ruleForm.pointsEnabled = settings.pointsEnabled;
    ruleForm.pointsPerYuan = settings.pointsPerYuan;
    ruleForm.pointsPerYuanRedeem = settings.pointsPerYuanRedeem;
  }
}

async function saveRuleSettings(): Promise<void> {
  savingSettings.value = true;
  try {
    const updated = await settingApi.update({
      patch: {
        balanceDeductOrder: ruleForm.balanceDeductOrder,
        cardRefundRule: ruleForm.cardRefundRule,
        pointsEnabled: ruleForm.pointsEnabled,
        pointsPerYuan: ruleForm.pointsPerYuan,
        pointsPerYuanRedeem: ruleForm.pointsPerYuanRedeem
      }
    });
    if (updated) {
      authStore.settings = updated;
      ElMessage.success('会员与储值规则已保存');
    }
  } finally {
    savingSettings.value = false;
  }
}

function openLevelDialog(row?: MemberLevelVO): void {
  levelForm.id = row?.id;
  levelForm.name = row?.name ?? '';
  levelForm.discountRate = row?.discountRate ?? 950;
  levelForm.minRechargeYuan = row ? Number((row.minRecharge / 100).toFixed(2)) : 0;
  levelForm.minConsumeYuan = row ? Number((row.minConsume / 100).toFixed(2)) : 0;
  levelForm.sort = row?.sort ?? levels.value.length + 1;
  levelDialogVisible.value = true;
}

async function saveLevel(): Promise<void> {
  const res = await memberApi.saveLevel({
    id: levelForm.id,
    name: levelForm.name,
    discountRate: levelForm.discountRate,
    minRecharge: yuanToFen(levelForm.minRechargeYuan),
    minConsume: yuanToFen(levelForm.minConsumeYuan),
    sort: levelForm.sort
  });
  if (res) {
    ElMessage.success('会员等级已保存');
    levelDialogVisible.value = false;
    await loadAll();
  }
}

function openRechargeRuleDialog(row?: RechargeRuleVO): void {
  rechargeRuleForm.id = row?.id;
  rechargeRuleForm.name = row?.name ?? '';
  rechargeRuleForm.payYuan = row ? Number((row.payAmount / 100).toFixed(2)) : 500;
  rechargeRuleForm.giftYuan = row ? Number((row.giftAmount / 100).toFixed(2)) : 50;
  rechargeRuleForm.giftCardTemplateId = row?.giftCardTemplateId ?? null;
  rechargeRuleForm.upgradeLevelId = row?.upgradeLevelId ?? null;
  rechargeRuleForm.status = row?.status ?? 'active';
  rechargeRuleDialogVisible.value = true;
}

async function saveRechargeRule(): Promise<void> {
  const res = await memberApi.saveRechargeRule({
    id: rechargeRuleForm.id,
    name: rechargeRuleForm.name,
    payAmount: yuanToFen(rechargeRuleForm.payYuan),
    giftAmount: yuanToFen(rechargeRuleForm.giftYuan),
    giftCardTemplateId: rechargeRuleForm.giftCardTemplateId,
    upgradeLevelId: rechargeRuleForm.upgradeLevelId,
    status: rechargeRuleForm.status
  });
  if (res) {
    ElMessage.success('充值规则已保存');
    rechargeRuleDialogVisible.value = false;
    await loadAll();
  }
}

function openCardTplDialog(row?: CardTemplateVO): void {
  cardTplForm.id = row?.id;
  cardTplForm.name = row?.name ?? '';
  cardTplForm.priceYuan = row ? Number((row.price / 100).toFixed(2)) : 100;
  cardTplForm.totalTimes = row?.totalTimes ?? 10;
  cardTplForm.validDays = row?.validDays ?? 365;
  cardTplForm.categoryIds = row ? row.applicableRules.map((r) => r.categoryId) : [];
  cardTplForm.status = row?.status ?? 'active';
  cardTplDialogVisible.value = true;
}

async function saveCardTpl(): Promise<void> {
  const res = await memberApi.saveCardTemplate({
    id: cardTplForm.id,
    name: cardTplForm.name,
    price: yuanToFen(cardTplForm.priceYuan),
    totalTimes: cardTplForm.totalTimes,
    validDays: cardTplForm.validDays,
    applicableRules: cardTplForm.categoryIds.map((categoryId) => ({ categoryId })),
    status: cardTplForm.status
  });
  if (res) {
    ElMessage.success('次卡模板已保存');
    cardTplDialogVisible.value = false;
    await loadAll();
  }
}

onMounted(() => {
  void loadAll();
});
</script>

<style scoped>
.member-rules-tab {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.section-card {
  border-radius: 12px;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}

.hint {
  margin-left: 8px;
  font-size: 13px;
  color: #64748b;
}
</style>
