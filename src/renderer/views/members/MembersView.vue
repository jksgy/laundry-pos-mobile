<template>
  <div class="members-page">
    <!-- 顶部筛选与操作栏 -->
    <el-card shadow="never" class="filter-card">
      <div class="filter-row">
        <el-input
          v-model="query.keyword"
          placeholder="搜索手机号 / 尾号 / 姓名"
          clearable
          style="width: 220px"
          @keyup.enter="handleSearch"
        />
        <el-select v-model="query.levelId" placeholder="全部等级" clearable style="width: 140px">
          <el-option v-for="l in levels" :key="l.id" :label="l.name" :value="l.id" />
        </el-select>
        <el-select v-model="query.status" placeholder="全部状态" clearable style="width: 120px">
          <el-option label="正常" value="active" />
          <el-option label="已退卡" value="refunded" />
          <el-option label="已禁用" value="disabled" />
        </el-select>
        <el-select v-model="query.birthdayMonth" placeholder="生日月份" clearable style="width: 120px">
          <el-option v-for="m in 12" :key="m" :label="`${m} 月生日`" :value="m" />
        </el-select>
        <el-select v-model="query.inactiveDays" placeholder="沉睡筛选" clearable style="width: 150px">
          <el-option label="30天未消费" :value="30" />
          <el-option label="60天未消费" :value="60" />
          <el-option label="90天未消费" :value="90" />
        </el-select>
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="resetQuery">重置</el-button>
      </div>

      <div class="action-row">
        <el-button type="primary" @click="openEditDialog()">+ 新增会员</el-button>
        <el-button @click="downloadTemplate">下载老会员导入模板</el-button>
        <el-button v-if="canManageSettings" type="warning" plain @click="startImportExcel">
          导入老会员 Excel
        </el-button>
        <el-button v-if="canExport" plain @click="exportExcel">导出会员列表</el-button>
      </div>
    </el-card>

    <!-- 会员列表 -->
    <el-card shadow="never" class="table-card">
      <el-table v-loading="loading" :data="memberList" border stripe @row-click="openDetail">
        <el-table-column prop="name" label="姓名" width="110" />
        <el-table-column prop="phone" label="手机号" width="135" />
        <el-table-column label="等级 / 折扣" width="140">
          <template #default="{ row }">
            <el-tag size="small">{{ row.levelName }}</el-tag>
            <span class="sub-text">
              {{ row.discountRate === 1000 ? '' : ` ${(row.discountRate / 100).toFixed(1)}折` }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="本金余额" width="115" align="right">
          <template #default="{ row }">
            <strong>{{ formatMoney(row.principalBalance) }}</strong>
          </template>
        </el-table-column>
        <el-table-column label="赠送余额" width="115" align="right">
          <template #default="{ row }">{{ formatMoney(row.giftBalance) }}</template>
        </el-table-column>
        <el-table-column label="总余额" width="120" align="right">
          <template #default="{ row }">
            <span class="balance-total">{{ formatMoney(row.totalBalance) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="points" label="积分" width="80" align="right" />
        <el-table-column label="累计消费" width="115" align="right">
          <template #default="{ row }">{{ formatMoney(row.totalConsume) }}</template>
        </el-table-column>
        <el-table-column prop="lastVisitAt" label="最近到店" width="170" />
        <el-table-column label="状态" width="85">
          <template #default="{ row }">
            <el-tag
              :type="row.status === 'active' ? 'success' : row.status === 'refunded' ? 'info' : 'danger'"
              size="small"
            >
              {{ row.status === 'active' ? '正常' : row.status === 'refunded' ? '已退卡' : '禁用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" @click.stop="openRechargeDialog(row as MemberVO)">
              充值
            </el-button>
            <el-button size="small" type="success" plain @click.stop="openSellCardDialog(row as MemberVO)">
              办卡
            </el-button>
            <el-button size="small" @click.stop="openDetail(row as MemberVO)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination-row">
        <el-pagination
          v-model:current-page="query.page"
          v-model:page-size="query.pageSize"
          :total="total"
          layout="total, prev, pager, next"
          @current-change="loadList"
        />
      </div>
    </el-card>

    <!-- 新增 / 编辑会员弹窗 -->
    <el-dialog v-model="editVisible" :title="editForm.id ? '编辑会员资料' : '新增会员'" width="480px">
      <el-form label-width="95px">
        <el-form-item label="手机号" required>
          <el-input v-model="editForm.phone" maxlength="11" placeholder="11 位手机号" />
        </el-form-item>
        <el-form-item label="姓名" required>
          <el-input v-model="editForm.name" placeholder="会员姓名" />
        </el-form-item>
        <el-form-item label="性别">
          <el-radio-group v-model="editForm.gender">
            <el-radio value="unknown">未知</el-radio>
            <el-radio value="female">女</el-radio>
            <el-radio value="male">男</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="会员等级">
          <el-select v-model="editForm.levelId" style="width: 100%">
            <el-option v-for="l in levels" :key="l.id" :label="l.name" :value="l.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="生日">
          <el-date-picker
            v-model="editForm.birthday"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="可选"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="地址">
          <el-input v-model="editForm.address" placeholder="可选" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="editForm.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" @click="submitEdit">保存</el-button>
      </template>
    </el-dialog>

    <!-- 会员详情抽屉 -->
    <el-drawer v-model="detailVisible" title="会员档案与资产详情" size="680px">
      <div v-if="currentDetail" class="detail-wrap">
        <div class="detail-header">
          <div>
            <h3>
              {{ currentDetail.name }}
              <el-tag size="small">{{ currentDetail.levelName }}</el-tag>
            </h3>
            <div class="sub-info">
              手机号：{{ currentDetail.phone }} ｜ 累计充值：{{ formatMoney(currentDetail.totalRecharge) }} ｜
              累计消费：{{ formatMoney(currentDetail.totalConsume) }} ｜ 积分：{{ currentDetail.points }}
            </div>
          </div>
          <el-button size="small" @click="openEditDialog(currentDetail)">编辑资料</el-button>
        </div>

        <div class="asset-cards">
          <div class="asset-box">
            <div class="asset-label">总可用余额</div>
            <div class="asset-val primary">{{ formatMoney(currentDetail.totalBalance) }}</div>
          </div>
          <div class="asset-box">
            <div class="asset-label">本金余额</div>
            <div class="asset-val">{{ formatMoney(currentDetail.principalBalance) }}</div>
          </div>
          <div class="asset-box">
            <div class="asset-label">赠送余额</div>
            <div class="asset-val gift">{{ formatMoney(currentDetail.giftBalance) }}</div>
          </div>
        </div>

        <div class="detail-actions">
          <el-button type="primary" :disabled="currentDetail.status !== 'active'" @click="openRechargeDialog(currentDetail)">
            储值充值
          </el-button>
          <el-button type="success" plain :disabled="currentDetail.status !== 'active'" @click="openSellCardDialog(currentDetail)">
            办理次卡
          </el-button>
          <el-button type="warning" plain @click="openAdjustDialog">手动调余额</el-button>
          <el-button
            type="danger"
            plain
            :disabled="currentDetail.status === 'refunded'"
            @click="openRefundDialog"
          >
            退卡清零
          </el-button>
        </div>

        <el-tabs v-model="detailTab" class="mt-16">
          <el-tab-pane :label="`持有次卡 (${currentDetail.cards.length})`" name="cards">
            <el-table :data="currentDetail.cards" border size="small">
              <el-table-column prop="name" label="次卡名称" />
              <el-table-column label="剩余/总次数" width="110">
                <template #default="{ row }">
                  <strong>{{ row.remainingTimes }}</strong> / {{ row.totalTimes }}
                </template>
              </el-table-column>
              <el-table-column label="有效期" width="115">
                <template #default="{ row }">{{ row.expiresAt || '永久有效' }}</template>
              </el-table-column>
              <el-table-column label="状态" width="85">
                <template #default="{ row }">
                  <el-tag
                    :type="row.status === 'active' ? 'success' : 'info'"
                    size="small"
                  >
                    {{ cardStatusLabel(row.status) }}
                  </el-tag>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <el-tab-pane :label="`充值记录 (${currentDetail.recentRecharges.length})`" name="recharges">
            <el-table :data="currentDetail.recentRecharges" border size="small">
              <el-table-column prop="createdAt" label="充值时间" width="160" />
              <el-table-column label="实充" width="90">
                <template #default="{ row }">{{ formatMoney(row.payAmount) }}</template>
              </el-table-column>
              <el-table-column label="赠送" width="85">
                <template #default="{ row }">{{ formatMoney(row.giftAmount) }}</template>
              </el-table-column>
              <el-table-column label="状态" width="80">
                <template #default="{ row }">
                  <el-tag :type="row.status === 'completed' ? 'success' : 'info'" size="small">
                    {{ row.status === 'completed' ? '正常' : '已撤销' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="90">
                <template #default="{ row }">
                  <el-button
                    v-if="row.status === 'completed'"
                    size="small"
                    type="danger"
                    link
                    @click="openRevokeRechargeDialog(row as RechargeRecordVO)"
                  >
                    撤销
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <el-tab-pane :label="`余额流水 (${currentDetail.recentBalanceLogs.length})`" name="logs">
            <el-table :data="currentDetail.recentBalanceLogs" border size="small">
              <el-table-column prop="createdAt" label="时间" width="155" />
              <el-table-column label="类型" width="95">
                <template #default="{ row }">{{ balanceTypeLabel(row.type) }}</template>
              </el-table-column>
              <el-table-column label="本金变动" width="95">
                <template #default="{ row }">{{ formatSignedMoney(row.principalChange) }}</template>
              </el-table-column>
              <el-table-column label="赠送变动" width="95">
                <template #default="{ row }">{{ formatSignedMoney(row.giftChange) }}</template>
              </el-table-column>
              <el-table-column prop="remark" label="备注" show-overflow-tooltip />
            </el-table>
          </el-tab-pane>

          <el-tab-pane :label="`积分流水 (${currentDetail.recentPointsLogs.length})`" name="points">
            <el-table :data="currentDetail.recentPointsLogs" border size="small">
              <el-table-column prop="createdAt" label="时间" width="155" />
              <el-table-column label="变动" width="80">
                <template #default="{ row }">
                  {{ row.pointsChange > 0 ? `+${row.pointsChange}` : row.pointsChange }}
                </template>
              </el-table-column>
              <el-table-column prop="pointsAfter" label="变动后" width="80" />
              <el-table-column prop="remark" label="说明" />
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </div>
    </el-drawer>

    <!-- 储值充值弹窗 -->
    <el-dialog v-model="rechargeVisible" title="会员储值充值" width="520px">
      <div v-if="targetMember" class="mb-12">
        会员：<strong>{{ targetMember.name }}</strong>（{{ targetMember.phone }}），当前余额：
        <strong>{{ formatMoney(targetMember.totalBalance) }}</strong>
      </div>

      <div v-if="rechargeRules.length > 0" class="rule-chips">
        <el-button
          v-for="r in rechargeRules"
          :key="r.id"
          :type="rechargeForm.ruleId === r.id ? 'primary' : 'default'"
          size="small"
          @click="selectRechargeRule(r)"
        >
          {{ r.name }}
        </el-button>
      </div>

      <el-form label-width="100px" class="mt-16">
        <el-form-item label="实充金额(元)">
          <el-input-number v-model="rechargeForm.payYuan" :min="1" :precision="2" />
        </el-form-item>
        <el-form-item label="赠送金额(元)">
          <el-input-number v-model="rechargeForm.giftYuan" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="收款方式">
          <el-radio-group v-model="rechargeForm.payMethod">
            <el-radio-button value="wechat">微信</el-radio-button>
            <el-radio-button value="alipay">支付宝</el-radio-button>
            <el-radio-button value="cash">现金</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="rechargeForm.remark" placeholder="可选" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rechargeVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitRecharge">确认充值</el-button>
      </template>
    </el-dialog>

    <!-- 办理次卡弹窗 -->
    <el-dialog v-model="sellCardVisible" title="办理次卡" width="480px">
      <el-form label-width="100px">
        <el-form-item label="选择次卡">
          <el-select v-model="sellCardForm.templateId" placeholder="请选择次卡模板" style="width: 100%">
            <el-option
              v-for="t in cardTemplates"
              :key="t.id"
              :label="`${t.name}（${formatMoney(t.price)} / ${t.totalTimes}次）`"
              :value="t.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="收款方式">
          <el-radio-group v-model="sellCardForm.payMethod">
            <el-radio-button value="wechat">微信</el-radio-button>
            <el-radio-button value="alipay">支付宝</el-radio-button>
            <el-radio-button value="cash">现金</el-radio-button>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="sellCardVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitSellCard">确认办卡</el-button>
      </template>
    </el-dialog>

    <!-- 手动调余额弹窗 -->
    <el-dialog v-model="adjustVisible" title="手动调整会员余额" width="460px">
      <el-form label-width="110px">
        <el-form-item label="本金变动(元)">
          <el-input-number v-model="adjustForm.principalYuan" :precision="2" />
          <span class="hint">正数增加，负数扣减</span>
        </el-form-item>
        <el-form-item label="赠送变动(元)">
          <el-input-number v-model="adjustForm.giftYuan" :precision="2" />
        </el-form-item>
        <el-form-item label="调整原因" required>
          <el-input v-model="adjustForm.reason" placeholder="必填，将记入操作日志" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="adjustVisible = false">取消</el-button>
        <el-button type="primary" @click="submitAdjust()">确认调整</el-button>
      </template>
    </el-dialog>

    <!-- 退卡弹窗 -->
    <el-dialog v-model="refundVisible" title="会员退卡清零" width="460px">
      <div v-if="currentDetail" class="mb-12">
        当前退卡规则：<strong>{{ authStore.settings.cardRefundRule === 'all' ? '退还全部余额' : '仅退还本金（赠送清零）' }}</strong>。
        预计实退：<strong>{{ formatMoney(estimatedRefundFen) }}</strong>
      </div>
      <el-form label-width="95px">
        <el-form-item label="退款方式">
          <el-radio-group v-model="refundForm.payMethod">
            <el-radio-button value="cash">现金</el-radio-button>
            <el-radio-button value="wechat">微信</el-radio-button>
            <el-radio-button value="alipay">支付宝</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="退卡原因" required>
          <el-input v-model="refundForm.reason" placeholder="必填，如：顾客搬家退卡" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="refundVisible = false">取消</el-button>
        <el-button type="danger" @click="submitRefund()">确认退卡</el-button>
      </template>
    </el-dialog>

    <!-- 充值撤销弹窗 -->
    <el-dialog v-model="revokeVisible" title="撤销充值记录" width="440px">
      <el-form label-width="90px">
        <el-form-item label="撤销原因" required>
          <el-input v-model="revokeReason" placeholder="必填，如：充错金额/充错手机号" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="revokeVisible = false">取消</el-button>
        <el-button type="danger" @click="submitRevokeRecharge()">确认撤销</el-button>
      </template>
    </el-dialog>

    <!-- 老会员导入预览弹窗 -->
    <el-dialog v-model="importPreviewVisible" title="老会员导入校验预览" width="760px">
      <div v-if="importPreview">
        <el-alert
          :type="importPreview.errorCount > 0 ? 'warning' : 'success'"
          :closable="false"
          class="mb-12"
          :title="`校验完成：通过 ${importPreview.validCount} 条，异常 ${importPreview.errorCount} 条`"
        />
        <el-tabs>
          <el-tab-pane :label="`校验通过 (${importPreview.validCount})`">
            <el-table :data="importPreview.validRows" border size="small" max-height="300">
              <el-table-column prop="rowNumber" label="行号" width="60" />
              <el-table-column prop="phone" label="手机号" width="125" />
              <el-table-column prop="name" label="姓名" width="100" />
              <el-table-column prop="levelName" label="等级" width="100" />
              <el-table-column label="期初本金" width="100">
                <template #default="{ row }">{{ formatMoney(row.principalFen) }}</template>
              </el-table-column>
              <el-table-column label="期初赠送" width="100">
                <template #default="{ row }">{{ formatMoney(row.giftFen) }}</template>
              </el-table-column>
            </el-table>
          </el-tab-pane>
          <el-tab-pane :label="`异常跳过 (${importPreview.errorCount})`">
            <el-table :data="importPreview.errors" border size="small" max-height="300">
              <el-table-column prop="rowNumber" label="行号" width="60" />
              <el-table-column prop="phone" label="手机号" width="130" />
              <el-table-column prop="name" label="姓名" width="100" />
              <el-table-column prop="reason" label="失败原因" />
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </div>
      <template #footer>
        <el-button @click="importPreviewVisible = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!importPreview || importPreview.validCount === 0"
          :loading="submitting"
          @click="confirmImport"
        >
          确认导入 {{ importPreview?.validCount ?? 0 }} 条有效记录
        </el-button>
      </template>
    </el-dialog>

    <!-- 店长授权弹窗 -->
    <AuthorizeDialog
      v-model="authDialogVisible"
      :permission="authDialogPermission"
      @authorized="onAuthorized"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { memberApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import AuthorizeDialog from '@renderer/components/AuthorizeDialog.vue';
import { formatMoney, yuanToFen } from '@shared/money';
import { PERMISSIONS, type Permission } from '@shared/permissions';
import type { AuthorizeResultVO } from '@shared/ipc';
import type {
  CardTemplateVO,
  MemberDetailVO,
  MemberImportPreviewVO,
  MemberLevelVO,
  MemberQuery,
  MemberVO,
  RechargeRecordVO,
  RechargeRuleVO
} from '@shared/member';

const authStore = useAuthStore();
const canManageSettings = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));
const canExport = computed(() => authStore.can(PERMISSIONS.DATA_EXPORT));
const canAdjustBalance = computed(() => authStore.can(PERMISSIONS.MEMBER_ADJUST_BALANCE));
const canRefund = computed(() => authStore.can(PERMISSIONS.ORDER_REFUND));

const loading = ref(false);
const submitting = ref(false);
const memberList = ref<MemberVO[]>([]);
const total = ref(0);
const levels = ref<MemberLevelVO[]>([]);
const rechargeRules = ref<RechargeRuleVO[]>([]);
const cardTemplates = ref<CardTemplateVO[]>([]);

const query = reactive<MemberQuery>({
  page: 1,
  pageSize: 20,
  keyword: '',
  levelId: undefined,
  status: undefined,
  birthdayMonth: undefined,
  inactiveDays: undefined
});

const editVisible = ref(false);
const editForm = reactive({
  id: undefined as number | undefined,
  phone: '',
  name: '',
  gender: 'unknown' as 'male' | 'female' | 'unknown',
  birthday: '' as string | null,
  address: '' as string | null,
  levelId: undefined as number | undefined,
  remark: '' as string | null
});

const detailVisible = ref(false);
const detailTab = ref('cards');
const currentDetail = ref<MemberDetailVO | null>(null);

const targetMember = ref<MemberVO | null>(null);
const rechargeVisible = ref(false);
const rechargeForm = reactive({
  ruleId: null as number | null,
  payYuan: 500,
  giftYuan: 50,
  payMethod: 'wechat' as 'cash' | 'wechat' | 'alipay',
  remark: ''
});

const sellCardVisible = ref(false);
const sellCardForm = reactive({
  templateId: undefined as number | undefined,
  payMethod: 'wechat' as 'cash' | 'wechat' | 'alipay'
});

const adjustVisible = ref(false);
const adjustForm = reactive({
  principalYuan: 0,
  giftYuan: 0,
  reason: ''
});

const refundVisible = ref(false);
const refundForm = reactive({
  payMethod: 'cash' as 'cash' | 'wechat' | 'alipay',
  reason: ''
});

const revokeVisible = ref(false);
const revokeTargetId = ref<number | null>(null);
const revokeReason = ref('');

const importPreviewVisible = ref(false);
const importPreview = ref<MemberImportPreviewVO | null>(null);

const authDialogVisible = ref(false);
const authDialogPermission = ref<Permission>(PERMISSIONS.MEMBER_ADJUST_BALANCE);
const pendingAction = ref<'adjust' | 'refund' | 'revoke' | null>(null);

const estimatedRefundFen = computed(() => {
  if (!currentDetail.value) return 0;
  return authStore.settings.cardRefundRule === 'all'
    ? currentDetail.value.totalBalance
    : currentDetail.value.principalBalance;
});

function formatSignedMoney(fen: number): string {
  return fen >= 0 ? `+${formatMoney(fen)}` : formatMoney(fen);
}

function cardStatusLabel(status: string): string {
  const map: Record<string, string> = {
    active: '可用',
    used_up: '已用完',
    expired: '已过期',
    revoked: '已作废'
  };
  return map[status] ?? status;
}

function balanceTypeLabel(type: string): string {
  const map: Record<string, string> = {
    recharge: '储值充值',
    consume: '订单消费',
    refund: '订单退款',
    gift: '活动赠送',
    adjust: '手动调账',
    card_refund: '会员退卡',
    init_import: '期初导入',
    recharge_revoke: '充值撤销'
  };
  return map[type] ?? type;
}

async function loadMeta(): Promise<void> {
  const [lvls, rules, tpls] = await Promise.all([
    memberApi.listLevels(),
    memberApi.listRechargeRules(false),
    memberApi.listCardTemplates(false)
  ]);
  if (lvls) levels.value = lvls;
  if (rules) rechargeRules.value = rules;
  if (tpls) cardTemplates.value = tpls;
}

async function loadList(): Promise<void> {
  loading.value = true;
  try {
    const res = await memberApi.list(query);
    if (res) {
      memberList.value = res.items;
      total.value = res.total;
    }
  } finally {
    loading.value = false;
  }
}

function handleSearch(): void {
  query.page = 1;
  void loadList();
}

function resetQuery(): void {
  query.keyword = '';
  query.levelId = undefined;
  query.status = undefined;
  query.birthdayMonth = undefined;
  query.inactiveDays = undefined;
  query.page = 1;
  void loadList();
}

function openEditDialog(row?: MemberVO): void {
  editForm.id = row?.id;
  editForm.phone = row?.phone ?? '';
  editForm.name = row?.name ?? '';
  editForm.gender = row?.gender ?? 'unknown';
  editForm.birthday = row?.birthday ?? '';
  editForm.address = row?.address ?? '';
  editForm.levelId = row?.levelId ?? levels.value[0]?.id;
  editForm.remark = row?.remark ?? '';
  editVisible.value = true;
}

async function submitEdit(): Promise<void> {
  const payload = {
    phone: editForm.phone,
    name: editForm.name,
    gender: editForm.gender,
    birthday: editForm.birthday || null,
    address: editForm.address || null,
    levelId: editForm.levelId,
    remark: editForm.remark || null
  };
  const res = editForm.id
    ? await memberApi.update({ id: editForm.id, ...payload })
    : await memberApi.create(payload);
  if (res) {
    ElMessage.success(editForm.id ? '会员资料已更新' : '新会员创建成功');
    editVisible.value = false;
    await loadList();
    if (currentDetail.value && currentDetail.value.id === res.id) {
      const d = await memberApi.detail(res.id);
      if (d) currentDetail.value = d;
    }
  }
}

async function openDetail(row: MemberVO): Promise<void> {
  const detail = await memberApi.detail(row.id);
  if (detail) {
    currentDetail.value = detail;
    detailVisible.value = true;
  }
}

function openRechargeDialog(row: MemberVO): void {
  targetMember.value = row;
  const firstRule = rechargeRules.value[0];
  rechargeForm.ruleId = firstRule?.id ?? null;
  rechargeForm.payYuan = firstRule ? Number((firstRule.payAmount / 100).toFixed(2)) : 500;
  rechargeForm.giftYuan = firstRule ? Number((firstRule.giftAmount / 100).toFixed(2)) : 0;
  rechargeForm.payMethod = 'wechat';
  rechargeForm.remark = '';
  rechargeVisible.value = true;
}

function selectRechargeRule(rule: RechargeRuleVO): void {
  rechargeForm.ruleId = rule.id;
  rechargeForm.payYuan = Number((rule.payAmount / 100).toFixed(2));
  rechargeForm.giftYuan = Number((rule.giftAmount / 100).toFixed(2));
}

async function submitRecharge(): Promise<void> {
  if (!targetMember.value) return;
  submitting.value = true;
  try {
    const detail = await memberApi.recharge({
      memberId: targetMember.value.id,
      ruleId: rechargeForm.ruleId,
      payAmount: yuanToFen(rechargeForm.payYuan),
      giftAmount: yuanToFen(rechargeForm.giftYuan),
      payMethod: rechargeForm.payMethod,
      remark: rechargeForm.remark
    });
    if (detail) {
      ElMessage.success('储值充值成功');
      rechargeVisible.value = false;
      currentDetail.value = detail;
      await loadList();
    }
  } finally {
    submitting.value = false;
  }
}

function openSellCardDialog(row: MemberVO): void {
  targetMember.value = row;
  sellCardForm.templateId = cardTemplates.value[0]?.id;
  sellCardForm.payMethod = 'wechat';
  sellCardVisible.value = true;
}

async function submitSellCard(): Promise<void> {
  if (!targetMember.value || !sellCardForm.templateId) {
    ElMessage.warning('请先选择次卡模板');
    return;
  }
  submitting.value = true;
  try {
    const detail = await memberApi.sellCard({
      memberId: targetMember.value.id,
      templateId: sellCardForm.templateId,
      payMethod: sellCardForm.payMethod
    });
    if (detail) {
      ElMessage.success('次卡办理成功');
      sellCardVisible.value = false;
      currentDetail.value = detail;
      await loadList();
    }
  } finally {
    submitting.value = false;
  }
}

function openAdjustDialog(): void {
  adjustForm.principalYuan = 0;
  adjustForm.giftYuan = 0;
  adjustForm.reason = '';
  adjustVisible.value = true;
}

async function submitAdjust(authToken?: string): Promise<void> {
  if (!currentDetail.value) return;
  if (!adjustForm.reason.trim()) {
    ElMessage.warning('请填写调整原因');
    return;
  }
  if (!canAdjustBalance.value && !authToken) {
    authDialogPermission.value = PERMISSIONS.MEMBER_ADJUST_BALANCE;
    pendingAction.value = 'adjust';
    authDialogVisible.value = true;
    return;
  }
  const detail = await memberApi.adjustBalance({
    memberId: currentDetail.value.id,
    principalDelta: yuanToFen(adjustForm.principalYuan),
    giftDelta: yuanToFen(adjustForm.giftYuan),
    reason: adjustForm.reason,
    authToken
  });
  if (detail) {
    ElMessage.success('余额已调整');
    adjustVisible.value = false;
    currentDetail.value = detail;
    await loadList();
  }
}

function openRefundDialog(): void {
  refundForm.payMethod = 'cash';
  refundForm.reason = '';
  refundVisible.value = true;
}

async function submitRefund(authToken?: string): Promise<void> {
  if (!currentDetail.value) return;
  if (!refundForm.reason.trim()) {
    ElMessage.warning('请填写退卡原因');
    return;
  }
  if (!canAdjustBalance.value && !authToken) {
    authDialogPermission.value = PERMISSIONS.MEMBER_ADJUST_BALANCE;
    pendingAction.value = 'refund';
    authDialogVisible.value = true;
    return;
  }
  const res = await memberApi.refundCard({
    memberId: currentDetail.value.id,
    payMethod: refundForm.payMethod,
    reason: refundForm.reason,
    authToken
  });
  if (res) {
    ElMessage.success(`退卡成功，实退 ${formatMoney(res.refundedFen)}`);
    refundVisible.value = false;
    currentDetail.value = res.detail;
    await loadList();
  }
}

function openRevokeRechargeDialog(row: RechargeRecordVO): void {
  revokeTargetId.value = row.id;
  revokeReason.value = '';
  revokeVisible.value = true;
}

async function submitRevokeRecharge(authToken?: string): Promise<void> {
  if (!revokeTargetId.value) return;
  if (!revokeReason.value.trim()) {
    ElMessage.warning('请填写撤销原因');
    return;
  }
  if (!canRefund.value && !authToken) {
    authDialogPermission.value = PERMISSIONS.ORDER_REFUND;
    pendingAction.value = 'revoke';
    authDialogVisible.value = true;
    return;
  }
  const detail = await memberApi.revokeRecharge({
    rechargeId: revokeTargetId.value,
    reason: revokeReason.value,
    authToken
  });
  if (detail) {
    ElMessage.success('充值记录已撤销');
    revokeVisible.value = false;
    currentDetail.value = detail;
    await loadList();
  }
}

function onAuthorized(res: AuthorizeResultVO): void {
  if (pendingAction.value === 'adjust') void submitAdjust(res.authToken);
  else if (pendingAction.value === 'refund') void submitRefund(res.authToken);
  else if (pendingAction.value === 'revoke') void submitRevokeRecharge(res.authToken);
  pendingAction.value = null;
}

async function downloadTemplate(): Promise<void> {
  const res = await memberApi.exportImportTemplate();
  if (res) {
    ElMessage.success(`模板已保存至：${res.filePath}`);
  }
}

async function startImportExcel(): Promise<void> {
  const preview = await memberApi.previewImportExcel();
  if (preview) {
    importPreview.value = preview;
    importPreviewVisible.value = true;
  }
}

async function confirmImport(): Promise<void> {
  if (!importPreview.value) return;
  submitting.value = true;
  try {
    const res = await memberApi.confirmImport(importPreview.value.validRows);
    if (res) {
      ElMessage.success(`老会员导入完成：成功 ${res.imported} 人，跳过 ${res.skipped} 人`);
      importPreviewVisible.value = false;
      await loadList();
    }
  } finally {
    submitting.value = false;
  }
}

async function exportExcel(): Promise<void> {
  const res = await memberApi.exportExcel(query);
  if (res) {
    ElMessage.success(`会员列表已导出至：${res.filePath}`);
  }
}

onMounted(async () => {
  await loadMeta();
  await loadList();
});
</script>

<style scoped>
.members-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.filter-card,
.table-card {
  border-radius: 12px;
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.action-row {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.sub-text {
  font-size: 12px;
  color: #64748b;
}

.balance-total {
  font-weight: 700;
  color: var(--color-primary);
}

.pagination-row {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
}

.detail-wrap {
  padding: 0 4px;
}

.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 14px;
}

.detail-header h3 {
  margin: 0 0 6px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.sub-info {
  font-size: 13px;
  color: #64748b;
}

.asset-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 14px;
}

.asset-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 12px;
}

.asset-label {
  font-size: 12px;
  color: #64748b;
}

.asset-val {
  margin-top: 4px;
  font-size: 20px;
  font-weight: 700;
}

.asset-val.primary {
  color: var(--color-primary);
}

.asset-val.gift {
  color: #ea580c;
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rule-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.mt-16 {
  margin-top: 16px;
}

.mb-12 {
  margin-bottom: 12px;
}

.hint {
  margin-left: 8px;
  font-size: 12px;
  color: #64748b;
}
</style>
