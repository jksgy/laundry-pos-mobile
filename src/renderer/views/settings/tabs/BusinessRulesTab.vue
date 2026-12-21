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

      <el-form-item v-if="canEdit">
        <el-button type="primary" :loading="saving" @click="handleSave">保存业务规则</el-button>
      </el-form-item>
    </el-form>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { settingApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { PERMISSIONS } from '@shared/permissions';
import type { RoundOffRule } from '@shared/settings';

const authStore = useAuthStore();
const canEdit = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));
const saving = ref(false);

const form = reactive<{
  autoLockMinutes: number;
  defaultPickupDays: number;
  roundOffRule: RoundOffRule;
  allowCreditOrder: boolean;
}>({
  autoLockMinutes: 15,
  defaultPickupDays: 3,
  roundOffRule: 'none',
  allowCreditOrder: true
});

onMounted(async () => {
  await authStore.refreshSettings();
  form.autoLockMinutes = authStore.settings.autoLockMinutes;
  form.defaultPickupDays = authStore.settings.defaultPickupDays;
  form.roundOffRule = authStore.settings.roundOffRule;
  form.allowCreditOrder = authStore.settings.allowCreditOrder;
});

async function handleSave(): Promise<void> {
  saving.value = true;
  try {
    await settingApi.update({
      patch: {
        autoLockMinutes: form.autoLockMinutes,
        defaultPickupDays: form.defaultPickupDays,
        roundOffRule: form.roundOffRule,
        allowCreditOrder: form.allowCreditOrder
      }
    });
    await authStore.refreshSettings();
    ElMessage.success('业务规则已保存');
  } finally {
    saving.value = false;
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
</style>
