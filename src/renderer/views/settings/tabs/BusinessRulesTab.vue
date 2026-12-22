<template>
  <el-card shadow="never" class="tab-card">
    <template #header>
      <div class="card-title">业务规则配置</div>
    </template>

    <el-form :model="form" label-width="180px" size="large" class="form-box">
      <el-form-item label="自动锁屏时间（分钟）">
        <el-input-number
          v-model="form.autoLockMinutes"
          :min="0"
          :max="240"
          :disabled="!canEdit"
        />
        <span class="hint">无操作达到设定分钟数后自动锁屏，设为 0 关闭</span>
      </el-form-item>

      <el-form-item label="默认取衣天数">
        <el-input-number
          v-model="form.defaultPickupDays"
          :min="1"
          :max="30"
          :disabled="!canEdit"
        />
      </el-form-item>

      <el-form-item label="抹零规则">
        <el-select v-model="form.roundOffRule" :disabled="!canEdit">
          <el-option label="不抹零" value="none" />
          <el-option label="抹分（向下到角）" value="fen" />
          <el-option label="抹角（向下到元）" value="jiao" />
          <el-option label="四舍五入到元" value="yuan" />
        </el-select>
      </el-form-item>

      <el-form-item label="允许取衣时付款（挂账）">
        <el-switch v-model="form.allowCreditOrder" :disabled="!canEdit" />
      </el-form-item>

      <el-divider content-position="left">超期保管费与返洗规则</el-divider>

      <el-form-item label="启用超期保管费">
        <el-switch v-model="form.storageFeeEnabled" :disabled="!canEdit" />
      </el-form-item>

      <template v-if="form.storageFeeEnabled">
        <el-form-item label="免费保管天数">
          <el-input-number
            v-model="form.storageFreeDays"
            :min="0"
            :max="365"
            :disabled="!canEdit"
          />
          <span class="hint">洗完超过此天数开始计收保管费</span>
        </el-form-item>
        <el-form-item label="计费方式">
          <el-radio-group v-model="form.storageFeeMode" :disabled="!canEdit">
            <el-radio value="daily">按天计费</el-radio>
            <el-radio value="monthly">按月计费（每30天）</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="单价（元/件）">
          <el-input-number
            v-model="form.storageFeeUnitYuan"
            :min="0"
            :precision="2"
            :disabled="!canEdit"
          />
        </el-form-item>
        <el-form-item label="单件封顶（元）">
          <el-input-number
            v-model="form.storageFeeCapYuan"
            :min="0"
            :precision="2"
            :disabled="!canEdit"
          />
          <span class="hint">设为 0 表示不封顶</span>
        </el-form-item>
      </template>

      <el-form-item label="取走后允许返洗天数">
        <el-input-number
          v-model="form.rewashAllowedDays"
          :min="1"
          :max="60"
          :disabled="!canEdit"
        />
      </el-form-item>

      <el-form-item label="启用耗材库存管理">
        <el-switch v-model="form.consumablesEnabled" :disabled="!canEdit" />
        <span class="hint">开启后左侧导航显示「耗材」管理并在首页提示低库存预警</span>
      </el-form-item>

      <el-form-item label="Windows 开机自动启动">
        <el-switch v-model="form.autoLaunchOnBoot" :disabled="!canEdit" />
        <span class="hint">电脑开机后自动启动收银系统（正式安装版生效）</span>
      </el-form-item>

      <el-form-item v-if="canEdit">
        <el-button type="primary" :loading="saving" @click="handleSave">保存业务规则</el-button>
      </el-form-item>

      <el-divider content-position="left">格架批量生成</el-divider>
      <el-form-item label="排号（逗号分隔）">
        <el-input v-model="rackRowsInput" placeholder="如 A,B,C,D" style="width: 240px" :disabled="!canEdit" />
      </el-form-item>
      <el-form-item label="每排格架数量">
        <el-input-number v-model="rackCountPerRow" :min="1" :max="200" :disabled="!canEdit" />
        <el-button
          v-if="canEdit"
          type="success"
          plain
          class="ml-12"
          :loading="generatingRacks"
          @click="handleGenerateRacks"
        >
          一键生成格架
        </el-button>
      </el-form-item>
    </el-form>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { rackApi, settingApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { yuanToFen } from '@shared/money';
import { PERMISSIONS } from '@shared/permissions';
import type { RoundOffRule, StorageFeeMode } from '@shared/settings';

const authStore = useAuthStore();
const canEdit = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));
const saving = ref(false);
const generatingRacks = ref(false);
const rackRowsInput = ref('A,B,C');
const rackCountPerRow = ref(20);

