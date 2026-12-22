<template>
  <div class="data-manage">
    <el-card shadow="never" class="tab-card">
      <template #header>
        <div class="header-row">
          <span class="card-title">数据备份与恢复</span>
          <div class="btn-group">
            <el-button type="primary" :loading="backingUp" @click="handleBackupNow">
              立即备份
            </el-button>
            <el-button
              v-if="canRestore"
              type="success"
              plain
              :loading="exporting"
              @click="handleExportZip"
            >
              导出完整备份包 (ZIP)
            </el-button>
            <el-button
              v-if="canRestore"
              type="warning"
              plain
              :loading="exportingMigration"
              @click="handleExportMigration"
            >
              导出迁移数据包 (JSON+照片)
            </el-button>
            <el-button
              v-if="canRestore"
              type="danger"
              plain
              :loading="restoring"
              @click="handleRestore"
            >
              从备份恢复
            </el-button>
          </div>
        </div>
      </template>

      <el-alert
        v-if="backupData?.isOverdueWarning"
        type="error"
        show-icon
        :closable="false"
        class="mb-16"
        title="已超过 3 天未成功备份，请立即点击右上角【立即备份】确保门店数据安全。"
      />

      <el-form :model="configForm" label-width="160px" size="large" class="config-form">
        <el-form-item label="自动备份保留份数">
          <el-input-number
            v-model="configForm.backupRetentionCount"
            :min="5"
            :max="365"
            :disabled="!canManageSetting"
          />
          <span class="hint">超出后自动删除最旧的本地备份文件</span>
        </el-form-item>

        <el-form-item label="第二备份目录">
          <div class="dir-row">
            <el-input
              v-model="configForm.secondaryBackupDir"
              :disabled="!canManageSetting"
              placeholder="可选：如 D:\洗衣备份 或 U 盘目录（自动同步一份）"
            />
            <el-button v-if="canManageSetting" @click="handlePickDir">选择目录</el-button>
            <el-button v-if="canManageSetting" type="primary" :loading="savingConfig" @click="handleSaveConfig">
              保存配置
            </el-button>
          </div>
        </el-form-item>
      </el-form>

      <el-divider content-position="left">最近备份记录</el-divider>

      <el-table :data="backupData?.records ?? []" stripe border max-height="420">
        <el-table-column prop="createdAt" label="备份时间" width="185" />
        <el-table-column prop="fileName" label="文件名" min-width="220" />
        <el-table-column label="类型" width="120">
          <template #default="{ row }">{{ formatType(row.backupType) }}</template>
        </el-table-column>
        <el-table-column label="大小" width="110">
          <template #default="{ row }">{{ formatSize(row.fileSize) }}</template>
        </el-table-column>
        <el-table-column label="主备份结果" width="110">
          <template #default="{ row }">
            <el-tag :type="row.status === 'success' ? 'success' : 'danger'">
              {{ row.status === 'success' ? '成功' : '失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="第二目录" width="100">
          <template #default="{ row }">
            <el-tag
              v-if="row.secondaryStatus === 'success'"
              type="success"
              size="small"
            >
              已同步
            </el-tag>
            <el-tag
              v-else-if="row.secondaryStatus === 'failed'"
              type="warning"
              size="small"
            >
              失败
            </el-tag>
            <span v-else class="muted">-</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { backupApi, migrationApi, settingApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import type { BackupListVO } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';

const authStore = useAuthStore();
const canRestore = computed(() => authStore.can(PERMISSIONS.BACKUP_RESTORE));
const canManageSetting = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));

const backupData = ref<BackupListVO | null>(null);
const backingUp = ref(false);
const exporting = ref(false);
const exportingMigration = ref(false);
const restoring = ref(false);
const savingConfig = ref(false);

const configForm = reactive({
  backupRetentionCount: 30,
  secondaryBackupDir: ''
});

function formatType(type: string): string {
  const map: Record<string, string> = {
    auto_startup: '启动自动备份',
    auto_quit: '退出自动备份',
    pre_migration: '升级前备份',
    pre_restore: '恢复前备份',
    manual: '手动备份',
    export_zip: '完整备份包'
  };
  return map[type] ?? type;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function loadData(): Promise<void> {
  backupData.value = await backupApi.list();
  await authStore.refreshSettings();
  configForm.backupRetentionCount = authStore.settings.backupRetentionCount;
  configForm.secondaryBackupDir = authStore.settings.secondaryBackupDir;
}

async function handleBackupNow(): Promise<void> {
  backingUp.value = true;
  try {
    await backupApi.now('manual');
    ElMessage.success('数据库备份成功');
    await loadData();
  } finally {
    backingUp.value = false;
  }
}

async function handleExportZip(): Promise<void> {
  exporting.value = true;
  try {
    const res = await backupApi.exportZip();
    if (res) {
      ElMessage.success(`备份包已导出至：${res.filePath}`);
      await loadData();
    }
  } finally {
    exporting.value = false;
  }
}

async function handleExportMigration(): Promise<void> {
  exportingMigration.value = true;
  try {
    const res = await migrationApi.exportPackage();
    if (res) {
      ElMessage.success(`迁移数据包已导出（${(res.fileSize / 1024).toFixed(1)} KB）：${res.filePath}`);
    }
  } finally {
    exportingMigration.value = false;
  }
}

async function handleRestore(): Promise<void> {
  const confirmed = await ElMessageBox.confirm(
    '从备份恢复将覆盖当前全部数据并在恢复完成后自动重启软件（系统会先自动备份当前数据）。确定要继续吗？',
    '高危操作：从备份恢复数据',
    {
      confirmButtonText: '确认选择备份文件',
      cancelButtonText: '取消',
      type: 'error'
    }
  ).catch(() => false);
  if (!confirmed) return;

  restoring.value = true;
  try {
    const res = await backupApi.restore();
    if (res.relaunching) {
      ElMessage.success('数据已恢复，软件即将自动重启...');
    }
  } finally {
    restoring.value = false;
  }
}

async function handlePickDir(): Promise<void> {
  const dir = await settingApi.pickDirectory();
  if (dir) {
    configForm.secondaryBackupDir = dir;
  }
}

async function handleSaveConfig(): Promise<void> {
  savingConfig.value = true;
  try {
    await settingApi.update({
      patch: {
        backupRetentionCount: configForm.backupRetentionCount,
        secondaryBackupDir: configForm.secondaryBackupDir.trim()
      }
    });
    await authStore.refreshSettings();
    ElMessage.success('备份配置已保存');
  } finally {
    savingConfig.value = false;
  }
}

onMounted(() => {
  void loadData();
});
</script>

<style scoped>
.tab-card {
  border-radius: 12px;
}
.header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}
.card-title {
  font-size: 18px;
  font-weight: 600;
}
.btn-group {
  display: flex;
  gap: 10px;
}
.mb-16 {
  margin-bottom: 16px;
}
.config-form {
  max-width: 780px;
}
.dir-row {
  display: flex;
  gap: 10px;
  width: 100%;
}
.hint {
  margin-left: 12px;
  color: #64748b;
  font-size: 14px;
}
.muted {
  color: #94a3b8;
}
</style>
