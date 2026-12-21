<template>
  <div class="setup-page">
    <div class="setup-card">
      <div class="setup-header">
        <h1>欢迎使用洗衣店收银系统</h1>
        <p>首次运行请完成门店基础信息与店长 PIN 码设置</p>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        size="large"
        class="setup-form"
      >
        <el-divider content-position="left">第一步：门店信息</el-divider>
        <el-form-item label="店铺名称" prop="shopName">
          <el-input v-model="form.shopName" placeholder="例如：洁净干洗生活馆" />
        </el-form-item>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="联系电话" prop="shopPhone">
              <el-input v-model="form.shopPhone" placeholder="小票上显示的联系电话" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="店铺地址" prop="shopAddress">
              <el-input v-model="form.shopAddress" placeholder="门店详细地址" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-divider content-position="left">第二步：设置店长账号</el-divider>
        <el-form-item label="店长姓名" prop="managerName">
          <el-input v-model="form.managerName" placeholder="例如：张店长" />
        </el-form-item>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="登录 PIN 码（4~6 位数字）" prop="pin">
              <el-input v-model="form.pin" type="password" maxlength="6" show-password />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="再次确认 PIN 码" prop="confirmPin">
              <el-input v-model="form.confirmPin" type="password" maxlength="6" show-password />
            </el-form-item>
          </el-col>
        </el-row>

        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="系统完全离线运行，请妥善牢记店长 PIN 码（建议启用后增设备用店长）。"
          class="setup-alert"
        />

        <el-button
          type="primary"
          size="large"
          class="submit-btn"
          :loading="submitting"
          @click="handleSubmit"
        >
          完成初始化并进入登录
        </el-button>
      </el-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import { authApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';

const router = useRouter();
const authStore = useAuthStore();
const formRef = ref<FormInstance>();
const submitting = ref(false);

const form = reactive({
  shopName: '',
  shopPhone: '',
  shopAddress: '',
  managerName: '店长',
  pin: '',
  confirmPin: ''
});

const rules: FormRules = {
  shopName: [{ required: true, message: '请输入店铺名称', trigger: 'blur' }],
  managerName: [{ required: true, message: '请输入店长姓名', trigger: 'blur' }],
  pin: [
    { required: true, message: '请输入 4~6 位数字 PIN 码', trigger: 'blur' },
    { pattern: /^\d{4,6}$/, message: 'PIN 码必须为 4~6 位纯数字', trigger: 'blur' }
  ],
  confirmPin: [
    { required: true, message: '请再次输入 PIN 码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value !== form.pin) {
          callback(new Error('两次输入的 PIN 码不一致'));
        } else {
          callback();
        }
      },
      trigger: 'blur'
    }
  ]
};

async function handleSubmit(): Promise<void> {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    await authApi.initSetup({
      shopName: form.shopName,
      shopPhone: form.shopPhone,
      shopAddress: form.shopAddress,
      managerName: form.managerName,
      pin: form.pin
    });
    await authStore.bootstrap();
    ElMessage.success('初始化完成，请使用店长 PIN 码登录');
    await router.replace('/login');
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.setup-page {
  min-height: 100vh;
  background: linear-gradient(135deg, #ecfeff 0%, #f0f9ff 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.setup-card {
  width: 680px;
  background: #ffffff;
  border-radius: 16px;
  padding: 36px 40px;
  box-shadow: 0 12px 36px rgba(14, 116, 144, 0.12);
}

.setup-header {
  text-align: center;
  margin-bottom: 24px;
}

.setup-header h1 {
  margin: 0;
  font-size: 26px;
  color: #0e7490;
}

.setup-header p {
  margin: 8px 0 0;
  color: #64748b;
  font-size: 16px;
}

.setup-alert {
  margin-bottom: 20px;
}

.submit-btn {
  width: 100%;
  height: 50px;
  font-size: 18px;
}
</style>