const form = reactive<{
  autoLockMinutes: number;
  defaultPickupDays: number;
  roundOffRule: RoundOffRule;
  allowCreditOrder: boolean;
  storageFeeEnabled: boolean;
  storageFreeDays: number;
  storageFeeMode: StorageFeeMode;
  storageFeeUnitYuan: number;
  storageFeeCapYuan: number;
  rewashAllowedDays: number;
  consumablesEnabled: boolean;
  autoLaunchOnBoot: boolean;
}>({
  autoLockMinutes: 15,
  defaultPickupDays: 3,
  roundOffRule: 'none',
  allowCreditOrder: true,
  storageFeeEnabled: true,
  storageFreeDays: 30,
  storageFeeMode: 'daily',
  storageFeeUnitYuan: 1,
  storageFeeCapYuan: 50,
  rewashAllowedDays: 7,
  consumablesEnabled: false,
  autoLaunchOnBoot: false
});

onMounted(async () => {
  await authStore.refreshSettings();
  form.autoLockMinutes = authStore.settings.autoLockMinutes;
  form.defaultPickupDays = authStore.settings.defaultPickupDays;
  form.roundOffRule = authStore.settings.roundOffRule;
  form.allowCreditOrder = authStore.settings.allowCreditOrder;
  form.storageFeeEnabled = authStore.settings.storageFeeEnabled;
  form.storageFreeDays = authStore.settings.storageFreeDays;
  form.storageFeeMode = authStore.settings.storageFeeMode;
  form.storageFeeUnitYuan = Number((authStore.settings.storageFeeUnitFen / 100).toFixed(2));
  form.storageFeeCapYuan = Number((authStore.settings.storageFeeCapFen / 100).toFixed(2));
  form.rewashAllowedDays = authStore.settings.rewashAllowedDays;
  form.consumablesEnabled = authStore.settings.consumablesEnabled;
  form.autoLaunchOnBoot = authStore.settings.autoLaunchOnBoot;
});

async function handleSave(): Promise<void> {
  saving.value = true;
  try {
    await settingApi.update({
      patch: {
        autoLockMinutes: form.autoLockMinutes,
        defaultPickupDays: form.defaultPickupDays,
        roundOffRule: form.roundOffRule,
        allowCreditOrder: form.allowCreditOrder,
        storageFeeEnabled: form.storageFeeEnabled,
        storageFreeDays: form.storageFreeDays,
        storageFeeMode: form.storageFeeMode,
        storageFeeUnitFen: yuanToFen(form.storageFeeUnitYuan),
        storageFeeCapFen: yuanToFen(form.storageFeeCapYuan),
        rewashAllowedDays: form.rewashAllowedDays,
        consumablesEnabled: form.consumablesEnabled,
        autoLaunchOnBoot: form.autoLaunchOnBoot
      }
    });
    await authStore.refreshSettings();
    ElMessage.success('业务规则已保存');
  } finally {
    saving.value = false;
  }
}

async function handleGenerateRacks(): Promise<void> {
  const rows = rackRowsInput.value
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  generatingRacks.value = true;
  try {
    const res = await rackApi.generate({ rows, countPerRow: rackCountPerRow.value });
    if (res) {
      ElMessage.success(`格架生成完成：新增 ${res.created} 格，当前共 ${res.total} 格`);
    }
  } finally {
    generatingRacks.value = false;
  }
}
</script>

<style scoped>
.tab-card {
  border-radius: 12px;
}
.card-title {
  font-size: 18px;
  font-weight: 600;
}
.form-box {
  max-width: 680px;
}
.hint {
  margin-left: 12px;
  color: #64748b;
  font-size: 14px;
}
.ml-12 {
  margin-left: 12px;
}
</style>
