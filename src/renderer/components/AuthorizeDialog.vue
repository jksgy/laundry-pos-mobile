<template>
  <el-dialog
    :model-value="modelValue"
    title="店长临时授权"
    width="460px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="auth-dialog-body">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        :title="`该操作需要【${permissionLabel}】权限，请由有权限的店长输入 PIN 授权`"
      />

      <el-form label-position="top" class="auth-form">
        <el-form-item label="选择授权人">
          <el-select v-model="selectedStaffId" placeholder="请选择店长" size="large" class="w-full">
            <el-option
              v-for="item in candidates"
              :key="item.id"
              :label="`${item.name}（${item.role === 'manager' ? '店长' : '店员'}）`"
              :value="item.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="输入 PIN 码（4~6 位数字）">
          <el-input
            v-model="pin"
            type="password"
            maxlength="6"
            show-password
            size="large"
            placeholder="请输入授权人 PIN 码"
            @keyup.enter="handleSubmit"
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer>
      <el-button size="large" @click="handleCancel">取消</el-button>
      <el-button type="primary" size="large" :loading="submitting" @click="handleSubmit">
        确认授权
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { authApi } from '@renderer/api';
import type { AuthorizeResultVO, StaffLoginCardVO } from '@shared/ipc';
import { PERMISSION_LABELS, type Permission } from '@shared/permissions';

const props = defineProps<{
  modelValue: boolean;
  permission: Permission;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'authorized', result: AuthorizeResultVO): void;
}>();

const candidates = ref<StaffLoginCardVO[]>([]);
const selectedStaffId = ref<number | null>(null);
const pin = ref('');
const submitting = ref(false);

const permissionLabel = computed(() => PERMISSION_LABELS[props.permission] ?? props.permission);

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return;
    pin.value = '';
    const list = await authApi.loginList();
    candidates.value = list;
    const manager = list.find((s) => s.role === 'manager');
    selectedStaffId.value = manager?.id ?? list[0]?.id ?? null;
  }
);

function handleCancel(): void {
  emit('update:modelValue', false);
}

async function handleSubmit(): Promise<void> {
  if (!selectedStaffId.value) {
    ElMessage.warning('请选择授权人');
    return;
  }
  if (!/^\d{4,6}$/.test(pin.value)) {
    ElMessage.warning('请输入 4~6 位数字 PIN 码');
    return;
  }

  submitting.value = true;
  try {
    const res = await authApi.authorize({
      staffId: selectedStaffId.value,
      pin: pin.value,
      permission: props.permission
    });
    ElMessage.success(`已获得 ${res.authorizerName} 授权`);
    emit('authorized', res);
    emit('update:modelValue', false);
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.auth-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.auth-form {
  margin-top: 4px;
}

.w-full {
  width: 100%;
}
</style>
