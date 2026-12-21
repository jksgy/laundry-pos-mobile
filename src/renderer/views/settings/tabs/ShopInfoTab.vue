<template>
  <el-card shadow="never" class="tab-card">
    <template #header>
      <div class="card-title">店铺基础信息</div>
    </template>

    <el-form :model="form" label-width="110px" size="large" class="form-box">
      <el-form-item label="店铺名称">
        <el-input v-model="form.shopName" :disabled="!canEdit" placeholder="请输入店铺名称" />
      </el-form-item>
      <el-form-item label="联系电话">
        <el-input v-model="form.shopPhone" :disabled="!canEdit" placeholder="请输入门店服务电话" />
      </el-form-item>
      <el-form-item label="店铺地址">
        <el-input v-model="form.shopAddress" :disabled="!canEdit" placeholder="请输入门店详细地址" />
      </el-form-item>
      <el-form-item v-if="canEdit">
        <el-button type="primary" :loading="saving" @click="handleSave">保存店铺信息</el-button>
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

const authStore = useAuthStore();
const canEdit = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));
const saving = ref(false);

const form = reactive({
  shopName: '',
  shopPhone: '',
  shopAddress: ''
});

onMounted(async () => {
  await authStore.refreshSettings();
  form.shopName = authStore.settings.shopName;
  form.shopPhone = authStore.settings.shopPhone;
  form.shopAddress = authStore.settings.shopAddress;
});

async function handleSave(): Promise<void> {
  if (!form.shopName.trim()) {
    ElMessage.warning('店铺名称不能为空');
    return;
  }
  saving.value = true;
  try {
    await settingApi.update({
      patch: {
        shopName: form.shopName.trim(),
        shopPhone: form.shopPhone.trim(),
        shopAddress: form.shopAddress.trim()
      }
    });
    await authStore.refreshSettings();
    ElMessage.success('店铺信息已保存');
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
  max-width: 560px;
}
</style>
