<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ height: '62%' }"
    @update:show="emit('update:show', $event)"
    @opened="onOpened"
  >
    <div class="auth-sheet">
      <div class="auth-head">
        <span>店长临时授权</span>
        <van-icon name="cross" size="20" @click="emit('update:show', false)" />
      </div>

      <div class="auth-tip">{{ reasonText || '当前账号无此权限，请店长选择姓名并输入 PIN 码授权' }}</div>

      <div class="manager-grid">
        <button
          v-for="m in managers"
          :key="m.id"
          type="button"
          class="mgr-btn"
          :class="{ active: selectedManagerId === m.id }"
          @click="selectedManagerId = m.id"
        >
          {{ m.name }}（店长）
        </button>
      </div>

      <van-field
        v-model="pin"
        label="店长 PIN"
        type="password"
        inputmode="numeric"
        maxlength="6"
        placeholder="输入 4~6 位店长 PIN 码"
        clearable
      />

      <div class="auth-foot">
        <van-button
          type="primary"
          block
          round
          size="large"
          :loading="submitting"
          :disabled="!selectedManagerId || pin.length < 4"
          @click="submitAuthorize"
        >
          确认授权并继续
        </van-button>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { showFailToast, showSuccessToast } from 'vant';
import { IPC_CHANNELS, type AuthorizeResultVO, type StaffLoginCardVO } from '@shared/ipc';
import type { Permission } from '@shared/permissions';
import { mobileApi } from '@/api/client';

const props = defineProps<{
  show: boolean;
  permission: Permission;
  reasonText?: string;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'authorized', authToken: string): void;
}>();

const managers = ref<StaffLoginCardVO[]>([]);
const selectedManagerId = ref<number | null>(null);
const pin = ref('');
const submitting = ref(false);

async function onOpened(): Promise<void> {
  pin.value = '';
  try {
    const all = await mobileApi.loginList();
    managers.value = all.filter((s) => s.role === 'manager');
    if (managers.value.length > 0) {
      selectedManagerId.value = managers.value[0].id;
    }
  } catch (err) {
    showFailToast((err as Error).message || '获取店长列表失败');
  }
}

async function submitAuthorize(): Promise<void> {
  if (!selectedManagerId.value || pin.value.length < 4) return;
  submitting.value = true;
  try {
    const res = await mobileApi.rpc<AuthorizeResultVO>(IPC_CHANNELS.AUTH_AUTHORIZE, {
      staffId: selectedManagerId.value,
      pin: pin.value,
      permission: props.permission
    });
    showSuccessToast(`${res.authorizerName} 授权通过`);
    emit('update:show', false);
    emit('authorized', res.authToken);
  } catch (err) {
    pin.value = '';
    showFailToast((err as Error).message || '店长 PIN 校验失败');
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.auth-sheet {
  padding: 16px;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.auth-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 10px;
}

.auth-tip {
  background: #fffbeb;
  color: #b45309;
  font-size: 13px;
  padding: 10px 12px;
  border-radius: 10px;
  margin-bottom: 14px;
}

.manager-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.mgr-btn {
  border: 1.5px solid #cbd5e1;
  background: #ffffff;
  border-radius: 10px;
  padding: 8px 14px;
  font-size: 14px;
  font-weight: 600;
}

.mgr-btn.active {
  border-color: #0f766e;
  background: #f0fdfa;
  color: #0f766e;
}

.auth-foot {
  margin-top: auto;
  padding-top: 14px;
}
</style>
