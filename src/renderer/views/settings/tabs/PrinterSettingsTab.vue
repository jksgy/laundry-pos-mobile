<template>
  <el-card shadow="never" class="tab-card">
    <template #header>
      <div class="header-row">
        <span class="card-title">小票机、标签机与钱箱设置</span>
        <div class="btn-group">
          <el-button @click="handleTestPrint('receipt')">测试打印小票</el-button>
          <el-button @click="handleTestPrint('label')">测试打印标签</el-button>
          <el-button type="warning" plain @click="handleOpenCashbox">手动开钱箱</el-button>
        </div>
      </div>
    </template>

    <el-form :model="form" label-width="170px" size="large" class="form-box">
      <el-divider content-position="left">顾客小票打印机</el-divider>
      <el-form-item label="小票打印方式">
        <el-radio-group v-model="form.receiptMode" :disabled="!canEdit">
          <el-radio value="system">Windows 系统驱动（推荐，免配置）</el-radio>
          <el-radio value="escpos_net">ESC/POS 网口直连（支持钱箱脉冲）</el-radio>
        </el-radio-group>
      </el-form-item>

      <el-form-item v-if="form.receiptMode === 'system'" label="选择系统小票机">
        <el-select v-model="form.receiptPrinterName" :disabled="!canEdit" placeholder="请选择打印机" style="width: 340px">
          <el-option
            v-for="p in printers"
            :key="p.name"
            :label="`${p.displayName}${p.isDefault ? ' (默认)' : ''}`"
            :value="p.name"
          />
        </el-select>
      </el-form-item>

      <template v-else>
        <el-form-item label="网口打印机 IP">
          <el-input v-model="form.receiptNetHost" :disabled="!canEdit" placeholder="例如 192.168.1.100" style="width: 240px" />
          <span class="ml-12">端口：</span>
          <el-input-number v-model="form.receiptNetPort" :disabled="!canEdit" :min="1" :max="65535" />
        </el-form-item>
      </template>

      <el-form-item label="纸张宽度 / 打印联数">
        <el-radio-group v-model="form.receiptPaperWidth" :disabled="!canEdit">
          <el-radio :value="58">58mm</el-radio>
          <el-radio :value="80">80mm</el-radio>
        </el-radio-group>
        <span class="ml-24">打印份数：</span>
        <el-radio-group v-model="form.receiptCopies" :disabled="!canEdit">
          <el-radio :value="1">1 联</el-radio>
          <el-radio :value="2">2 联</el-radio>
        </el-radio-group>
      </el-form-item>

      <el-form-item label="小票显示选项">
        <el-checkbox v-model="form.receiptShowDefects" :disabled="!canEdit">显示衣物瑕疵</el-checkbox>
        <el-checkbox v-model="form.receiptShowPhone" :disabled="!canEdit">显示顾客手机号</el-checkbox>
        <el-checkbox v-model="form.autoPrintOnOrder" :disabled="!canEdit">结算后自动打印</el-checkbox>
        <el-checkbox v-model="form.autoOpenCashboxOnCash" :disabled="!canEdit">现金结算自动开钱箱</el-checkbox>
      </el-form-item>

      <el-form-item label="页脚提示语">
        <el-input v-model="form.receiptFooter" :disabled="!canEdit" />
      </el-form-item>

      <el-form-item label="免责声明">
        <el-input v-model="form.receiptDisclaimer" type="textarea" :rows="2" :disabled="!canEdit" />
      </el-form-item>

      <el-divider content-position="left">衣物标签/水洗唛打印机</el-divider>
      <el-form-item label="选择标签打印机">
        <el-select v-model="form.labelPrinterName" :disabled="!canEdit" placeholder="请选择标签机" style="width: 340px">
          <el-option
            v-for="p in printers"
            :key="p.name"
            :label="`${p.displayName}${p.isDefault ? ' (默认)' : ''}`"
            :value="p.name"
          />
        </el-select>
      </el-form-item>

      <el-form-item label="标签纸尺寸">
        <el-radio-group v-model="form.labelWidthMm" :disabled="!canEdit">
          <el-radio :value="40">40 × 30 mm</el-radio>
          <el-radio :value="50">50 × 30 mm</el-radio>
        </el-radio-group>
      </el-form-item>

      <el-form-item v-if="canEdit">
        <el-button type="primary" :loading="saving" @click="handleSave">保存打印设置</el-button>
      </el-form-item>
    </el-form>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { printerApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { PERMISSIONS } from '@shared/permissions';
import { DEFAULT_PRINTER_CONFIG, type PrinterConfig, type SystemPrinterInfo } from '@shared/printer';

const authStore = useAuthStore();
const canEdit = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));

const printers = ref<SystemPrinterInfo[]>([]);
const form = reactive<PrinterConfig>({ ...DEFAULT_PRINTER_CONFIG });
const saving = ref(false);

onMounted(async () => {
  const [list, cfg] = await Promise.all([printerApi.list(), printerApi.getConfig()]);
  printers.value = list;
  Object.assign(form, cfg);
});

async function handleSave(): Promise<void> {
  saving.value = true;
  try {
    const saved = await printerApi.saveConfig({ ...form });
    Object.assign(form, saved);
    ElMessage.success('打印配置已保存');
  } finally {
    saving.value = false;
  }
}

async function handleTestPrint(type: 'receipt' | 'label'): Promise<void> {
  await printerApi.test(type);
  ElMessage.success(type === 'receipt' ? '测试小票已发送' : '测试标签已发送');
}

async function handleOpenCashbox(): Promise<void> {
  await printerApi.openCashbox('设置页手动测试开钱箱');
  ElMessage.success('已发送开钱箱指令');
}
</script>

<style scoped>
.tab-card {
  border-radius: 12px;
}
.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.card-title {
  font-size: 18px;
  font-weight: 600;
}
.btn-group {
  display: flex;
  gap: 10px;
}
.form-box {
  max-width: 780px;
}
.ml-12 {
  margin-left: 12px;
}
.ml-24 {
  margin-left: 24px;
}
</style>
